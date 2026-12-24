-- Cast the Korea calendar date to a timestamp before converting it to UTC.
-- date AT TIME ZONE resolves to timestamp without time zone and can move the
-- apparent boundary by nine hours, causing today's records to sum to zero.
create or replace function public.today_study_summary()
returns table (minutes bigint, count bigint)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select coalesce(sum(duration_min), 0)::bigint, count(*)::bigint
  from public.study_logs
  where user_id = (select auth.uid())
    and created_at >= (((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul')
    and created_at < ((((now() at time zone 'Asia/Seoul')::date + 1))::timestamp at time zone 'Asia/Seoul');
$$;
