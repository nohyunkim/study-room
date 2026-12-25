-- #72: Auth 삭제의 기존 FK와 채팅 정리 트리거를 함께 검증한다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('ffffffff-0000-0000-0000-000000000001', 'owner@delete.dev', '{"nickname":"방장"}', 'authenticated', 'authenticated'),
  ('ffffffff-0000-0000-0000-000000000002', 'member@delete.dev', '{"nickname":"멤버"}', 'authenticated', 'authenticated');

select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('role', 'authenticated', true);
select set_config('test.room_id', (public.create_room('삭제 테스트')).id::text, true);
reset role;

insert into public.room_members (room_id, user_id, role) values
  (current_setting('test.room_id')::uuid, 'ffffffff-0000-0000-0000-000000000002', 'member');
insert into public.room_messages (room_id, user_id, nickname, body) values
  (current_setting('test.room_id')::uuid, 'ffffffff-0000-0000-0000-000000000001', '방장', '방장 글'),
  (current_setting('test.room_id')::uuid, 'ffffffff-0000-0000-0000-000000000002', '멤버', '멤버 글');
insert into public.study_logs (user_id, room_id, subject, content, duration_min) values
  ('ffffffff-0000-0000-0000-000000000002', current_setting('test.room_id')::uuid, '수학', '공부', 30);

select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-0000-0000-000000000002","role":"authenticated"}', true);
select set_config('role', 'authenticated', true);
select throws_ok(
  $$ delete from auth.users where id = 'ffffffff-0000-0000-0000-000000000001' $$,
  '42501', null, '일반 사용자는 Auth 사용자 행을 직접 삭제할 수 없다');
reset role;

delete from auth.users where id = 'ffffffff-0000-0000-0000-000000000001';
select is((select count(*)::int from public.profiles where id = 'ffffffff-0000-0000-0000-000000000001'), 0, '프로필 삭제');
select is((select count(*)::int from public.rooms where id = current_setting('test.room_id')::uuid), 1, '소유 방 유지');
select is((select owner_id from public.rooms where id = current_setting('test.room_id')::uuid), 'ffffffff-0000-0000-0000-000000000002'::uuid, '남은 멤버에게 방장 이전');
select is((select role from public.room_members where room_id = current_setting('test.room_id')::uuid and user_id = 'ffffffff-0000-0000-0000-000000000002'), 'owner', '멤버 권한도 방장으로 이전');
select is((select count(*)::int from public.room_messages where room_id = current_setting('test.room_id')::uuid and body = '방장 글'), 0, '탈퇴 방장 메시지 삭제');
select is((select count(*)::int from public.room_messages where room_id = current_setting('test.room_id')::uuid and body = '멤버 글'), 1, '다른 멤버 메시지 유지');
select is((select room_id from public.study_logs where user_id = 'ffffffff-0000-0000-0000-000000000002'), current_setting('test.room_id')::uuid, '다른 멤버 학습 기록과 방 연결 유지');
select is((select count(*)::int from public.profiles where id = 'ffffffff-0000-0000-0000-000000000002'), 1, '다른 멤버 프로필 유지');
select is((select count(*)::int from public.room_timers where room_id = current_setting('test.room_id')::uuid), 1, '공유 타이머 유지');

-- 만료 전 JWT의 auth.uid()가 남아 있어도 보호 RPC는 삭제된 계정을 거부한다.
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-0000-0000-000000000001","role":"authenticated"}', true);
select set_config('role', 'authenticated', true);
select throws_ok($$ select public.server_now() $$, 'P0001', 'NOT_AUTHENTICATED', '이전 토큰의 서버 시각 RPC 거부');
select throws_ok($$ select * from public.today_study_summary() $$, 'P0001', 'NOT_AUTHENTICATED', '이전 토큰의 학습 요약 RPC 거부');
select throws_ok($$ select * from public.get_my_ai_usage() $$, 'P0001', 'NOT_AUTHENTICATED', '이전 토큰의 AI 사용량 RPC 거부');
select throws_ok($$ select public.create_room('재가입 없는 방') $$, 'P0001', 'NOT_AUTHENTICATED', '이전 토큰의 방 생성 RPC 거부');
reset role;

-- 다른 사람이 소유한 방에서 탈퇴 멤버의 메시지는 익명으로 남기지 않고 삭제한다.
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-0000-0000-000000000002","role":"authenticated"}', true);
select set_config('role', 'authenticated', true);
select set_config('test.room_id2', (public.create_room('남는 방')).id::text, true);
reset role;
-- 삭제할 일반 멤버 계정을 따로 만든다.
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('ffffffff-0000-0000-0000-000000000003', 'guest@delete.dev', '{"nickname":"손님"}', 'authenticated', 'authenticated');
insert into public.room_members (room_id, user_id) values
  (current_setting('test.room_id2')::uuid, 'ffffffff-0000-0000-0000-000000000003');
