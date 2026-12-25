-- #73 SR-18: 고아 예약의 만료·회수. 운영 스케줄러 및 원장 자동 삭제는 설정하지 않는다.
-- AI HTTP 최대 60초 x 2회보다 긴 5분 유효 기간으로 정상 처리 중인 요청을 보호한다.
alter table public.ai_quota_requests add column lease_expires_at timestamptz;
update public.ai_quota_requests
set lease_expires_at = updated_at + interval '5 minutes'
where status = 'reserved';

create function private.set_ai_quota_request_lease()
returns trigger language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'reserved' then
    new.lease_expires_at := coalesce(new.lease_expires_at, clock_timestamp() + interval '5 minutes');
  else
    new.lease_expires_at := null;
  end if;
  return new;
end;
$$;
revoke all on function private.set_ai_quota_request_lease() from public, anon, authenticated;
create trigger ai_quota_requests_lease
  before insert or update on public.ai_quota_requests
  for each row execute function private.set_ai_quota_request_lease();

alter table public.ai_quota_requests add constraint ai_quota_requests_lease_status_check
  check ((status = 'reserved') = (lease_expires_at is not null));
create index ai_quota_requests_expired_idx
  on public.ai_quota_requests (lease_expires_at, request_id)
  where status = 'reserved';

-- 오래 걸리는 정상 요청은 lease를 연장할 수 있다. 환불·완료 후 재연장은 불가하다.
create function public.renew_ai_quota_lease(p_user_id uuid, p_request_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or p_request_id is null then
    raise exception 'INVALID_QUOTA_ARGS';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ai_quota:' || p_user_id::text, 0));
  update public.ai_quota_requests
  set lease_expires_at = clock_timestamp() + interval '5 minutes',
      updated_at = clock_timestamp()
  where user_id = p_user_id and request_id = p_request_id and status = 'reserved';
  return found;
end;
$$;

-- 회수와 complete_ai_quiz_request는 동일한 사용자별 잠금으로 직렬화된다.
-- 다른 요청이 사용자 잠금을 잡고 있으면 이번 배치에서 건너뛰고 다음 실행에서 재검사한다.
create function public.reclaim_expired_ai_quota(p_limit int default 100)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_candidate record;
  v_req public.ai_quota_requests%rowtype;
  v_reclaimed int := 0;
begin
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'INVALID_LIMIT';
  end if;

  for v_candidate in
    select request_id, user_id
    from public.ai_quota_requests
    where status = 'reserved' and lease_expires_at <= clock_timestamp()
    order by lease_expires_at, request_id
    limit p_limit
  loop
    if not pg_try_advisory_xact_lock(hashtextextended('ai_quota:' || v_candidate.user_id::text, 0)) then
      continue;
    end if;

    select * into v_req
    from public.ai_quota_requests
    where request_id = v_candidate.request_id and user_id = v_candidate.user_id
      and status = 'reserved' and lease_expires_at <= clock_timestamp()
    for update;
    if not found then
      continue;
    end if;

    update public.ai_usage
    set count = count - 1
    where user_id = v_req.user_id and usage_date = v_req.usage_date and count > 0;
    if not found then
      raise exception 'USAGE_ROW_MISSING_OR_ZERO';
    end if;

    update public.ai_quota_requests
    set status = 'refunded', failure_reason = 'RESERVATION_EXPIRED', updated_at = clock_timestamp()
    where request_id = v_req.request_id;
    v_reclaimed := v_reclaimed + 1;
  end loop;
  return v_reclaimed;
end;
$$;

-- 수동 복구·운영 점검용 집계. 스케줄러와 자동 삭제 정책은 별도 결정한다.
create function public.inspect_ai_quota_recovery()
returns table (active_reservations bigint, expired_reservations bigint, refunded_requests bigint, oldest_expired_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select
    count(*) filter (where status = 'reserved' and lease_expires_at > now()),
    count(*) filter (where status = 'reserved' and lease_expires_at <= now()),
    count(*) filter (where status = 'refunded'),
    min(lease_expires_at) filter (where status = 'reserved' and lease_expires_at <= now())
  from public.ai_quota_requests;
$$;

revoke all on function public.renew_ai_quota_lease(uuid, uuid) from public, anon, authenticated;
revoke all on function public.reclaim_expired_ai_quota(int) from public, anon, authenticated;
revoke all on function public.inspect_ai_quota_recovery() from public, anon, authenticated;
grant execute on function public.renew_ai_quota_lease(uuid, uuid) to service_role;
grant execute on function public.reclaim_expired_ai_quota(int) to service_role;
grant execute on function public.inspect_ai_quota_recovery() to service_role;
