-- #65 AI 사용량 조회 정확성(SR-04) 및 요청 단위 쿼터 차감·완료·환불 정합성(SR-05)
--
-- 1. get_my_ai_usage(): DB의 한국 날짜(Asia/Seoul) 기준으로 본인 오늘 사용량을 조회한다.
--    사용 기록이 없으면 0을 반환하고, DB 오류 시에는 예외/오류를 그대로 돌려준다.
-- 2. ai_quota_requests: 요청 ID(request_id)별 차감 날짜와 상태(reserved/completed/refunded)를 기록한다.
--    service_role 전용으로만 접근한다.
-- 3. reserve_ai_quota / complete_ai_quiz_request / refund_ai_quota_request:
--    사용자별 트랜잭션 락(pg_advisory_xact_lock) 아래 DB가 한국 날짜를 결정하고,
--    차감·퀴즈 저장·단일 멱등 환불을 원자적으로 처리한다.
-- 기존 ai_usage 데이터, quizzes, consume_ai_quota, refund_ai_quota는 하위 호환을 위해 그대로 유지한다.

create table public.ai_quota_requests (
  request_id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  study_log_id uuid not null,
  usage_date date not null,
  status text not null check (status in ('reserved', 'completed', 'refunded')),
  quiz_id uuid references public.quizzes (id) on delete set null,
  failure_reason text check (failure_reason is null or char_length(failure_reason) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ai_quota_requests_quiz_status_check check (status = 'completed' or quiz_id is null),
  foreign key (study_log_id, user_id)
    references public.study_logs (id, user_id) on delete cascade
);

comment on table public.ai_quota_requests is
  'AI 퀴즈 요청 단위 쿼터 차감·완료·환불 원장. generate-quiz Edge Function(service_role) 전용.';

create index ai_quota_requests_user_date_idx
  on public.ai_quota_requests (user_id, usage_date, created_at desc);

alter table public.ai_quota_requests enable row level security;

revoke all on public.ai_quota_requests from public, anon, authenticated;

-- SR-04: DB 한국 날짜 기준 본인 오늘 사용량 조회 (RLS 유지, authenticated 전용) ----------------

create function public.get_my_ai_usage()
returns table (used int, usage_date date)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with today as (
    select (now() at time zone 'Asia/Seoul')::date as d
  )
  select
    coalesce(
      (
        select u.count
        from public.ai_usage u
        where u.user_id = (select auth.uid())
          and u.usage_date = today.d
      ),
      0
    )::int as used,
    today.d as usage_date
  from today;
$$;

revoke all on function public.get_my_ai_usage() from public, anon, authenticated;
grant execute on function public.get_my_ai_usage() to authenticated;

-- SR-05: 요청 단위 쿼터 예약/차감 (service_role 전용) ---------------------------------------

create or replace function public.reserve_ai_quota(
  p_user_id uuid,
  p_study_log_id uuid,
  p_request_id uuid,
  p_limit int
)
returns table (
  outcome text,
  usage_date date,
  used int,
  quiz_id uuid
)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date;
  v_req public.ai_quota_requests%rowtype;
  v_count int;
  v_today_used int;
begin
  if p_user_id is null or p_study_log_id is null or p_request_id is null or p_limit is null or p_limit < 1 then
    raise exception 'INVALID_QUOTA_ARGS';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai_quota:' || p_user_id::text, 0));

  v_today := (now() at time zone 'Asia/Seoul')::date;

  select * into v_req
  from public.ai_quota_requests r
  where r.request_id = p_request_id;

  if found then
    if v_req.user_id <> p_user_id or v_req.study_log_id <> p_study_log_id then
      raise exception 'REQUEST_ID_CONFLICT';
    end if;

    select coalesce(u.count, 0) into v_today_used
    from public.ai_usage u
    where u.user_id = p_user_id
      and u.usage_date = v_today;

    return query
    select
      case v_req.status
        when 'completed' then 'duplicate_completed'
        when 'reserved' then 'duplicate_in_progress'
        else 'duplicate_refunded'
      end,
      v_req.usage_date,
      coalesce(v_today_used, 0),
      v_req.quiz_id;
    return;
  end if;

  insert into public.ai_usage as u (user_id, usage_date, count)
  values (p_user_id, v_today, 1)
  on conflict on constraint ai_usage_pkey do update
    set count = u.count + 1
    where u.count < p_limit
  returning u.count into v_count;

  if v_count is null then
    select coalesce(u.count, p_limit) into v_today_used
    from public.ai_usage u
    where u.user_id = p_user_id
      and u.usage_date = v_today;

    return query select 'limit_exceeded'::text, v_today, coalesce(v_today_used, p_limit), null::uuid;
    return;
  end if;

  begin
    insert into public.ai_quota_requests (request_id, user_id, study_log_id, usage_date, status)
    values (p_request_id, p_user_id, p_study_log_id, v_today, 'reserved');
  exception
    when unique_violation then
      raise exception 'REQUEST_ID_CONFLICT';
  end;

  return query select 'reserved'::text, v_today, v_count, null::uuid;
end;
$$;

-- SR-05: 퀴즈 저장 및 요청 완료 원자 처리 (service_role 전용) -------------------------------

create or replace function public.complete_ai_quiz_request(
  p_user_id uuid,
  p_request_id uuid,
  p_questions jsonb,
  p_model text
)
returns table (
  quiz_id uuid,
  study_log_id uuid,
  questions jsonb,
  created_at timestamptz,
  usage_date date,
  used int
)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_req public.ai_quota_requests%rowtype;
  v_quiz public.quizzes%rowtype;
  v_today date;
  v_today_used int;
begin
  if p_user_id is null or p_request_id is null or p_questions is null or p_model is null then
    raise exception 'INVALID_QUOTA_ARGS';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai_quota:' || p_user_id::text, 0));

  select * into v_req
  from public.ai_quota_requests r
  where r.request_id = p_request_id
    and r.user_id = p_user_id;

  if not found then
    raise exception 'REQUEST_NOT_FOUND';
  end if;

  if v_req.status = 'refunded' then
    raise exception 'REQUEST_ALREADY_REFUNDED';
  end if;

  v_today := (now() at time zone 'Asia/Seoul')::date;

  select coalesce(u.count, 0) into v_today_used
  from public.ai_usage u
  where u.user_id = p_user_id
    and u.usage_date = v_today;

  if v_req.status = 'completed' then
    select * into v_quiz
    from public.quizzes q
    where q.id = v_req.quiz_id
      and q.user_id = p_user_id;

    if not found then
      raise exception 'QUIZ_NOT_FOUND';
    end if;

    return query
    select v_quiz.id, v_quiz.study_log_id, v_quiz.questions, v_quiz.created_at, v_req.usage_date, coalesce(v_today_used, 0);
    return;
  end if;

  insert into public.quizzes (user_id, study_log_id, questions, model)
  values (p_user_id, v_req.study_log_id, p_questions, p_model)
  returning * into v_quiz;

  update public.ai_quota_requests
  set status = 'completed',
      quiz_id = v_quiz.id,
      updated_at = now()
  where request_id = p_request_id;

  return query
  select v_quiz.id, v_quiz.study_log_id, v_quiz.questions, v_quiz.created_at, v_req.usage_date, coalesce(v_today_used, 0);
end;
$$;

-- SR-05: 요청 단위 멱등 환불 (실제 차감된 DB 날짜 기준, service_role 전용) -----------------

create or replace function public.refund_ai_quota_request(
  p_user_id uuid,
  p_request_id uuid,
  p_reason text default null
)
returns table (
  refunded boolean,
  already_refunded boolean,
  usage_date date,
  refunded_date_used int,
  today_used int
)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_req public.ai_quota_requests%rowtype;
  v_today date;
  v_date_used int;
  v_today_used int;
begin
  if p_user_id is null or p_request_id is null then
    raise exception 'INVALID_QUOTA_ARGS';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai_quota:' || p_user_id::text, 0));

  v_today := (now() at time zone 'Asia/Seoul')::date;

  select * into v_req
  from public.ai_quota_requests r
  where r.request_id = p_request_id
    and r.user_id = p_user_id;

  if not found then
    select coalesce(u.count, 0) into v_today_used
    from public.ai_usage u
    where u.user_id = p_user_id
      and u.usage_date = v_today;

    return query select false, false, null::date, null::int, coalesce(v_today_used, 0);
    return;
  end if;

  if v_req.status = 'completed' then
    select coalesce(u.count, 0) into v_date_used
    from public.ai_usage u
    where u.user_id = p_user_id
      and u.usage_date = v_req.usage_date;

    select coalesce(u.count, 0) into v_today_used
    from public.ai_usage u
    where u.user_id = p_user_id
      and u.usage_date = v_today;

    return query select false, false, v_req.usage_date, coalesce(v_date_used, 0), coalesce(v_today_used, 0);
    return;
  end if;

  if v_req.status = 'refunded' then
    select coalesce(u.count, 0) into v_date_used
    from public.ai_usage u
    where u.user_id = p_user_id
      and u.usage_date = v_req.usage_date;

    select coalesce(u.count, 0) into v_today_used
    from public.ai_usage u
    where u.user_id = p_user_id
      and u.usage_date = v_today;

    return query select false, true, v_req.usage_date, coalesce(v_date_used, 0), coalesce(v_today_used, 0);
    return;
  end if;

  update public.ai_usage
  set count = greatest(count - 1, 0)
  where user_id = p_user_id
    and usage_date = v_req.usage_date
  returning count into v_date_used;

  update public.ai_quota_requests
  set status = 'refunded',
      failure_reason = left(coalesce(nullif(btrim(p_reason), ''), 'unknown'), 100),
      updated_at = now()
  where request_id = p_request_id;

  select coalesce(u.count, 0) into v_today_used
  from public.ai_usage u
  where u.user_id = p_user_id
    and u.usage_date = v_today;

  return query select true, false, v_req.usage_date, coalesce(v_date_used, 0), coalesce(v_today_used, 0);
end;
$$;

revoke all on function public.reserve_ai_quota(uuid, uuid, uuid, int) from public, anon, authenticated;
revoke all on function public.complete_ai_quiz_request(uuid, uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.refund_ai_quota_request(uuid, uuid, text) from public, anon, authenticated;

grant execute on function public.reserve_ai_quota(uuid, uuid, uuid, int) to service_role;
grant execute on function public.complete_ai_quiz_request(uuid, uuid, jsonb, text) to service_role;
grant execute on function public.refund_ai_quota_request(uuid, uuid, text) to service_role;
