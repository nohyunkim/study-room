-- AI 하루 한도와 퀴즈 권한 테스트 (#18)
-- 실행: npm run db:test. 모든 변경은 마지막 rollback으로 되돌린다.
-- 한도 함수는 Edge Function이 service role로 부른다. 테스트에서도 role을 service_role로 바꿔 부른다.
--
-- 등장인물: A 퀴즈 주인, B 다른 사용자

begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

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
create function tests.log_id() returns uuid language sql as $$ select current_setting('test.log_id')::uuid $$;
create function tests.b_log_id() returns uuid language sql as $$ select current_setting('test.b_log_id')::uuid $$;
create function tests.kst_today() returns date language sql as $$ select (now() at time zone 'Asia/Seoul')::date $$;
grant execute on all functions in schema tests to anon, authenticated, service_role;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('abababab-0000-0000-0000-000000000001', 'a@test.dev', '{"nickname":"에이"}', 'authenticated', 'authenticated'),
  ('abababab-0000-0000-0000-000000000002', 'b@test.dev', '{"nickname":"비비"}', 'authenticated', 'authenticated');

-- 사용자는 한도 함수를 부를 수 없다 ------------------------------------------------------
select tests.login('abababab-0000-0000-0000-000000000001');
select throws_ok(
  $$ select public.consume_ai_quota('abababab-0000-0000-0000-000000000001', 1000) $$,
  '42501', null, '로그인 사용자는 consume_ai_quota를 부를 수 없다'
);
select throws_ok(
  $$ select public.refund_ai_quota('abababab-0000-0000-0000-000000000001') $$,
  '42501', null, '로그인 사용자는 refund_ai_quota를 부를 수 없다'
);
select throws_ok(
  $$ insert into public.ai_usage (user_id, count) values ('abababab-0000-0000-0000-000000000001', 0) $$,
  '42501', null, '사용량을 직접 쓸 수 없다'
);
select tests.login_anon();
select throws_ok(
  $$ select public.consume_ai_quota('abababab-0000-0000-0000-000000000001', 5) $$,
  '42501', null, '비로그인도 부를 수 없다'
);

-- 하루 한도 (service role) --------------------------------------------------------------
select tests.as_service();
select is(public.consume_ai_quota('abababab-0000-0000-0000-000000000001', 3), 1, '첫 호출: 1회');
select is(public.consume_ai_quota('abababab-0000-0000-0000-000000000001', 3), 2, '두 번째: 2회');
select is(public.consume_ai_quota('abababab-0000-0000-0000-000000000001', 3), 3, '세 번째: 3회 (한도)');
select is(public.consume_ai_quota('abababab-0000-0000-0000-000000000001', 3), null, '한도를 넘으면 null');
select is(
  (select count from public.ai_usage
   where user_id = 'abababab-0000-0000-0000-000000000001' and usage_date = tests.kst_today()),
  3, '한도를 넘은 호출은 횟수를 늘리지 않는다'
);
select is(public.refund_ai_quota('abababab-0000-0000-0000-000000000001'), 2, '실패하면 한 번 되돌린다');
select is(public.consume_ai_quota('abababab-0000-0000-0000-000000000001', 3), 3, '되돌린 만큼 다시 쓸 수 있다');
select is(public.consume_ai_quota('abababab-0000-0000-0000-000000000002', 3), 1, '사용자마다 따로 센다');

-- 어제 기록은 오늘 한도에 영향이 없다
update public.ai_usage set usage_date = usage_date - 1
where user_id = 'abababab-0000-0000-0000-000000000002';
select is(public.consume_ai_quota('abababab-0000-0000-0000-000000000002', 1), 1, '날짜가 바뀌면 새로 센다 (한국 시간)');
select is(
  public.refund_ai_quota('abababab-0000-0000-0000-000000000002', tests.kst_today() - 1), 0,
  '날짜를 주면 그날 것을 되돌린다'
);
select is(public.refund_ai_quota('abababab-0000-0000-0000-000000000002', tests.kst_today() - 1), 0, '0 아래로 내려가지 않는다');
select throws_ok(
  $$ select public.consume_ai_quota('abababab-0000-0000-0000-000000000001', 0) $$,
  'P0001', 'INVALID_QUOTA_ARGS', '한도 0은 잘못된 값'
);

-- 사용량 조회: 본인만
select tests.login('abababab-0000-0000-0000-000000000001');
select is((select count(*)::int from public.ai_usage), 1, '본인 사용량만 보인다');

-- 퀴즈 ------------------------------------------------------------------------------
insert into public.study_logs (subject, content, duration_min) values ('민법', '물권변동', 50);
select set_config('test.log_id', (select id from public.study_logs limit 1)::text, true);
select tests.login('abababab-0000-0000-0000-000000000002');
insert into public.study_logs (subject, content, duration_min) values ('영어', '단어', 30);
select set_config('test.b_log_id', (select id from public.study_logs limit 1)::text, true);

select tests.login('abababab-0000-0000-0000-000000000001');
select throws_ok(
  $$ insert into public.quizzes (user_id, study_log_id, questions, model)
     values ('abababab-0000-0000-0000-000000000001', tests.log_id(), '[{}]', 'm') $$,
  '42501', null, '사용자는 퀴즈를 직접 만들 수 없다'
);

select tests.as_service();
select lives_ok(
  $$ insert into public.quizzes (user_id, study_log_id, questions, model)
     values ('abababab-0000-0000-0000-000000000001', tests.log_id(), '[{"question":"q"}]', 'test-model') $$,
  'service role은 퀴즈를 만든다'
);
select throws_ok(
  $$ insert into public.quizzes (user_id, study_log_id, questions, model)
     values ('abababab-0000-0000-0000-000000000001', tests.b_log_id(), '[{"question":"q"}]', 'test-model') $$,
  '23503', null, '남의 기록에 내 퀴즈를 붙일 수 없다'
);
select throws_ok(
  $$ insert into public.quizzes (user_id, study_log_id, questions, model)
     values ('abababab-0000-0000-0000-000000000001', tests.log_id(), '{"question":"q"}', 'test-model') $$,
  '23514', null, '문제 목록은 배열이어야 한다'
);

select tests.login('abababab-0000-0000-0000-000000000002');
select is((select count(*)::int from public.quizzes), 0, '남의 퀴즈는 안 보인다');
delete from public.quizzes;
select tests.login('abababab-0000-0000-0000-000000000001');
select is((select count(*)::int from public.quizzes), 1, '남이 지울 수 없고 본인은 본다');

delete from public.study_logs where id = tests.log_id();
reset role;
select is(
  (select count(*)::int from public.quizzes where study_log_id = tests.log_id()), 0,
  '기록을 지우면 퀴즈도 지워진다'
);

select * from finish();
rollback;
