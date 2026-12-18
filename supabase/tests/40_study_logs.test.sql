-- 학습 기록 RLS 테스트: 본인만 보고 쓰고 고치고 지운다, 내가 속한 방만 붙일 수 있다 (#17)
-- 실행: npm run db:test. 모든 변경은 마지막 rollback으로 되돌린다.
--
-- 등장인물: A 기록 주인, B 같은 방 멤버, X 방 밖의 사람

begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

create schema tests;
grant usage on schema tests to anon, authenticated;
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
create function tests.room_id() returns uuid language sql as $$ select current_setting('test.room_id')::uuid $$;
create function tests.other_room_id() returns uuid language sql as $$ select current_setting('test.other_room_id')::uuid $$;
create function tests.log_id() returns uuid language sql as $$ select current_setting('test.log_id')::uuid $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'a@test.dev', '{"nickname":"에이"}', 'authenticated', 'authenticated'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'b@test.dev', '{"nickname":"비비"}', 'authenticated', 'authenticated'),
  ('eeeeeeee-0000-0000-0000-000000000003', 'x@test.dev', '{"nickname":"엑스"}', 'authenticated', 'authenticated');

-- A가 방을 만들고 B가 들어온다. X는 따로 방을 만든다.
select tests.login('eeeeeeee-0000-0000-0000-000000000001');
select set_config('test.room_id', (public.create_room('기록방')).id::text, true);
select set_config('test.code', (select invite_code from public.rooms where id = tests.room_id()), true);
select tests.login('eeeeeeee-0000-0000-0000-000000000002');
select public.join_room_by_code(current_setting('test.code'));
select tests.login('eeeeeeee-0000-0000-0000-000000000003');
select set_config('test.other_room_id', (public.create_room('남의 방')).id::text, true);

-- 작성 ------------------------------------------------------------------------------
select tests.login('eeeeeeee-0000-0000-0000-000000000001');
select lives_ok(
  $$ insert into public.study_logs (room_id, subject, content, duration_min)
     values (tests.room_id(), '행정법', '행정행위의 하자와 취소', 50) $$,
  '내 방을 붙여 기록을 쓴다'
);
select set_config('test.log_id', (select id from public.study_logs limit 1)::text, true);
select is(
  (select user_id from public.study_logs where id = tests.log_id()),
  'eeeeeeee-0000-0000-0000-000000000001'::uuid, '작성자는 로그인한 사람으로 채워진다'
);
select lives_ok(
  $$ insert into public.study_logs (subject, content, duration_min) values ('영어', '단어 50개', 30) $$,
  '방 없이도 쓴다'
);
select throws_ok(
  $$ insert into public.study_logs (user_id, subject, content, duration_min)
     values ('eeeeeeee-0000-0000-0000-000000000002', '대리', '남의 이름으로', 10) $$,
  '42501', null, '작성자를 직접 정할 수 없다'
);
select throws_ok(
  $$ insert into public.study_logs (room_id, subject, content, duration_min)
     values (tests.other_room_id(), '몰래', '남의 방 이름으로', 10) $$,
  '42501', null, '내가 멤버가 아닌 방은 붙일 수 없다'
);
select throws_ok(
  $$ insert into public.study_logs (subject, content, duration_min) values ('', '내용', 10) $$,
  '23514', null, '빈 과목 거부'
);
select throws_ok(
  $$ insert into public.study_logs (subject, content, duration_min) values (repeat('가', 41), '내용', 10) $$,
  '23514', null, '41자 과목 거부'
);
select throws_ok(
  $$ insert into public.study_logs (subject, content, duration_min) values ('과목', '   ', 10) $$,
  '23514', null, '빈 내용 거부'
);
select throws_ok(
  $$ insert into public.study_logs (subject, content, duration_min) values ('과목', repeat('a', 4001), 10) $$,
  '23514', null, '4001자 내용 거부'
);
select throws_ok(
  $$ insert into public.study_logs (subject, content, duration_min) values ('과목', '내용', 0) $$,
  '23514', null, '0분 거부'
);
select throws_ok(
  $$ insert into public.study_logs (subject, content, duration_min) values ('과목', '내용', 721) $$,
  '23514', null, '721분 거부'
);

-- 조회: 본인만 -----------------------------------------------------------------------
select is((select count(*)::int from public.study_logs), 2, 'A는 자기 기록 2개를 본다');
select tests.login('eeeeeeee-0000-0000-0000-000000000002');
select is((select count(*)::int from public.study_logs), 0, '같은 방 멤버도 남의 기록은 못 본다');
select tests.login_anon();
select throws_ok($$ select * from public.study_logs $$, '42501', null, '비로그인은 조회 거부');

-- 수정·삭제: 본인만 --------------------------------------------------------------------
select tests.login('eeeeeeee-0000-0000-0000-000000000002');
update public.study_logs set content = '덮어쓰기' where id = tests.log_id();
delete from public.study_logs where id = tests.log_id();
select tests.login('eeeeeeee-0000-0000-0000-000000000001');
select is(
  (select content from public.study_logs where id = tests.log_id()),
  '행정행위의 하자와 취소', '남이 고치거나 지울 수 없다 (0행)'
);

update public.study_logs set subject = '행정법 총론', duration_min = 60 where id = tests.log_id();
select is(
  (select subject || ':' || duration_min from public.study_logs where id = tests.log_id()),
  '행정법 총론:60', '본인은 과목·내용·시간을 고친다'
);
select throws_ok(
  $$ update public.study_logs set user_id = 'eeeeeeee-0000-0000-0000-000000000002' where id = tests.log_id() $$,
  '42501', null, '작성자는 바꿀 수 없다'
);
select throws_ok(
  $$ update public.study_logs set room_id = null where id = tests.log_id() $$,
  '42501', null, '방은 바꿀 수 없다'
);
select throws_ok(
  $$ update public.study_logs set created_at = now() - interval '1 day' where id = tests.log_id() $$,
  '42501', null, '작성 시각은 바꿀 수 없다'
);

-- 방이 지워져도 기록은 남는다 ------------------------------------------------------------
delete from public.rooms where id = tests.room_id();
select is(
  (select room_id from public.study_logs where id = tests.log_id()), null,
  '방을 지우면 기록의 방만 비워진다'
);

delete from public.study_logs where id = tests.log_id();
select is((select count(*)::int from public.study_logs), 1, '본인은 자기 기록을 지운다');

-- 탈퇴(프로필 삭제)하면 기록도 지워진다
reset role;
delete from auth.users where id = 'eeeeeeee-0000-0000-0000-000000000001';
select is(
  (select count(*)::int from public.study_logs where user_id = 'eeeeeeee-0000-0000-0000-000000000001'),
  0, '계정을 지우면 기록도 지워진다'
);

select * from finish();
rollback;
