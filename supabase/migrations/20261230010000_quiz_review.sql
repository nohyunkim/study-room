-- STEP 13: saved attempts and one current review item per quiz question.
-- Quiz and source-log deletion cascade through both tables. Account deletion
-- cascades through profiles; a deleted account's remaining JWT is rejected by
-- private.require_uid() in every write and aggregate RPC.
alter table public.quizzes add constraint quizzes_id_user_id_key unique (id, user_id);

create table public.quiz_attempts (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  quiz_id uuid not null,
  subject text not null,
  mode text not null check (mode in ('full', 'review')),
  first_for_quiz boolean not null,
  attempted_at timestamptz not null default now(),
  duration_seconds int not null check (duration_seconds between 0 and 86400),
  total_questions int not null check (total_questions between 1 and 10),
  correct_count int not null check (correct_count between 0 and total_questions),
  wrong_count int generated always as (total_questions - correct_count) stored,
  accuracy numeric(5,2) not null check (accuracy between 0 and 100),
  previous_correct_count int,
  previous_total_questions int,
  request_answers jsonb not null,
  results jsonb not null,
  foreign key (quiz_id, user_id) references public.quizzes(id, user_id) on delete cascade,
  constraint quiz_attempts_previous_pair check
    ((previous_correct_count is null) = (previous_total_questions is null))
);
create index quiz_attempts_user_time_idx on public.quiz_attempts(user_id, attempted_at desc, id desc);
create index quiz_attempts_quiz_time_idx on public.quiz_attempts(quiz_id, attempted_at desc, id desc);
alter table public.quiz_attempts enable row level security;
create policy "quiz_attempts: own read" on public.quiz_attempts for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.quiz_attempts from public, anon, authenticated;
grant select on public.quiz_attempts to authenticated;

create table public.quiz_review_items (
  quiz_id uuid not null,
  question_index int not null check (question_index between 0 and 9),
  user_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null,
  wrong_count int not null default 1 check (wrong_count > 0),
  last_choice_index int not null check (last_choice_index between 0 and 3),
  correct_streak int not null default 0 check (correct_streak between 0 and 3),
  stage int not null default 0 check (stage between 0 and 3),
  due_date date,
  completed_at timestamptz,
  last_wrong_at timestamptz not null default now(),
  last_attempt_at timestamptz not null default now(),
  primary key (quiz_id, question_index),
  foreign key (quiz_id, user_id) references public.quizzes(id, user_id) on delete cascade,
  constraint quiz_review_due_check check ((completed_at is null) = (due_date is not null))
);
create index quiz_review_user_recent_idx on public.quiz_review_items(user_id, last_wrong_at desc, quiz_id, question_index);
create index quiz_review_user_due_idx on public.quiz_review_items(user_id, due_date) where completed_at is null;
alter table public.quiz_review_items enable row level security;
create policy "quiz_review_items: own read" on public.quiz_review_items for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.quiz_review_items from public, anon, authenticated;
grant select on public.quiz_review_items to authenticated;

