-- #65 AI 사용량 조회(SR-04) 및 요청 단위 쿼터 차감·완료·환불(SR-05) pgTAP 테스트
-- 실행: npm run db:test. 모든 변경은 마지막 rollback으로 되돌린다.

begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

create schema tests;
grant usage on schema tests to anon, authenticated, service_role;

create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function tests.login_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
end $$;

create function tests.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
end $$;

create function tests.kst_today() returns date language sql as $$
  select (now() at time zone 'Asia/Seoul')::date
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('cdcdcdcd-0000-0000-0000-000000000001', 'quota-a@test.dev', '{"nickname":"쿼터A"}', 'authenticated', 'authenticated'),
  ('cdcdcdcd-0000-0000-0000-000000000002', 'quota-b@test.dev', '{"nickname":"쿼터B"}', 'authenticated', 'authenticated');

select tests.login('cdcdcdcd-0000-0000-0000-000000000001');
insert into public.study_logs (subject, content, duration_min) values ('운영체제', '프로세스와 스레드', 40);
select set_config('test.log_a', (select id from public.study_logs limit 1)::text, true);

select tests.login('cdcdcdcd-0000-0000-0000-000000000002');
insert into public.study_logs (subject, content, duration_min) values ('네트워크', 'TCP 3-way handshake', 35);
select set_config('test.log_b', (select id from public.study_logs limit 1)::text, true);

-- 1. 권한 검증 (authenticated / anon 차단) -------------------------------------------
select ok(has_function_privilege('authenticated', 'public.get_my_ai_usage()', 'EXECUTE'), 'authenticated can execute get_my_ai_usage');
select ok(not has_function_privilege('anon', 'public.get_my_ai_usage()', 'EXECUTE'), 'anon cannot execute get_my_ai_usage');
select ok(not has_function_privilege('authenticated', 'public.reserve_ai_quota(uuid, uuid, uuid, int)', 'EXECUTE'), 'authenticated cannot execute reserve_ai_quota');
select ok(not has_function_privilege('authenticated', 'public.complete_ai_quiz_request(uuid, uuid, jsonb, text)', 'EXECUTE'), 'authenticated cannot execute complete_ai_quiz_request');
select ok(not has_function_privilege('authenticated', 'public.refund_ai_quota_request(uuid, uuid, text)', 'EXECUTE'), 'authenticated cannot execute refund_ai_quota_request');
select ok(not has_function_privilege('anon', 'public.refund_ai_quota_request(uuid, uuid, text)', 'EXECUTE'), 'anon cannot execute refund_ai_quota_request');

select tests.login('cdcdcdcd-0000-0000-0000-000000000001');
select throws_ok(
  $$ select * from public.ai_quota_requests $$,
  '42501', null, 'authenticated cannot read ai_quota_requests'
);
select throws_ok(
  $$ select * from public.refund_ai_quota_request('cdcdcdcd-0000-0000-0000-000000000001', '11111111-1111-4111-8111-111111111111', 'abuse') $$,
  '42501', null, 'authenticated cannot invoke refund_ai_quota_request'
);

-- 2. SR-04 사용량 조회 (사용 기록 없음 -> 0, DB 한국 날짜 반환) -----------------------
select is((select used from public.get_my_ai_usage()), 0, 'no usage row returns 0');
select is((select usage_date from public.get_my_ai_usage()), tests.kst_today(), 'get_my_ai_usage returns Korea date');

select tests.login_anon();
select throws_ok(
  $$ select * from public.get_my_ai_usage() $$,
  '42501', null, 'anon execution of get_my_ai_usage is denied'
);

-- 3. SR-05 요청 단위 차감·완료·중복 요청·일일 한도 (service_role) --------------------
select tests.as_service();

-- 첫 번째 요청 예약 및 완료
select is(
  (select outcome from public.reserve_ai_quota(
    'cdcdcdcd-0000-0000-0000-000000000001',
    current_setting('test.log_a')::uuid,
    '11111111-1111-4111-8111-111111111101',
    2
  )),
  'reserved', 'first request reserves quota'
);

