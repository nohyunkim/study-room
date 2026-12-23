-- Stable newest-first pagination, including records that share created_at.
-- This index also covers the existing user/date range used by today's summary.
create index study_logs_user_created_id_idx
  on public.study_logs (user_id, created_at desc, id desc);
drop index public.study_logs_user_created_idx;

-- The service uses the creation date in Korea as the study date. There is no
-- separate studied_on column, and clients cannot change created_at.
create function public.today_study_summary()
returns table (minutes bigint, count bigint)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select coalesce(sum(duration_min), 0)::bigint, count(*)::bigint
  from public.study_logs
  where user_id = (select auth.uid())
    and created_at >= ((now() at time zone 'Asia/Seoul')::date at time zone 'Asia/Seoul')
    and created_at < (((now() at time zone 'Asia/Seoul')::date + 1) at time zone 'Asia/Seoul');
$$;

revoke all on function public.today_study_summary() from public, anon, authenticated;
grant execute on function public.today_study_summary() to authenticated;