create function public.submit_quiz_attempt(
  p_attempt_id uuid, p_quiz_id uuid, p_mode text, p_answers jsonb, p_duration_seconds int
) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_quiz public.quizzes%rowtype;
  v_existing public.quiz_attempts%rowtype;
  v_item jsonb;
  v_question jsonb;
  v_result jsonb;
  v_submitted jsonb := '[]'::jsonb;
  v_results jsonb := '[]'::jsonb;
  v_seen int[] := '{}';
  v_index int;
  v_choice int;
  v_answer int;
  v_correct int := 0;
  v_total int;
  v_subject text;
  v_previous public.quiz_attempts%rowtype;
  v_first boolean;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if p_attempt_id is null or p_quiz_id is null or p_mode is null or p_mode not in ('full', 'review')
     or p_duration_seconds is null or p_duration_seconds < 0 or p_duration_seconds > 86400
     or p_answers is null or jsonb_typeof(p_answers) <> 'array' then
    raise exception 'INVALID_ATTEMPT' using errcode = '22023';
  end if;
  if jsonb_array_length(p_answers) not between 1 and 10 then
    raise exception 'INVALID_ATTEMPT' using errcode = '22023';
  end if;

  -- The same request ID serializes retries; all attempts for the same user's
  -- quiz serialize review-state transitions across tabs.
  perform pg_advisory_xact_lock(hashtextextended('quiz-attempt:' || p_attempt_id::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('quiz-review:' || v_uid::text || ':' || p_quiz_id::text, 0));
  select * into v_quiz from public.quizzes
    where id = p_quiz_id and user_id = v_uid for share;
  if not found then raise exception 'QUIZ_NOT_FOUND' using errcode = 'PT404'; end if;
  v_total := jsonb_array_length(v_quiz.questions);
  if p_mode = 'full' and jsonb_array_length(p_answers) <> v_total then
    raise exception 'INCOMPLETE_ATTEMPT' using errcode = '22023';
  end if;
  select subject into v_subject from public.study_logs
    where id = v_quiz.study_log_id and user_id = v_uid;
  if v_subject is null then raise exception 'QUIZ_NOT_FOUND' using errcode = 'PT404'; end if;

  for v_item in select value from jsonb_array_elements(p_answers) as e(value) loop
    if jsonb_typeof(v_item) <> 'object' or
       (v_item - 'question_index' - 'choice_index') <> '{}'::jsonb or
       jsonb_typeof(v_item->'question_index') <> 'number' or
       jsonb_typeof(v_item->'choice_index') <> 'number' or
       (v_item->>'question_index') !~ '^[0-9]+$' or
       (v_item->>'choice_index') !~ '^[0-9]+$' then
      raise exception 'INVALID_ANSWER' using errcode = '22023';
    end if;
    v_index := (v_item->>'question_index')::int;
    v_choice := (v_item->>'choice_index')::int;
    if v_index >= v_total or v_choice > 3 or v_index = any(v_seen) then
      raise exception 'INVALID_ANSWER' using errcode = '22023';
    end if;
    if p_mode = 'review' and not exists (
      select 1 from public.quiz_review_items
      where quiz_id = p_quiz_id and question_index = v_index and user_id = v_uid
    ) then
      raise exception 'REVIEW_ITEM_NOT_FOUND' using errcode = 'PT404';
    end if;
    v_seen := array_append(v_seen, v_index);
  end loop;

  for v_item in select value from jsonb_array_elements(p_answers) as e(value)
    order by (e.value->>'question_index')::int loop
    v_index := (v_item->>'question_index')::int;
    v_choice := (v_item->>'choice_index')::int;
    v_question := v_quiz.questions->v_index;
    v_answer := (v_question->>'answer_index')::int;
    v_submitted := v_submitted || jsonb_build_array(jsonb_build_object(
      'question_index', v_index, 'choice_index', v_choice));
    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'question_index', v_index, 'choice_index', v_choice,
      'correct_index', v_answer, 'is_correct', v_choice = v_answer));
    if v_choice = v_answer then v_correct := v_correct + 1; end if;
  end loop;

  select * into v_existing from public.quiz_attempts where id = p_attempt_id;
  if found then
    if v_existing.user_id <> v_uid or v_existing.quiz_id <> p_quiz_id or
       v_existing.mode <> p_mode or v_existing.request_answers <> v_submitted then
      raise exception 'ATTEMPT_ID_CONFLICT' using errcode = '23505';
    end if;
    return jsonb_build_object('attemptId', v_existing.id, 'score', v_existing.correct_count,
      'total', v_existing.total_questions, 'accuracy', v_existing.accuracy,
      'previousCorrect', v_existing.previous_correct_count,
      'previousTotal', v_existing.previous_total_questions,
      'firstForQuiz', v_existing.first_for_quiz, 'results', v_existing.results);
  end if;

  select * into v_previous from public.quiz_attempts where quiz_id = p_quiz_id
    order by attempted_at desc, id desc limit 1;
  v_first := not found;
  insert into public.quiz_attempts(id, user_id, quiz_id, subject, mode, first_for_quiz,
    duration_seconds, total_questions, correct_count, accuracy, previous_correct_count,
    previous_total_questions, request_answers, results)
  values (p_attempt_id, v_uid, p_quiz_id, v_subject, p_mode, v_first,
    p_duration_seconds, jsonb_array_length(p_answers), v_correct,
    round(100.0 * v_correct / jsonb_array_length(p_answers), 2),
    v_previous.correct_count, v_previous.total_questions, v_submitted, v_results);

  for v_result in select value from jsonb_array_elements(v_results) as e(value) loop
    v_index := (v_result->>'question_index')::int;
    if (v_result->>'is_correct')::boolean then
      update public.quiz_review_items set
        correct_streak = least(correct_streak + 1, 3),
        stage = least(stage + 1, 3),
        due_date = case stage when 0 then v_today + 3 when 1 then v_today + 7 else null end,
        completed_at = case when stage >= 2 then now() else null end,
        last_attempt_at = now(), subject = v_subject
      where quiz_id = p_quiz_id and question_index = v_index and user_id = v_uid;
    else
      insert into public.quiz_review_items(quiz_id, question_index, user_id, subject, last_choice_index,
        wrong_count, correct_streak, stage, due_date, completed_at, last_wrong_at, last_attempt_at)
      values (p_quiz_id, v_index, v_uid, v_subject, (v_result->>'choice_index')::int,
        1, 0, 0, v_today + 1, null, now(), now())
      on conflict (quiz_id, question_index) do update set
        wrong_count = public.quiz_review_items.wrong_count + 1,
        last_choice_index = excluded.last_choice_index,
        correct_streak = 0, stage = 0, due_date = v_today + 1,
        completed_at = null, last_wrong_at = now(), last_attempt_at = now(), subject = v_subject;
    end if;
  end loop;
  return jsonb_build_object('attemptId', p_attempt_id, 'score', v_correct,
    'total', jsonb_array_length(p_answers),
    'accuracy', round(100.0 * v_correct / jsonb_array_length(p_answers), 2),
    'previousCorrect', v_previous.correct_count, 'previousTotal', v_previous.total_questions,
    'firstForQuiz', v_first, 'results', v_results);