-- 진행 중 동일 request_id 재요청: 추가 차감 없이 duplicate_in_progress 반환
select is(
  (select outcome from public.reserve_ai_quota(
    'cdcdcdcd-0000-0000-0000-000000000001',
    current_setting('test.log_a')::uuid,
    '11111111-1111-4111-8111-111111111101',
    2
  )),
  'duplicate_in_progress', 'duplicate in-flight request_id does not deduct twice'
);
select is(
  (select count from public.ai_usage where user_id = 'cdcdcdcd-0000-0000-0000-000000000001' and usage_date = tests.kst_today()),
  1, 'count remains 1 after duplicate in-flight request'
);

-- 퀴즈 완료 저장
select lives_ok(
  $$ select * from public.complete_ai_quiz_request(
    'cdcdcdcd-0000-0000-0000-000000000001',
    '11111111-1111-4111-8111-111111111101',
    '[{"question":"Q1","choices":["A","B","C","D"],"answer_index":0,"explanation":"E1"}]'::jsonb,
    'test-model'
  ) $$,
  'complete_ai_quiz_request saves quiz and marks completed'
);

-- 완료된 동일 request_id 재요청: duplicate_completed + 기존 quiz_id 반환, 추가 차감 없음
select is(
  (select outcome from public.reserve_ai_quota(
    'cdcdcdcd-0000-0000-0000-000000000001',
    current_setting('test.log_a')::uuid,
    '11111111-1111-4111-8111-111111111101',
    2
  )),
  'duplicate_completed', 'completed request_id returns duplicate_completed without re-deducting'
);
select ok(
  (select quiz_id is not null from public.reserve_ai_quota(
    'cdcdcdcd-0000-0000-0000-000000000001',
    current_setting('test.log_a')::uuid,
    '11111111-1111-4111-8111-111111111101',
    2
  )),
  'duplicate_completed returns existing quiz_id'
);

-- 완료된 요청에 대한 환불 시도 차단
select is(
  (select refunded from public.refund_ai_quota_request(
    'cdcdcdcd-0000-0000-0000-000000000001',
    '11111111-1111-4111-8111-111111111101',
    'late_error'
  )),
  false, 'completed request cannot be refunded'
);
select is(
  (select count from public.ai_usage where user_id = 'cdcdcdcd-0000-0000-0000-000000000001' and usage_date = tests.kst_today()),
  1, 'usage count untouched after refund attempt on completed request'
);

-- 두 번째 요청 예약 -> 한도(2) 도달 -> 세 번째 요청 limit_exceeded
select is(
  (select used from public.reserve_ai_quota(
    'cdcdcdcd-0000-0000-0000-000000000001',
    current_setting('test.log_a')::uuid,
    '11111111-1111-4111-8111-111111111102',
    2
  )),
  2, 'second request reaches daily limit 2'
);
select is(
  (select outcome from public.reserve_ai_quota(
    'cdcdcdcd-0000-0000-0000-000000000001',
    current_setting('test.log_a')::uuid,
    '11111111-1111-4111-8111-111111111103',
    2
  )),
  'limit_exceeded', 'third request blocked at limit'
);

-- 두 번째 요청 실패 환불 및 중복 환불 방지
select is(
  (select refunded from public.refund_ai_quota_request(
    'cdcdcdcd-0000-0000-0000-000000000001',
    '11111111-1111-4111-8111-111111111102',
    'AI_FAILED'
  )),
  true, 'first refund succeeds'
);
select is(
  (select count from public.ai_usage where user_id = 'cdcdcdcd-0000-0000-0000-000000000001' and usage_date = tests.kst_today()),
  1, 'usage drops from 2 to 1 after refund'
);
select is(
  (select already_refunded from public.refund_ai_quota_request(
    'cdcdcdcd-0000-0000-0000-000000000001',
    '11111111-1111-4111-8111-111111111102',
    'AI_FAILED'
  )),
  true, 'second refund is idempotent already_refunded'
);
select is(
  (select count from public.ai_usage where user_id = 'cdcdcdcd-0000-0000-0000-000000000001' and usage_date = tests.kst_today()),
  1, 'duplicate refund does NOT steal first completed request quota'
);
select throws_ok(
  $$ select * from public.complete_ai_quiz_request(
    'cdcdcdcd-0000-0000-0000-000000000001',
    '11111111-1111-4111-8111-111111111102',
    '[{"question":"Q2","choices":["A","B","C","D"],"answer_index":0,"explanation":"E2"}]'::jsonb,
    'test-model'
  ) $$,
  'P0001', 'REQUEST_ALREADY_REFUNDED', 'cannot complete an already refunded request'
);

