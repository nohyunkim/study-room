-- 공유 타이머 테스트: room_timers 조회 권한, timer_* RPC, server_now() (#13)
-- 실행: npm run db:test. 모든 변경은 마지막 rollback으로 되돌린다.
-- 트랜잭션 안에서는 now()가 고정이라, 시간이 흐른 상황은 postgres 권한으로
-- started_at을 과거로 옮겨서 흉내 낸다.
--
-- 등장인물: A 방장, B 멤버, X 방 밖의 사람

begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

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
  ('dddddddd-0000-0000-0000-000000000001', 'a@test.dev', '{"nickname":"에이"}', 'authenticated', 'authenticated'),
  ('dddddddd-0000-0000-0000-000000000002', 'b@test.dev', '{"nickname":"비비"}', 'authenticated', 'authenticated'),
  ('dddddddd-0000-0000-0000-000000000003', 'x@test.dev', '{"nickname":"엑스"}', 'authenticated', 'authenticated');

-- 방을 만들면 타이머 행이 생긴다 ---------------------------------------------------------
select tests.login('dddddddd-0000-0000-0000-000000000001');
select set_config('test.room_id', (public.create_room('타이머방')).id::text, true);
select set_config('test.code', (select invite_code from public.rooms where id = tests.room_id()), true);

select is(
  (select row(status, phase, duration_sec, elapsed_before_sec, round)::text
   from public.room_timers where room_id = tests.room_id()),
  '(idle,focus,3000,0,1)', '방을 만들면 50분 집중 대기 상태의 타이머가 생긴다'
);

select tests.login('dddddddd-0000-0000-0000-000000000002');
select public.join_room_by_code(current_setting('test.code'));

-- 조회 권한 -----------------------------------------------------------------------------
select is((select count(*)::int from public.room_timers where room_id = tests.room_id()), 1, '멤버는 타이머를 본다');
select tests.login('dddddddd-0000-0000-0000-000000000003');
select is((select count(*)::int from public.room_timers), 0, '방 밖의 사람은 타이머를 못 본다');
select tests.login_anon();
select throws_ok($$ select * from public.room_timers $$, '42501', null, '비로그인은 테이블 조회 거부');
select throws_ok($$ select public.server_now() $$, '42501', null, '비로그인: server_now 거부');
select throws_ok($$ select public.timer_start(tests.room_id()) $$, '42501', null, '비로그인: timer_start 거부');

-- 직접 쓰기는 막힌다 ---------------------------------------------------------------------
select tests.login('dddddddd-0000-0000-0000-000000000001');
select throws_ok(
  $$ update public.room_timers set status = 'running', started_at = now() where room_id = tests.room_id() $$,
  '42501', null, '방장도 테이블을 직접 고칠 수 없다 (RPC로만)'
);
select throws_ok(
  $$ insert into public.room_timers (room_id, duration_sec) values (gen_random_uuid(), 60) $$,
  '42501', null, '타이머 행을 직접 만들 수 없다'
);
select throws_ok(
  $$ delete from public.room_timers where room_id = tests.room_id() $$,
  '42501', null, '타이머 행을 직접 지울 수 없다'
);

-- 방장만 조작한다 -----------------------------------------------------------------------
select tests.login('dddddddd-0000-0000-0000-000000000002');
select throws_ok($$ select public.timer_start(tests.room_id()) $$, 'P0001', 'NOT_OWNER', '멤버: 시작 거부');
select throws_ok($$ select public.timer_pause(tests.room_id()) $$, 'P0001', 'NOT_OWNER', '멤버: 일시정지 거부');
select throws_ok($$ select public.timer_reset(tests.room_id()) $$, 'P0001', 'NOT_OWNER', '멤버: 초기화 거부');
select throws_ok($$ select public.timer_set_phase(tests.room_id(), 'break') $$, 'P0001', 'NOT_OWNER', '멤버: 넘기기 거부');
select throws_ok($$ select public.timer_configure(tests.room_id(), 25, 5) $$, 'P0001', 'NOT_OWNER', '멤버: 설정 거부');
select tests.login('dddddddd-0000-0000-0000-000000000003');
select throws_ok($$ select public.timer_start(tests.room_id()) $$, 'P0001', 'NOT_OWNER', '방 밖의 사람: 시작 거부');
select ok(public.server_now() is not null, '로그인한 사용자는 server_now를 부른다');

-- 시작 → 일시정지 → 재개 ------------------------------------------------------------------
select tests.login('dddddddd-0000-0000-0000-000000000001');
select is(
  (select row(t.status, t.started_at = now())::text from public.timer_start(tests.room_id()) t),
  '(running,t)', '시작하면 running이 되고 서버 시각이 기록된다'
);

reset role;
update public.room_timers set started_at = now() - interval '90.7 seconds' where room_id = tests.room_id();
select tests.login('dddddddd-0000-0000-0000-000000000001');
select is(
  (select row(t.status, t.elapsed_before_sec, t.started_at is null)::text from public.timer_pause(tests.room_id()) t),
  '(paused,90,t)', '일시정지하면 흐른 초(내림)를 누계에 더하고 멈춘다'
);
select is((public.timer_pause(tests.room_id())).elapsed_before_sec, 90, '멈춘 상태에서 다시 일시정지해도 그대로');

select public.timer_start(tests.room_id());
reset role;
update public.room_timers set started_at = now() - interval '1 hour' where room_id = tests.room_id();
select tests.login('dddddddd-0000-0000-0000-000000000001');
select is(
  (public.timer_pause(tests.room_id())).elapsed_before_sec, 3000,
  '흐른 시간은 페이즈 길이를 넘지 않는다'
);

-- 페이즈 넘기기 -------------------------------------------------------------------------
select is(
  (select row(t.phase, t.status, t.duration_sec, t.elapsed_before_sec, t.round)::text
   from public.timer_set_phase(tests.room_id(), 'break') t),
  '(break,running,600,0,1)', '휴식으로 넘기면 10분 휴식이 바로 시작된다'
);
select is(
  (select row(t.phase, t.duration_sec, t.round)::text from public.timer_set_phase(tests.room_id(), 'focus') t),
  '(focus,3000,2)', '휴식 → 집중이면 회차가 1 늘어난다'
);
select is((public.timer_set_phase(tests.room_id(), 'focus')).round, 2, '집중 → 집중은 회차를 늘리지 않는다');
select throws_ok(
  $$ select public.timer_set_phase(tests.room_id(), 'nap') $$, 'P0001', 'INVALID_PHASE', '알 수 없는 페이즈 거부'
);

-- 길이 설정 -----------------------------------------------------------------------------
select is(
  (select row(t.focus_sec, t.break_sec, t.duration_sec)::text from public.timer_configure(tests.room_id(), 25, 5) t),
  '(1500,300,3000)', '진행 중에는 설정만 바뀌고 지금 페이즈 길이는 그대로'
);
select throws_ok($$ select public.timer_configure(tests.room_id(), 4, 5) $$, 'P0001', 'INVALID_DURATION', '집중 4분 거부');
select throws_ok($$ select public.timer_configure(tests.room_id(), 181, 5) $$, 'P0001', 'INVALID_DURATION', '집중 181분 거부');
select throws_ok($$ select public.timer_configure(tests.room_id(), 25, 0) $$, 'P0001', 'INVALID_DURATION', '휴식 0분 거부');

-- 초기화 --------------------------------------------------------------------------------
select is(
  (select row(t.status, t.phase, t.duration_sec, t.elapsed_before_sec, t.round, t.started_at is null)::text
   from public.timer_reset(tests.room_id()) t),
  '(idle,focus,1500,0,1,t)', '초기화하면 새 집중 길이로 대기 상태가 된다'
);
select is(
  (select row(t.focus_sec, t.duration_sec)::text from public.timer_configure(tests.room_id(), 45, 10) t),
  '(2700,2700)', '대기 중에 설정을 바꾸면 지금 길이에도 바로 반영된다'
);

-- 방을 지우면 타이머도 지워진다 ------------------------------------------------------------
delete from public.rooms where id = tests.room_id();
reset role;
select is((select count(*)::int from public.room_timers where room_id = tests.room_id()), 0, '방을 지우면 타이머도 지워진다');

select * from finish();
rollback;
