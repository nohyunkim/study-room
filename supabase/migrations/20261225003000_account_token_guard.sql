-- 삭제된 계정의 만료 전 JWT로도 보호 RPC에 접근할 수 없게 한다.
create or replace function private.require_uid()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  return v_uid;
end;
$$;

create or replace function public.server_now()
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  perform private.require_uid();
  return now();
end;
$$;

create or replace function public.today_study_summary()
returns table (minutes bigint, count bigint)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform private.require_uid();
  return query
    select coalesce(sum(duration_min), 0)::bigint, count(*)::bigint
    from public.study_logs
    where user_id = (select auth.uid())
      and created_at >= (((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul')
      and created_at < ((((now() at time zone 'Asia/Seoul')::date + 1))::timestamp at time zone 'Asia/Seoul');
end;
$$;

create or replace function public.get_my_ai_usage()
returns table (used int, usage_date date)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  perform private.require_uid();
  return query
    with today as (select (now() at time zone 'Asia/Seoul')::date as d)
    select coalesce((select u.count from public.ai_usage u
                     where u.user_id = (select auth.uid()) and u.usage_date = today.d), 0)::int,
           today.d
    from today;
end;
$$;
