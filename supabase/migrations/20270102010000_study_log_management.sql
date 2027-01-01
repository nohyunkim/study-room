-- STEP 16: bounded, owner-scoped search and keyset paging. No user ID is accepted.
create function public.study_log_search(
  p_query text default '', p_start date default null, p_end date default null,
  p_subject text default null, p_quiz text default 'all', p_plan text default 'all',
  p_sort text default 'newest', p_cursor_at timestamptz default null,
  p_cursor_minutes int default null, p_cursor_id uuid default null,
  p_limit int default 30
) returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_query text := btrim(coalesce(p_query, ''));
  v_count bigint;
  v_minutes bigint;
  v_rows jsonb;
begin
  if char_length(v_query) > 100 or
     (p_subject is not null and (char_length(p_subject) not between 1 and 40 or p_subject <> btrim(p_subject))) or
     p_quiz not in ('all', 'yes', 'no') or p_quiz is null or
     p_plan not in ('all', 'yes', 'no') or p_plan is null or
     p_sort not in ('newest', 'oldest', 'longest', 'shortest') or p_sort is null or
     p_limit not between 1 and 100 or p_limit is null or
     (p_start is not null and p_start not between date '2000-01-01' and date '2100-12-31') or
     (p_end is not null and p_end not between date '2000-01-01' and date '2100-12-31') or
     (p_start is not null and p_end is not null and p_start > p_end) or
     (p_cursor_id is null and (p_cursor_at is not null or p_cursor_minutes is not null)) or
     (p_cursor_id is not null and ((p_sort in ('newest', 'oldest') and (p_cursor_at is null or p_cursor_minutes is not null)) or
       (p_sort in ('longest', 'shortest') and (p_cursor_minutes is null or p_cursor_at is not null)))) then
    raise exception 'INVALID_LOG_SEARCH' using errcode = '22023';
  end if;

  select count(*), coalesce(sum(l.duration_min), 0)
    into v_count, v_minutes
  from public.study_logs l
  where l.user_id = v_uid
    and (v_query = '' or position(lower(v_query) in lower(l.subject)) > 0 or
         position(lower(v_query) in lower(l.content)) > 0)
    and (p_start is null or l.created_at >= (p_start::timestamp at time zone 'Asia/Seoul'))
    and (p_end is null or l.created_at < ((p_end + 1)::timestamp at time zone 'Asia/Seoul'))
    and (p_subject is null or l.subject = p_subject)
    and (p_plan = 'all' or (l.plan_id is not null) = (p_plan = 'yes'))
    and (p_quiz = 'all' or exists (
      select 1 from public.quizzes q where q.user_id = v_uid and q.study_log_id = l.id
    ) = (p_quiz = 'yes'));

  with matched as (
    select l.id, l.room_id, l.plan_id, l.subject, l.content, l.duration_min, l.created_at,
      (select r.name from public.rooms r where r.id = l.room_id) as room_name,
      (select p.title from public.study_plans p where p.id = l.plan_id and p.user_id = v_uid) as plan_title,
      exists(select 1 from public.quizzes q where q.user_id = v_uid and q.study_log_id = l.id) as has_quiz
    from public.study_logs l
    where l.user_id = v_uid
      and (v_query = '' or position(lower(v_query) in lower(l.subject)) > 0 or
           position(lower(v_query) in lower(l.content)) > 0)
      and (p_start is null or l.created_at >= (p_start::timestamp at time zone 'Asia/Seoul'))
      and (p_end is null or l.created_at < ((p_end + 1)::timestamp at time zone 'Asia/Seoul'))
      and (p_subject is null or l.subject = p_subject)
      and (p_plan = 'all' or (l.plan_id is not null) = (p_plan = 'yes'))
      and (p_quiz = 'all' or exists (
        select 1 from public.quizzes q where q.user_id = v_uid and q.study_log_id = l.id
      ) = (p_quiz = 'yes'))
      and (p_cursor_id is null or
        (p_sort = 'newest' and (l.created_at, l.id) < (p_cursor_at, p_cursor_id)) or
        (p_sort = 'oldest' and (l.created_at, l.id) > (p_cursor_at, p_cursor_id)) or
        (p_sort = 'longest' and (l.duration_min, l.id) < (p_cursor_minutes, p_cursor_id)) or
        (p_sort = 'shortest' and (l.duration_min, l.id) > (p_cursor_minutes, p_cursor_id)))
  ), page as (
    select * from matched
    order by
      case when p_sort = 'newest' then created_at end desc,
      case when p_sort = 'oldest' then created_at end asc,
      case when p_sort = 'longest' then duration_min end desc,
      case when p_sort = 'shortest' then duration_min end asc,
      case when p_sort in ('newest', 'longest') then id end desc,
      case when p_sort in ('oldest', 'shortest') then id end asc
    limit p_limit + 1
  )
  select coalesce(jsonb_agg(to_jsonb(page) order by
    case when p_sort = 'newest' then created_at end desc,
    case when p_sort = 'oldest' then created_at end asc,
    case when p_sort = 'longest' then duration_min end desc,
    case when p_sort = 'shortest' then duration_min end asc,
    case when p_sort in ('newest', 'longest') then id end desc,
    case when p_sort in ('oldest', 'shortest') then id end asc), '[]'::jsonb)
    into v_rows from page;
  return jsonb_build_object('rows', v_rows, 'count', v_count, 'minutes', v_minutes);
end;
$$;

create function public.study_log_subjects() returns text[]
language plpgsql stable security invoker set search_path = '' as $$
declare v_uid uuid := private.require_uid(); v_subjects text[];
begin
  select coalesce(array_agg(subject order by subject), '{}'::text[]) into v_subjects
  from (select distinct subject from public.study_logs where user_id = v_uid) s;
  return v_subjects;
end;
$$;

revoke all on function public.study_log_search(text,date,date,text,text,text,text,timestamptz,int,uuid,int) from public, anon, authenticated;
revoke all on function public.study_log_subjects() from public, anon, authenticated;
grant execute on function public.study_log_search(text,date,date,text,text,text,text,timestamptz,int,uuid,int) to authenticated;
grant execute on function public.study_log_subjects() to authenticated;
