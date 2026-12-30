-- Aggregate from source logs on every request, independently of cursor pagination.
-- SECURITY INVOKER keeps study_logs RLS in force. The profile check rejects a
-- deleted user's still-valid JWT before returning even an empty result.
create function public.study_analytics(p_start date, p_end date)
returns jsonb
language plpgsql stable security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_days integer;
  v_previous_start date;
  v_result jsonb;
begin
  if v_uid is null or not exists (select 1 from public.profiles where id = v_uid) then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end > v_today
     or p_end - p_start > 365 then
    raise exception 'invalid analytics range' using errcode = '22023';
  end if;
  v_days := p_end - p_start + 1;
  v_previous_start := p_start - v_days;

  with scoped as (
    select (created_at at time zone 'Asia/Seoul')::date as study_date,
           subject, duration_min
    from public.study_logs
    where user_id = v_uid
      and created_at >= (v_previous_start::timestamp at time zone 'Asia/Seoul')
      and created_at < ((p_end + 1)::timestamp at time zone 'Asia/Seoul')
  ), daily as (
    select study_date, sum(duration_min)::bigint as minutes, count(*)::bigint as log_count
    from scoped group by study_date
  ), days as (
    select d::date as study_date, coalesce(a.minutes, 0) as minutes,
           coalesce(a.log_count, 0) as log_count
    from generate_series(p_start, p_end, interval '1 day') d
    left join daily a on a.study_date = d::date
  ), previous_days as (
    select d::date as study_date, coalesce(a.minutes, 0) as minutes
    from generate_series(v_previous_start, p_start - 1, interval '1 day') d
    left join daily a on a.study_date = d::date
  ), subjects as (
    select subject, sum(duration_min)::bigint as minutes
    from scoped where study_date between p_start and p_end
    group by subject
  )
  select jsonb_build_object(
    'days', (select jsonb_agg(jsonb_build_object('date', study_date, 'minutes', minutes,
      'count', log_count) order by study_date) from days),
    'previousDays', (select jsonb_agg(jsonb_build_object('date', study_date, 'minutes', minutes)
      order by study_date) from previous_days),
    'subjects', coalesce((select jsonb_agg(jsonb_build_object('subject', subject,
      'minutes', minutes) order by minutes desc, subject) from subjects), '[]'::jsonb),
    'previousMinutes', coalesce((select sum(minutes) from daily
      where study_date >= v_previous_start and study_date < p_start), 0),
    'previousStart', v_previous_start,
    'previousEnd', p_start - 1
  ) into v_result;

  -- The streak uses every source day, including records outside the selected range.
  with active as (
    select distinct (created_at at time zone 'Asia/Seoul')::date as d
    from public.study_logs where user_id = v_uid and created_at < ((v_today + 1)::timestamp at time zone 'Asia/Seoul')
  ), islands as (
    select d, d - (row_number() over (order by d))::integer as island from active
  ), runs as (
    select min(d) as first_day, max(d) as last_day, count(*)::integer as length
    from islands group by island
  )
  select v_result || jsonb_build_object(
    'bestStreak', coalesce(max(length), 0),
    'currentStreak', coalesce(max(length) filter (where last_day in (v_today, v_today - 1)), 0)
  ) into v_result from runs;
  return v_result;
end;
$$;

revoke all on function public.study_analytics(date, date) from public, anon, authenticated;
grant execute on function public.study_analytics(date, date) to authenticated;
