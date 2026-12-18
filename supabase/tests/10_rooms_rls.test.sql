-- 방·멤버·프로필 RLS와 실시간 채널 권한 테스트 (#7, #11)
-- 실행: npm run db:test. 모든 변경은 마지막 rollback으로 되돌린다.
--
-- 등장인물
--   A 방장(R1)   B 멤버(R1)   E 멤버(R1)   C 외부인   D 다른 방(R2) 방장

begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

-- 테스트용 로그인 도우미 ---------------------------------------------------------
-- tests.login(uid): 그 사용자로 로그인한 것처럼 JWT와 역할을 바꾼다. postgres로 돌아올 때는 `reset role;`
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
grant execute on all functions in schema tests to anon, authenticated;

-- 준비 (postgres) ---------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.dev', '{"nickname":"에이"}', 'authenticated', 'authenticated'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'b@test.dev', '{"nickname":"비비"}', 'authenticated', 'authenticated'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'c@test.dev', '{"nickname":"씨씨"}', 'authenticated', 'authenticated'),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'd@test.dev', '{"nickname":"디디"}', 'authenticated', 'authenticated'),
  ('aaaaaaaa-0000-0000-0000-000000000005', 'e@test.dev', '{"nickname":"이이"}', 'authenticated', 'authenticated');

insert into public.rooms (id, name, owner_id, invite_code, max_members) values
  ('bbbbbbbb-0000-0000-0000-000000000001', '아침반', 'aaaaaaaa-0000-0000-0000-000000000001', 'K7PMQ2XR', 4),
  ('bbbbbbbb-0000-0000-0000-000000000002', '저녁반', 'aaaaaaaa-0000-0000-0000-000000000004', 'ZX9WQ3MN', 8);
insert into public.room_members (room_id, user_id, role) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'owner'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002', 'member'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000005', 'member'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000004', 'owner');

-- 외부인과 비로그인은 아무것도 못 본다 ------------------------------------------------
select tests.login('aaaaaaaa-0000-0000-0000-000000000003');
select is_empty($$ select * from public.rooms $$, '외부인 C: 방이 하나도 안 보인다');
select is_empty($$ select * from public.room_members $$, '외부인 C: 멤버 목록이 안 보인다');
select is((select count(*)::int from public.profiles), 1, '외부인 C: 프로필은 자기 것만 보인다');

select tests.login('aaaaaaaa-0000-0000-0000-000000000004');
select is_empty(
  $$ select * from public.room_members where room_id = 'bbbbbbbb-0000-0000-0000-000000000001' $$,
  '다른 방 방장 D: R1 멤버가 안 보인다'
);

select tests.login_anon();
select throws_ok($$ select * from public.rooms $$, '42501', null, '비로그인: rooms 조회 거부');
select throws_ok($$ select * from public.room_members $$, '42501', null, '비로그인: room_members 조회 거부');

-- 멤버는 자기 방만 본다 --------------------------------------------------------------
select tests.login('aaaaaaaa-0000-0000-0000-000000000002');
select is((select count(*)::int from public.rooms), 1, '멤버 B: 자기 방 1개만 보인다');
select is((select count(*)::int from public.room_members), 3, '멤버 B: 같은 방 멤버 3명이 보인다');
select is((select count(*)::int from public.profiles), 3, '멤버 B: 같은 방 멤버(본인 포함)의 프로필만 보인다');

-- 생성·핵심 값 변경은 RPC로만 --------------------------------------------------------
select tests.login('aaaaaaaa-0000-0000-0000-000000000001');
select throws_ok(
  $$ insert into public.rooms (name, owner_id, invite_code) values ('x', 'aaaaaaaa-0000-0000-0000-000000000001', 'ABCDEFGH') $$,
  '42501', null, '방장 A: rooms 직접 insert 거부'
);
select throws_ok(
  $$ update public.rooms set invite_code = 'ABCDEFGH' $$,
  '42501', null, '방장 A: 초대 코드 직접 변경 거부'
);
select throws_ok(
  $$ update public.rooms set owner_id = 'aaaaaaaa-0000-0000-0000-000000000002' $$,
  '42501', null, '방장 A: owner_id 직접 변경 거부'
);
select tests.login('aaaaaaaa-0000-0000-0000-000000000003');
select throws_ok(
  $$ insert into public.room_members (room_id, user_id) values ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000003') $$,
  '42501', null, '외부인 C: 멤버로 몰래 끼어들기 거부'
);
select tests.login('aaaaaaaa-0000-0000-0000-000000000002');
select throws_ok(
  $$ update public.room_members set role = 'owner' $$,
  '42501', null, '멤버 B: 자기 역할을 방장으로 변경 거부'
);

-- 방 수정은 방장만 -------------------------------------------------------------------
select tests.login('aaaaaaaa-0000-0000-0000-000000000002');
update public.rooms set name = '해킹' where id = 'bbbbbbbb-0000-0000-0000-000000000001';
reset role;
select is(
  (select name from public.rooms where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  '아침반', '멤버 B: 방 이름 변경은 반영되지 않는다'
);

select tests.login('aaaaaaaa-0000-0000-0000-000000000001');
update public.rooms set name = '새 이름' where id = 'bbbbbbbb-0000-0000-0000-000000000001';
reset role;
select is(
  (select name from public.rooms where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  '새 이름', '방장 A: 방 이름을 바꿀 수 있다'
);

select tests.login('aaaaaaaa-0000-0000-0000-000000000001');
select throws_ok(
  $$ update public.rooms set max_members = 2 where id = 'bbbbbbbb-0000-0000-0000-000000000001' $$,
  '23514', null, '방장 A: 정원을 현재 인원(3)보다 작게 줄일 수 없다'
);

-- 나가기·강퇴 ----------------------------------------------------------------------
select tests.login('aaaaaaaa-0000-0000-0000-000000000002');
delete from public.room_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000005';
select tests.login('aaaaaaaa-0000-0000-0000-000000000004');
delete from public.room_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000002';
select tests.login('aaaaaaaa-0000-0000-0000-000000000001');
delete from public.room_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
reset role;
select ok(
  exists (select 1 from public.room_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000005'),
  '멤버 B: 다른 멤버를 내보낼 수 없다'
);
select ok(
  exists (select 1 from public.room_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  '다른 방 방장 D: R1 멤버를 내보낼 수 없다'
);
select ok(
  exists (select 1 from public.room_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  '방장 A: 스스로 나갈 수 없다 (방장을 넘기거나 방을 삭제해야 한다)'
);

select tests.login('aaaaaaaa-0000-0000-0000-000000000002');
delete from public.room_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000002';
select tests.login('aaaaaaaa-0000-0000-0000-000000000001');
delete from public.room_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000005';
reset role;
select ok(
  not exists (select 1 from public.room_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000002'),
  '멤버 B: 스스로 나갈 수 있다'
);
select ok(
  not exists (select 1 from public.room_members where user_id = 'aaaaaaaa-0000-0000-0000-000000000005'),
  '방장 A: 멤버 E를 내보낼 수 있다'
);

select tests.login('aaaaaaaa-0000-0000-0000-000000000002');
select is_empty($$ select * from public.rooms $$, '나간 B: 방이 더 이상 안 보인다');

-- 실시간 채널 권한 (room:<id>) -------------------------------------------------------
select tests.login('aaaaaaaa-0000-0000-0000-000000000001');
select ok(
  private.can_use_room_topic('room:bbbbbbbb-0000-0000-0000-000000000001'),
  '방장 A: 자기 방 채널을 쓸 수 있다'
);
select ok(
  not private.can_use_room_topic('room:bbbbbbbb-0000-0000-0000-000000000002'),
  '방장 A: 다른 방 채널은 쓸 수 없다'
);
select ok(not private.can_use_room_topic('room:abc'), '형식이 틀린 채널 이름은 거부');
select tests.login('aaaaaaaa-0000-0000-0000-000000000003');
select ok(
  not private.can_use_room_topic('room:bbbbbbbb-0000-0000-0000-000000000001'),
  '외부인 C: 방 채널을 쓸 수 없다'
);

-- 방 삭제는 방장만, 멤버도 함께 지워진다 -------------------------------------------------
select tests.login('aaaaaaaa-0000-0000-0000-000000000004');
delete from public.rooms where id = 'bbbbbbbb-0000-0000-0000-000000000001';
reset role;
select ok(
  exists (select 1 from public.rooms where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  '다른 방 방장 D: R1을 삭제할 수 없다'
);

select tests.login('aaaaaaaa-0000-0000-0000-000000000001');
delete from public.rooms where id = 'bbbbbbbb-0000-0000-0000-000000000001';
reset role;
select ok(
  not exists (select 1 from public.room_members where room_id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  '방장 A: 방을 삭제하면 멤버 행도 함께 지워진다'
);

select * from finish();
rollback;
