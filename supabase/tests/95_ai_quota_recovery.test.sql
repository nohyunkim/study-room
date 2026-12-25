-- #73 SR-18: 만료 회수·상태 전이·중복 환불·한국 날짜·권한
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

create schema tests;
grant usage on schema tests to authenticated, service_role;
create function tests.as_service() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
end $$;
grant execute on function tests.as_service() to authenticated, service_role;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('edededed-0000-0000-0000-000000000001', 'recover-a@test.dev', '{"nickname":"복구A"}', 'authenticated', 'authenticated');
insert into public.study_logs (user_id, subject, content, duration_min)
values ('edededed-0000-0000-0000-000000000001', '수학', '예약 회수', 10);
select set_config('test.log_id', (select id from public.study_logs where user_id = 'edededed-0000-0000-0000-000000000001')::text, true);

select ok(not has_function_privilege('authenticated', 'public.reclaim_expired_ai_quota(int)', 'EXECUTE'), '일반 사용자는 회수 불가');
select ok(not has_function_privilege('anon', 'public.inspect_ai_quota_recovery()', 'EXECUTE'), '비로그인은 진단 불가');
select ok(has_function_privilege('service_role', 'public.reclaim_expired_ai_quota(int)', 'EXECUTE'), '서비스 역할은 회수 가능');
select ok(has_function_privilege('service_role', 'public.renew_ai_quota_lease(uuid, uuid)', 'EXECUTE'), '서비스 역할은 연장 가능');
select throws_ok($$ select public.reclaim_expired_ai_quota(0) $$, 'P0001', 'INVALID_LIMIT', '잘못된 배치 한도 거부');

select tests.as_service();
select is((select outcome from public.reserve_ai_quota(
  'edededed-0000-0000-0000-000000000001', current_setting('test.log_id')::uuid,
  'edededed-1111-4111-8111-000000000001', 5)), 'reserved', '예약 생성');
select ok((select lease_expires_at > now() from public.ai_quota_requests where request_id = 'edededed-1111-4111-8111-000000000001'), '예약에 미래 만료 시각');
select is(public.reclaim_expired_ai_quota(), 0, '정상 처리 중인 예약은 회수하지 않음');
select is(public.renew_ai_quota_lease('edededed-0000-0000-0000-000000000001', 'edededed-1111-4111-8111-000000000001'), true, '예약 연장');
select is((select active_reservations from public.inspect_ai_quota_recovery()), 1::bigint, '활성 예약 진단');

reset role;
update public.ai_quota_requests set lease_expires_at = clock_timestamp() - interval '1 second'
where request_id = 'edededed-1111-4111-8111-000000000001';
select tests.as_service();
select is((select expired_reservations from public.inspect_ai_quota_recovery()), 1::bigint, '만료 예약 진단');
select is(public.reclaim_expired_ai_quota(), 1, '고아 예약 1건 회수');
select is((select status from public.ai_quota_requests where request_id = 'edededed-1111-4111-8111-000000000001'), 'refunded', '회수 후 환불 상태');
select is((select failure_reason from public.ai_quota_requests where request_id = 'edededed-1111-4111-8111-000000000001'), 'RESERVATION_EXPIRED', '회수 사유 보존');
select is((select count from public.ai_usage where user_id = 'edededed-0000-0000-0000-000000000001'), 0, '쿼터 1회만 환불');
select is(public.reclaim_expired_ai_quota(), 0, '중복 회수 없음');
select is(public.renew_ai_quota_lease('edededed-0000-0000-0000-000000000001', 'edededed-1111-4111-8111-000000000001'), false, '환불 뒤 연장 차단');
select throws_ok($$ select * from public.complete_ai_quiz_request(
  'edededed-0000-0000-0000-000000000001', 'edededed-1111-4111-8111-000000000001',
  '[{"question":"Q","choices":["A","B","C","D"],"answer_index":0,"explanation":"E"}]'::jsonb, 'test') $$,
  'P0001', 'REQUEST_ALREADY_REFUNDED', '환불 뒤 늦은 저장 차단');
select is((select already_refunded from public.refund_ai_quota_request(
  'edededed-0000-0000-0000-000000000001', 'edededed-1111-4111-8111-000000000001', 'retry')), true,
  '중복 환불 방지');

-- 한국 자정 이전에 차감한 예약은 오늘 횟수가 아니라 원래 usage_date에서 환불한다.
select is((select outcome from public.reserve_ai_quota(
  'edededed-0000-0000-0000-000000000001', current_setting('test.log_id')::uuid,
  'edededed-1111-4111-8111-000000000002', 5)), 'reserved', '두 번째 예약 생성');
reset role;
update public.ai_usage set usage_date = (now() at time zone 'Asia/Seoul')::date - 1
where user_id = 'edededed-0000-0000-0000-000000000001';
update public.ai_quota_requests
set usage_date = (now() at time zone 'Asia/Seoul')::date - 1,
    lease_expires_at = clock_timestamp() - interval '1 second'
where request_id = 'edededed-1111-4111-8111-000000000002';
select tests.as_service();
select is(public.reclaim_expired_ai_quota(), 1, '자정 경계 예약 회수');
select is((select count from public.ai_usage where user_id = 'edededed-0000-0000-0000-000000000001' and usage_date = (now() at time zone 'Asia/Seoul')::date - 1), 0, '원래 날짜의 사용량 환불');

select * from finish();
rollback;