-- 4. 한국 자정 경계 시뮬레이션: 어제 차감된 요청을 오늘 환불해도 오늘 사용량은 감소하지 않음 ----
insert into public.ai_usage (user_id, usage_date, count)
values
  ('cdcdcdcd-0000-0000-0000-000000000002', tests.kst_today() - 1, 2),
  ('cdcdcdcd-0000-0000-0000-000000000002', tests.kst_today(), 1);

insert into public.ai_quota_requests (request_id, user_id, study_log_id, usage_date, status)
values (
  '22222222-2222-4222-8222-222222222201',
  'cdcdcdcd-0000-0000-0000-000000000002',
  current_setting('test.log_b')::uuid,
  tests.kst_today() - 1,
  'reserved'
);

select is(
  (select usage_date from public.refund_ai_quota_request(
    'cdcdcdcd-0000-0000-0000-000000000002',
    '22222222-2222-4222-8222-222222222201',
    'AI_TIMEOUT'
  )),
  tests.kst_today() - 1, 'midnight-crossing refund targets yesterday usage_date'
);
select is(
  (select count from public.ai_usage where user_id = 'cdcdcdcd-0000-0000-0000-000000000002' and usage_date = tests.kst_today() - 1),
  1, 'yesterday usage decremented from 2 to 1'
);
select is(
  (select count from public.ai_usage where user_id = 'cdcdcdcd-0000-0000-0000-000000000002' and usage_date = tests.kst_today()),
  1, 'today usage untouched by yesterday refund'
);

-- 5. 사용자 격리 및 제약조건 ---------------------------------------------------------
select throws_ok(
  $$ select * from public.reserve_ai_quota(
    'cdcdcdcd-0000-0000-0000-000000000002',
    current_setting('test.log_b')::uuid,
    '11111111-1111-4111-8111-111111111101',
    5
  ) $$,
  'P0001', 'REQUEST_ID_CONFLICT', 'another user cannot hijack an existing request_id'
);
select is(
  (select refunded from public.refund_ai_quota_request(
    'cdcdcdcd-0000-0000-0000-000000000002',
    '11111111-1111-4111-8111-111111111101',
    'cross_user'
  )),
  false, 'user B cannot refund user A request_id'
);
select throws_ok(
  $$ insert into public.ai_quota_requests (request_id, user_id, study_log_id, usage_date, status, quiz_id)
     values (
       '33333333-3333-4333-8333-333333333301',
       'cdcdcdcd-0000-0000-0000-000000000001',
       current_setting('test.log_a')::uuid,
       tests.kst_today(),
       'refunded',
       (select id from public.quizzes limit 1)
     ) $$,
  '23514', null, 'non-completed request cannot reference a quiz_id'
);
select throws_ok(
  $$ insert into public.ai_quota_requests (request_id, user_id, study_log_id, usage_date, status)
     values (
       '33333333-3333-4333-8333-333333333302',
       'cdcdcdcd-0000-0000-0000-000000000001',
       current_setting('test.log_b')::uuid,
       tests.kst_today(),
       'reserved'
     ) $$,
  '23503', null, 'request cannot reference another user study_log'
);

-- 사용자 A가 자기 사용량을 get_my_ai_usage로 조회하면 1 (사용자 B의 어제/오늘 기록 혼입 없음)
select tests.login('cdcdcdcd-0000-0000-0000-000000000001');
select is((select used from public.get_my_ai_usage()), 1, 'user A sees exact own today usage 1');

select * from finish();
rollback;