end;
$$;

create function public.complete_quiz_review(p_quiz_id uuid, p_question_index int)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_uid();
begin
  if p_quiz_id is null or p_question_index is null then
    raise exception 'INVALID_REVIEW_ITEM' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('quiz-review:' || v_uid::text || ':' || p_quiz_id::text, 0));
  update public.quiz_review_items set stage = 3, completed_at = now(), due_date = null
  where quiz_id = p_quiz_id and question_index = p_question_index and user_id = v_uid;
  return found;
end;
$$;

create function public.quiz_review_summary()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_result jsonb;
begin
  with attempts as (
    select * from public.quiz_attempts where user_id = v_uid
  ), totals as (
    select count(*)::int as attempts, coalesce(sum(total_questions), 0)::int as questions,
      coalesce(round(avg(accuracy), 1), 0) as average_accuracy,
      coalesce(sum(correct_count) filter (where first_for_quiz), 0)::int as first_correct,
      coalesce(sum(total_questions) filter (where first_for_quiz), 0)::int as first_questions,
      coalesce(sum(correct_count) filter (where not first_for_quiz), 0)::int as repeat_correct,
      coalesce(sum(total_questions) filter (where not first_for_quiz), 0)::int as repeat_questions
    from attempts
  ), subjects as (
    select subject, sum(correct_count)::int as correct, sum(total_questions)::int as questions
    from attempts group by subject
  ), reviews as (
    select count(*) filter (where completed_at is not null)::int as completed,
      count(*) filter (where completed_at is null and due_date = v_today)::int as today,
      count(*) filter (where completed_at is null and due_date < v_today)::int as overdue,
      count(*) filter (where completed_at is null and due_date > v_today)::int as upcoming
    from public.quiz_review_items where user_id = v_uid
  )
  select jsonb_build_object(
    'attempts', t.attempts, 'questions', t.questions, 'averageAccuracy', t.average_accuracy,
    'firstCorrect', t.first_correct, 'firstQuestions', t.first_questions,
    'repeatCorrect', t.repeat_correct, 'repeatQuestions', t.repeat_questions,
    'subjects', coalesce((select jsonb_agg(jsonb_build_object('subject', s.subject,
      'correct', s.correct, 'questions', s.questions) order by s.subject) from subjects s), '[]'::jsonb),
    'completed', r.completed, 'today', r.today, 'overdue', r.overdue, 'upcoming', r.upcoming
  ) into v_result from totals t cross join reviews r;
  return v_result;
end;
$$;

revoke all on function public.submit_quiz_attempt(uuid, uuid, text, jsonb, int) from public, anon, authenticated;
revoke all on function public.complete_quiz_review(uuid, int) from public, anon, authenticated;
revoke all on function public.quiz_review_summary() from public, anon, authenticated;
grant execute on function public.submit_quiz_attempt(uuid, uuid, text, jsonb, int) to authenticated;
grant execute on function public.complete_quiz_review(uuid, int) to authenticated;
grant execute on function public.quiz_review_summary() to authenticated;
