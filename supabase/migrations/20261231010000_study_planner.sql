-- STEP 14. Plans never create study time. Linked study logs remain the source of
-- actual minutes; deleting a plan only clears study_logs.plan_id.
create table public.study_plans (
  id uuid primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120 and title = btrim(title)),
  subject text not null check (char_length(subject) between 1 and 40 and subject = btrim(subject)),
  details text check (details is null or char_length(details) <= 1000),
  planned_date date not null check (planned_date between date '2000-01-01' and date '2100-12-31'),
  estimated_minutes int check (estimated_minutes between 1 and 720),
  priority smallint not null default 2 check (priority between 1 and 3),
  is_completed boolean not null default false,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_request_id uuid not null,
  unique (id, user_id),
  constraint study_plans_completion_check check (is_completed = (completed_at is not null))
);
create index study_plans_user_date_idx on public.study_plans(user_id, planned_date, priority desc, id);
create index study_plans_user_open_idx on public.study_plans(user_id, planned_date, id)
  where is_completed = false;
alter table public.study_plans enable row level security;
create policy "study_plans: own read" on public.study_plans for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.study_plans from public, anon, authenticated;
grant select on public.study_plans to authenticated;

alter table public.study_logs add column plan_id uuid;
alter table public.study_logs add constraint study_logs_plan_owner_fkey
  foreign key (plan_id, user_id) references public.study_plans(id, user_id)
  on delete set null (plan_id);
create index study_logs_user_plan_idx on public.study_logs(user_id, plan_id)
  where plan_id is not null;
grant insert (plan_id) on public.study_logs to authenticated;
grant update (plan_id) on public.study_logs to authenticated;

-- A stable client UUID identifies creation; a separate request UUID identifies
-- each mutation. Row version prevents silent overwrites across tabs.
create function public.save_study_plan(
  p_id uuid, p_request_id uuid, p_expected_updated_at timestamptz,
  p_title text, p_subject text, p_details text, p_planned_date date,
  p_estimated_minutes int, p_priority smallint, p_completed boolean
) returns public.study_plans
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_plan public.study_plans%rowtype;
begin
  if p_id is null or p_request_id is null or p_title is null or
     p_title <> btrim(p_title) or char_length(p_title) not between 1 and 120 or
     p_subject is null or p_subject <> btrim(p_subject) or
     char_length(p_subject) not between 1 and 40 or
     (p_details is not null and char_length(p_details) > 1000) or
     p_planned_date is null or p_planned_date not between date '2000-01-01' and date '2100-12-31' or
     (p_estimated_minutes is not null and p_estimated_minutes not between 1 and 720) or
     p_priority is null or p_priority not between 1 and 3 or p_completed is null then
    raise exception 'INVALID_PLAN' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('study-plan:' || p_id::text, 0));
  select * into v_plan from public.study_plans where id = p_id for update;
  if not found then
    if p_expected_updated_at is not null then
      raise exception 'PLAN_NOT_FOUND' using errcode = 'PT404';
    end if;
    insert into public.study_plans(id, user_id, title, subject, details, planned_date,
      estimated_minutes, priority, is_completed, completed_at, last_request_id)
    values (p_id, v_uid, p_title, p_subject, p_details, p_planned_date,
      p_estimated_minutes, p_priority, p_completed,
      case when p_completed then now() else null end, p_request_id)
    returning * into v_plan;
    return v_plan;
  end if;
  if v_plan.user_id <> v_uid then
    raise exception 'PLAN_NOT_FOUND' using errcode = 'PT404';
  end if;
  if v_plan.last_request_id = p_request_id then
    if v_plan.title = p_title and v_plan.subject = p_subject and
       v_plan.details is not distinct from p_details and
       v_plan.planned_date = p_planned_date and
       v_plan.estimated_minutes is not distinct from p_estimated_minutes and
       v_plan.priority = p_priority and v_plan.is_completed = p_completed then
      return v_plan;
    end if;
    raise exception 'PLAN_REQUEST_CONFLICT' using errcode = '23505';
  end if;
  if p_expected_updated_at is null then
    raise exception 'PLAN_ID_CONFLICT' using errcode = '23505';
  end if;
  if v_plan.updated_at <> p_expected_updated_at then
    raise exception 'PLAN_CHANGED' using errcode = 'PT409';
  end if;
  update public.study_plans set title = p_title, subject = p_subject,
    details = p_details, planned_date = p_planned_date,
    estimated_minutes = p_estimated_minutes, priority = p_priority,
    is_completed = p_completed,
    completed_at = case when p_completed then coalesce(v_plan.completed_at, now()) else null end,
    updated_at = clock_timestamp(), last_request_id = p_request_id
  where id = p_id returning * into v_plan;
  return v_plan;
