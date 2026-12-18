-- #18 AI 퀴즈 저장(quizzes)과 사용자별 하루 사용량(ai_usage), 한도 함수
--
-- 퀴즈는 Edge Function(generate-quiz, #20)이 service role로만 만든다. 사용자는 자기 퀴즈를 읽고 지운다.
-- 하루 한도는 consume_ai_quota가 한 문장(insert … on conflict … where count < limit)으로
-- 확인과 차감을 같이 해서, 동시에 여러 번 눌러도 한도를 넘지 않는다.
-- 날짜는 한국 시간 기준이라 한국 자정에 초기화된다.

-- 퀴즈 -----------------------------------------------------------------------------
-- 퀴즈가 기록 주인에게만 붙도록 (기록 id, 주인) 짝으로 참조한다.
alter table public.study_logs
  add constraint study_logs_id_user_id_key unique (id, user_id);

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  study_log_id uuid not null,
  -- [{question, choices[4], answer_index, explanation}] 모양은 Edge Function의 quizSchema가 검사한다.
  questions jsonb not null
    check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 10),
  -- 만든 모델 이름 (기록용)
  model text not null check (char_length(model) between 1 and 100),
  created_at timestamptz not null default now(),
  foreign key (study_log_id, user_id)
    references public.study_logs (id, user_id) on delete cascade
);

comment on table public.quizzes is
  '학습 기록으로 만든 AI 퀴즈. generate-quiz Edge Function이 service role로만 만든다.';

create index quizzes_user_created_idx on public.quizzes (user_id, created_at desc);
create index quizzes_study_log_idx on public.quizzes (study_log_id, user_id);

alter table public.quizzes enable row level security;

create policy "quizzes: 본인 조회"
  on public.quizzes for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "quizzes: 본인 삭제"
  on public.quizzes for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.quizzes from anon, authenticated;
grant select, delete on public.quizzes to authenticated;

-- 하루 사용량 ------------------------------------------------------------------------
create table public.ai_usage (
  user_id uuid not null references public.profiles (id) on delete cascade,
  usage_date date not null default (now() at time zone 'Asia/Seoul')::date,
  count int not null default 0 check (count >= 0),
  primary key (user_id, usage_date)
);

comment on table public.ai_usage is
  'AI 호출 수 (사용자·한국 날짜별). consume_ai_quota / refund_ai_quota로만 바뀐다.';

alter table public.ai_usage enable row level security;

-- 남은 횟수를 화면에 보여줄 수 있게 본인 것만 읽는다.
create policy "ai_usage: 본인 조회"
  on public.ai_usage for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.ai_usage from anon, authenticated;
grant select on public.ai_usage to authenticated;

-- 한도 함수 (service role 전용) ---------------------------------------------------------

-- 오늘 한 번 쓴다. 차감했으면 오늘 쓴 횟수를, 한도에 이미 닿았으면 null을 돌려준다.
create function public.consume_ai_quota(p_user_id uuid, p_limit int)
returns int
language plpgsql
set search_path = ''
as $$
declare
  v_count int;
begin
  if p_user_id is null or p_limit is null or p_limit < 1 then
    raise exception 'INVALID_QUOTA_ARGS';
  end if;
  insert into public.ai_usage as u (user_id, usage_date, count)
  values (p_user_id, (now() at time zone 'Asia/Seoul')::date, 1)
  on conflict (user_id, usage_date) do update
    set count = u.count + 1
    where u.count < p_limit
  returning u.count into v_count;
  -- 한도에 닿아 update가 걸러지면 아무 행도 돌아오지 않아 null이다.
  return v_count;
end;
$$;

-- AI 호출이 실패했을 때 한 번 되돌린다. 되돌린 뒤 오늘 쓴 횟수를 돌려준다.
-- 자정을 넘겨 실패한 경우처럼 차감한 날짜가 다를 수 있으니 날짜를 받는다 (없으면 오늘).
create function public.refund_ai_quota(p_user_id uuid, p_usage_date date default null)
returns int
language sql
set search_path = ''
as $$
  update public.ai_usage
  set count = greatest(count - 1, 0)
  where user_id = p_user_id
    and usage_date = coalesce(p_usage_date, (now() at time zone 'Asia/Seoul')::date)
  returning count;
$$;

revoke execute on function public.consume_ai_quota(uuid, int) from public, anon, authenticated;
revoke execute on function public.refund_ai_quota(uuid, date) from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, int) to service_role;
grant execute on function public.refund_ai_quota(uuid, date) to service_role;
