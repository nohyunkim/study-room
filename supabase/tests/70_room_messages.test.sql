-- 방 채팅 테스트: room_messages 조회 권한, send_room_message RPC (#57)
-- 실행: npm run db:test. 모든 변경은 마지막 rollback으로 되돌린다.
-- 트랜잭션 안에서는 now()가 고정이라 같은 트랜잭션의 메시지는 모두 "10초 안"이다.
-- 시간이 흐른 상황은 postgres 권한으로 created_at을 과거로 옮겨서 흉내 낸다.
--
-- 등장인물: A 방장, B 멤버, X 방 밖의 사람

begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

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
grant execute on all functions in schema tests to anon, authenticated;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'a@chat.dev', '{"nickname":"에이"}', 'authenticated', 'authenticated'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'b@chat.dev', '{"nickname":"비비"}', 'authenticated', 'authenticated'),
  ('eeeeeeee-0000-0000-0000-000000000003', 'x@chat.dev', '{"nickname":"엑스"}', 'authenticated', 'authenticated');

select tests.login('eeeeeeee-0000-0000-0000-000000000001');
select set_config('test.room_id', (public.create_room('채팅방')).id::text, true);
select set_config('test.code', (select invite_code from public.rooms where id = tests.room_id()), true);
select tests.login('eeeeeeee-0000-0000-0000-000000000002');
select public.join_room_by_code(current_setting('test.code'));

-- 보내기 ---------------------------------------------------------------------------------
select tests.login('eeeeeeee-0000-0000-0000-000000000001');
select is(
  (select row(nickname, body, user_id)::text
   from public.send_room_message(tests.room_id(), '  오늘 9시까지 달려요  ')),
  '(에이,"오늘 9시까지 달려요",eeeeeeee-0000-0000-0000-000000000001)',
  '멤버는 메시지를 보낸다 (앞뒤 공백은 지우고 닉네임을 함께 저장)'
);
select throws_ok($$ select public.send_room_message(tests.room_id(), '   ') $$,
  'P0001', 'INVALID_MESSAGE', '빈 메시지는 거부');
select throws_ok($$ select public.send_room_message(tests.room_id(), repeat('가', 301)) $$,
  'P0001', 'INVALID_MESSAGE', '300자를 넘으면 거부');
select lives_ok($$ select public.send_room_message(tests.room_id(), repeat('가', 300)) $$,
  '300자는 보낼 수 있다');

-- 조회 권한 ------------------------------------------------------------------------------
select tests.login('eeeeeeee-0000-0000-0000-000000000002');
select is((select count(*)::int from public.room_messages where room_id = tests.room_id()), 2,
  '같은 방 멤버는 메시지를 본다');
select tests.login('eeeeeeee-0000-0000-0000-000000000003');
select is((select count(*)::int from public.room_messages), 0, '방 밖의 사람은 메시지를 못 본다');
select throws_ok($$ select public.send_room_message(tests.room_id(), '끼어들기') $$,
  'P0001', 'NOT_MEMBER', '방 밖의 사람은 보낼 수 없다');
select throws_ok($$ select public.send_room_message(gen_random_uuid(), '없는 방') $$,
  'P0001', 'NOT_MEMBER', '없는 방에는 보낼 수 없다');
select tests.login_anon();
select throws_ok($$ select * from public.room_messages $$, '42501', null, '비로그인은 테이블 조회 거부');
select throws_ok($$ select public.send_room_message(tests.room_id(), '익명') $$,
  '42501', null, '비로그인은 보낼 수 없다');

-- 직접 쓰기는 막힌다 ----------------------------------------------------------------------
select tests.login('eeeeeeee-0000-0000-0000-000000000001');
select throws_ok(
  $$ insert into public.room_messages (room_id, user_id, nickname, body)
     values (tests.room_id(), 'eeeeeeee-0000-0000-0000-000000000002', '비비', '사칭') $$,
  '42501', null, '테이블에 직접 넣을 수 없다 (다른 사람 이름으로 쓰기 방지)'
);
select throws_ok($$ update public.room_messages set body = '고침' $$, '42501', null, '고칠 수 없다');
select throws_ok($$ delete from public.room_messages $$, '42501', null, '지울 수 없다');

-- 도배 제한: 10초 안에 5개까지 ----------------------------------------------------------------
select tests.login('eeeeeeee-0000-0000-0000-000000000002');
select lives_ok($$ select public.send_room_message(tests.room_id(), '하나') $$, 'B 1번째');
select lives_ok(
  $$ select public.send_room_message(tests.room_id(), m) from unnest(array['둘', '셋', '넷', '다섯']) m $$,
  'B 2~5번째'
);
select throws_ok($$ select public.send_room_message(tests.room_id(), '여섯') $$,
  'P0001', 'TOO_FAST', '10초 안에 6번째는 거부');
select tests.login('eeeeeeee-0000-0000-0000-000000000001');
select lives_ok($$ select public.send_room_message(tests.room_id(), 'A는 따로 센다') $$,
  '한도는 사람마다 따로 센다');

reset role;
update public.room_messages set created_at = now() - interval '11 seconds'
where user_id = 'eeeeeeee-0000-0000-0000-000000000002';
select tests.login('eeeeeeee-0000-0000-0000-000000000002');
select lives_ok($$ select public.send_room_message(tests.room_id(), '10초 뒤') $$,
  '10초가 지나면 다시 보낼 수 있다');

-- 방마다 최근 200개만 남긴다 ----------------------------------------------------------------
reset role;
insert into public.room_messages (room_id, user_id, nickname, body, created_at)
select tests.room_id(), 'eeeeeeee-0000-0000-0000-000000000001', '에이', '옛 메시지 ' || g,
  now() - interval '1 day'
from generate_series(1, 250) g;
select tests.login('eeeeeeee-0000-0000-0000-000000000001');
select public.send_room_message(tests.room_id(), '가장 최근');
select is((select count(*)::int from public.room_messages where room_id = tests.room_id()), 200,
  '보낼 때 오래된 메시지를 지워 200개만 남는다');
select is(
  (select body from public.room_messages where room_id = tests.room_id() order by id desc limit 1),
  '가장 최근', '가장 최근 메시지는 남아 있다'
);

select * from finish();
rollback;
