-- 방 RPC 테스트: 만들기, 초대 코드 입장, 코드 재발급, 방장 넘기기, 참여 방 개수 제한 (#8, #35)
-- 실행: npm run db:test. 모든 변경은 마지막 rollback으로 되돌린다.
-- 함수가 돌려준 값(방 id, 초대 코드)은 test.* 설정값에 잠시 담아 다음 문장에서 쓴다.
--
-- 등장인물: A 방장, B·C 멤버, D 늦게 온 사람, E 방을 많이 만드는 사람

begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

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
create function tests.code() returns text language sql as $$ select current_setting('test.code') $$;
grant execute on all functions in schema tests to anon, authenticated;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('cccccccc-0000-0000-0000-000000000001', 'a@test.dev', '{"nickname":"에이"}', 'authenticated', 'authenticated'),
  ('cccccccc-0000-0000-0000-000000000002', 'b@test.dev', '{"nickname":"비비"}', 'authenticated', 'authenticated'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@test.dev', '{"nickname":"씨씨"}', 'authenticated', 'authenticated'),
  ('cccccccc-0000-0000-0000-000000000004', 'd@test.dev', '{"nickname":"디디"}', 'authenticated', 'authenticated'),
  ('cccccccc-0000-0000-0000-000000000005', 'e@test.dev', '{"nickname":"이이"}', 'authenticated', 'authenticated');

-- 비로그인 ---------------------------------------------------------------------------
select tests.login_anon();
select throws_ok($$ select public.create_room('x') $$, '42501', null, '비로그인: create_room 호출 거부');

-- create_room ------------------------------------------------------------------------
select tests.login('cccccccc-0000-0000-0000-000000000001');
select set_config('test.room_id', (public.create_room('  아침반  ', 3)).id::text, true);
select set_config('test.code', (select invite_code from public.rooms where id = tests.room_id()), true);

select is((select name from public.rooms where id = tests.room_id()), '아침반', '방 이름 앞뒤 공백을 정리한다');
select is(
  (select role from public.room_members where room_id = tests.room_id() and user_id = 'cccccccc-0000-0000-0000-000000000001'),
  'owner', '만든 사람이 방장으로 들어간다'
);
select matches(tests.code(), '^[A-HJ-NP-Z2-9]{8}$', '초대 코드는 헷갈리는 문자 없이 8자리');
select throws_ok($$ select public.create_room('   ') $$, 'P0001', 'INVALID_NAME', '빈 이름 거부');
select throws_ok($$ select public.create_room(repeat('가', 41)) $$, 'P0001', 'INVALID_NAME', '41자 이름 거부');
select throws_ok($$ select public.create_room('x', 1) $$, 'P0001', 'INVALID_CAPACITY', '정원 1 거부');
select throws_ok($$ select public.create_room('x', 9) $$, 'P0001', 'INVALID_CAPACITY', '정원 9 거부');

-- join_room_by_code ------------------------------------------------------------------
select tests.login('cccccccc-0000-0000-0000-000000000002');
select is(
  public.join_room_by_code(lower(left(tests.code(), 4) || '-' || right(tests.code(), 4))),
  tests.room_id(), '소문자·하이픈이 섞인 코드로도 입장한다'
);
select is(public.join_room_by_code(tests.code()), tests.room_id(), '이미 멤버면 그대로 통과한다');
select is(
  (select count(*)::int from public.room_members where room_id = tests.room_id()), 2,
  '다시 입장해도 멤버가 중복되지 않는다'
);
select throws_ok(
  $$ select public.regenerate_invite_code(tests.room_id()) $$,
  'P0001', 'NOT_OWNER', '멤버는 초대 코드를 재발급할 수 없다'
);

select tests.login('cccccccc-0000-0000-0000-000000000003');
select throws_ok($$ select public.join_room_by_code('ZZZZZZZZ') $$, 'P0001', 'ROOM_NOT_FOUND', '없는 코드 거부');
select lives_ok($$ select public.join_room_by_code(tests.code()) $$, '세 번째 멤버 입장 (3/3)');

select tests.login('cccccccc-0000-0000-0000-000000000004');
select throws_ok($$ select public.join_room_by_code(tests.code()) $$, 'P0001', 'ROOM_FULL', '정원이 차면 입장 거부');

-- regenerate_invite_code -------------------------------------------------------------
select tests.login('cccccccc-0000-0000-0000-000000000001');
select set_config('test.old_code', tests.code(), true);
select set_config('test.code', public.regenerate_invite_code(tests.room_id()), true);
select isnt(tests.code(), current_setting('test.old_code'), '방장이 재발급하면 코드가 바뀐다');

select tests.login('cccccccc-0000-0000-0000-000000000004');
select throws_ok(
  $$ select public.join_room_by_code(current_setting('test.old_code')) $$,
  'P0001', 'ROOM_NOT_FOUND', '재발급 뒤 이전 코드로는 입장할 수 없다'
);

-- transfer_ownership -----------------------------------------------------------------
select tests.login('cccccccc-0000-0000-0000-000000000002');
select throws_ok(
  $$ select public.transfer_ownership(tests.room_id(), 'cccccccc-0000-0000-0000-000000000002') $$,
  'P0001', 'NOT_OWNER', '멤버는 방장을 넘길 수 없다'
);
select tests.login('cccccccc-0000-0000-0000-000000000001');
select throws_ok(
  $$ select public.transfer_ownership(tests.room_id(), 'cccccccc-0000-0000-0000-000000000001') $$,
  'P0001', 'INVALID_TARGET', '자기 자신에게는 넘길 수 없다'
);
select throws_ok(
  $$ select public.transfer_ownership(tests.room_id(), 'cccccccc-0000-0000-0000-000000000004') $$,
  'P0001', 'NOT_MEMBER', '방 밖 사람에게는 넘길 수 없다'
);
select lives_ok(
  $$ select public.transfer_ownership(tests.room_id(), 'cccccccc-0000-0000-0000-000000000002') $$,
  '방장 A가 멤버 B에게 방장을 넘긴다'
);
select is(
  (select owner_id from public.rooms where id = tests.room_id()),
  'cccccccc-0000-0000-0000-000000000002'::uuid, '넘긴 뒤 rooms.owner_id는 B'
);
select is(
  (select role from public.room_members where room_id = tests.room_id() and user_id = 'cccccccc-0000-0000-0000-000000000001'),
  'member', '넘긴 뒤 A는 일반 멤버'
);
select is(
  (select count(*)::int from public.room_members where room_id = tests.room_id() and role = 'owner'), 1,
  '방장은 여전히 한 명'
);
select throws_ok(
  $$ select public.regenerate_invite_code(tests.room_id()) $$,
  'P0001', 'NOT_OWNER', '이전 방장 A는 더 이상 초대 코드를 재발급할 수 없다'
);

-- 참여 방 10개 제한 ------------------------------------------------------------------
select tests.login('cccccccc-0000-0000-0000-000000000005');
select lives_ok(
  $$ select public.create_room('방 ' || g) from generate_series(1, 10) g $$,
  '방 10개까지는 만들 수 있다'
);
select throws_ok($$ select public.create_room('11번째') $$, 'P0001', 'ROOM_LIMIT', '11번째 방 만들기 거부');
select throws_ok(
  $$ select public.join_room_by_code(tests.code()) $$,
  'P0001', 'ROOM_LIMIT', '10개 참여 중이면 다른 방 입장도 거부'
);

-- 초대 코드 생성기 ---------------------------------------------------------------------
reset role;
select is(
  (select count(distinct c)::int from (select private.gen_invite_code() c from generate_series(1, 2000)) s
    where c ~ '^[A-HJ-NP-Z2-9]{8}$'),
  2000, '초대 코드 2000개가 모두 형식에 맞고 겹치지 않는다'
);

select * from finish();
rollback;