end;
$$;

create function public.delete_study_plan(p_id uuid, p_expected_updated_at timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_plan public.study_plans%rowtype;
begin
  if p_id is null or p_expected_updated_at is null then
    raise exception 'INVALID_PLAN' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('study-plan:' || p_id::text, 0));
  select * into v_plan from public.study_plans where id = p_id and user_id = v_uid for update;
  if not found then return true; end if; -- Deletion retry is idempotent.
  if v_plan.updated_at <> p_expected_updated_at then
    raise exception 'PLAN_CHANGED' using errcode = 'PT409';
  end if;
  delete from public.study_plans where id = p_id and user_id = v_uid;
  return true;
end;
$$;

-- Date totals include every study log from that Korea calendar date, regardless
-- of whether it is linked to a plan. Estimated minutes ignore NULL estimates.
create function public.study_planner_days(p_start date, p_end date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_uid();
  v_result jsonb;
begin
  if p_start is null or p_end is null or p_start > p_end or p_end - p_start > 6 or
     p_start < date '2000-01-01' or p_end > date '2100-12-31' then
    raise exception 'INVALID_DATE_RANGE' using errcode = '22023';
  end if;
  with days as (
    select p_start + n as day from generate_series(0, p_end - p_start) as n
  ), plans as (
    select planned_date as day, count(*)::int as total, count(*) filter (where is_completed)::int as completed,
      coalesce(sum(estimated_minutes), 0)::int as estimated,
      coalesce(sum(estimated_minutes) filter (where is_completed), 0)::int as completed_estimated,
      count(*) filter (where estimated_minutes is null)::int as no_estimate
    from public.study_plans where user_id = v_uid and planned_date between p_start and p_end
    group by planned_date
  ), logs as (
    select (created_at at time zone 'Asia/Seoul')::date as day,
      coalesce(sum(duration_min), 0)::int as actual
    from public.study_logs where user_id = v_uid
      and created_at >= (p_start::timestamp at time zone 'Asia/Seoul')
      and created_at < ((p_end + 1)::timestamp at time zone 'Asia/Seoul')
    group by (created_at at time zone 'Asia/Seoul')::date
  )
  select coalesce(jsonb_agg(jsonb_build_object('date', d.day, 'total', coalesce(p.total, 0),
    'completed', coalesce(p.completed, 0), 'estimated', coalesce(p.estimated, 0),
    'completedEstimated', coalesce(p.completed_estimated, 0),
    'withoutEstimate', coalesce(p.no_estimate, 0), 'actual', coalesce(l.actual, 0))
    order by d.day), '[]'::jsonb) into v_result
  from days d left join plans p on p.day = d.day left join logs l on l.day = d.day;
  return v_result;
end;
$$;

create function public.study_plan_item_minutes(p_ids uuid[])
returns table (plan_id uuid, minutes bigint)
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := private.require_uid();
begin
  if p_ids is null or cardinality(p_ids) > 40 then
    raise exception 'INVALID_PLAN_IDS' using errcode = '22023';
  end if;
  return query select l.plan_id, sum(l.duration_min)::bigint
    from public.study_logs l
    where l.user_id = v_uid and l.plan_id = any(p_ids)
    group by l.plan_id;
end;
$$;

revoke all on function public.save_study_plan(uuid,uuid,timestamptz,text,text,text,date,int,smallint,boolean) from public, anon, authenticated;
revoke all on function public.delete_study_plan(uuid,timestamptz) from public, anon, authenticated;
revoke all on function public.study_planner_days(date,date) from public, anon, authenticated;
revoke all on function public.study_plan_item_minutes(uuid[]) from public, anon, authenticated;
grant execute on function public.save_study_plan(uuid,uuid,timestamptz,text,text,text,date,int,smallint,boolean) to authenticated;
grant execute on function public.delete_study_plan(uuid,timestamptz) to authenticated;
grant execute on function public.study_planner_days(date,date) to authenticated;
grant execute on function public.study_plan_item_minutes(uuid[]) to authenticated;