insert into public.room_messages (room_id, user_id, nickname, body) values
  (current_setting('test.room_id2')::uuid, 'ffffffff-0000-0000-0000-000000000003', '손님', '지워질 글'),
  (current_setting('test.room_id2')::uuid, 'ffffffff-0000-0000-0000-000000000002', '멤버', '남을 글');
delete from auth.users where id = 'ffffffff-0000-0000-0000-000000000003';
select is((select count(*)::int from public.room_messages where room_id = current_setting('test.room_id2')::uuid and body = '지워질 글'), 0, '탈퇴 멤버의 채팅 삭제');
select is((select count(*)::int from public.room_messages where room_id = current_setting('test.room_id2')::uuid and body = '남을 글'), 1, '다른 멤버의 채팅 유지');
select is((select count(*)::int from public.rooms where id = current_setting('test.room_id2')::uuid), 1, '다른 사람 소유 방 유지');

-- 마지막 참여자인 방장이 탈퇴하면 공유 데이터는 보존하되 신규 입장은 막는다.
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('ffffffff-0000-0000-0000-000000000004', 'solo@delete.dev', '{"nickname":"혼자"}', 'authenticated', 'authenticated');
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-0000-0000-000000000004","role":"authenticated"}', true);
select set_config('role', 'authenticated', true);
select set_config('test.room_id3', (public.create_room('보존 방')).id::text, true);
reset role;
insert into public.room_members (room_id, user_id) values
  (current_setting('test.room_id3')::uuid, 'ffffffff-0000-0000-0000-000000000002');
insert into public.room_messages (room_id, user_id, nickname, body) values
  (current_setting('test.room_id3')::uuid, 'ffffffff-0000-0000-0000-000000000002', '멤버', '보존할 공유 글');
delete from public.room_members where room_id = current_setting('test.room_id3')::uuid
  and user_id = 'ffffffff-0000-0000-0000-000000000002';
select set_config('test.orphan_code', (select invite_code from public.rooms where id = current_setting('test.room_id3')::uuid), true);
delete from auth.users where id = 'ffffffff-0000-0000-0000-000000000004';
select is((select count(*)::int from public.rooms where id = current_setting('test.room_id3')::uuid), 1, '빈 방 자체 보존');
select is((select owner_id from public.rooms where id = current_setting('test.room_id3')::uuid), null::uuid, '빈 방의 방장 참조 비움');
select is((select is_active from public.rooms where id = current_setting('test.room_id3')::uuid), false, '빈 방 비활성화');
select is((select count(*)::int from public.room_messages where room_id = current_setting('test.room_id3')::uuid), 1, '다른 사람의 공유 글 보존');
select is((select count(*)::int from public.room_timers where room_id = current_setting('test.room_id3')::uuid), 1, '빈 방 타이머 보존');
select is((select count(*)::int from public.room_members where room_id = current_setting('test.room_id3')::uuid), 0, '빈 방에는 참여자 없음');
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-0000-0000-000000000002","role":"authenticated"}', true);
select set_config('role', 'authenticated', true);
select throws_ok($$ select public.join_room_by_code(current_setting('test.orphan_code')) $$,
  'P0001', 'ROOM_NOT_FOUND', '비활성 방은 초대 코드로 재입장 불가');

-- 채팅 삭제 단계가 실패하면 방장 이전을 포함한 Auth 삭제 전체가 롤백된다.
reset role;
create function private.block_account_delete_for_test()
returns trigger language plpgsql as $$
begin
  if old.user_id = 'ffffffff-0000-0000-0000-000000000002' then
    raise exception 'DELETE_BLOCKED';
  end if;
  return old;
end;
$$;
create trigger block_account_delete_for_test
  before delete on public.room_messages
  for each row execute function private.block_account_delete_for_test();
select throws_ok($$ delete from auth.users where id = 'ffffffff-0000-0000-0000-000000000002' $$,
  'P0001', 'DELETE_BLOCKED', '채팅 정리 실패 시 계정 삭제 중단');
select is((select count(*)::int from auth.users where id = 'ffffffff-0000-0000-0000-000000000002'), 1, '실패한 삭제는 Auth 계정 유지');
select is((select owner_id from public.rooms where id = current_setting('test.room_id')::uuid), 'ffffffff-0000-0000-0000-000000000002'::uuid, '실패한 삭제는 방장 변경 롤백');
select is((select count(*)::int from public.room_messages where room_id = current_setting('test.room_id')::uuid and user_id = 'ffffffff-0000-0000-0000-000000000002'), 1, '실패한 삭제는 채팅 유지');
select * from finish();
rollback;
