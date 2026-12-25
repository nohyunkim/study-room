-- #72: Auth 삭제의 기존 FK와 채팅 정리 트리거를 함께 검증한다.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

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
select is((select count(*)::int from public.rooms where id = current_setting('test.room_id')::uuid), 0, '소유 방 삭제');
select is((select count(*)::int from public.room_messages where room_id = current_setting('test.room_id')::uuid), 0, '소유 방의 메시지 삭제');
select is((select room_id from public.study_logs where user_id = 'ffffffff-0000-0000-0000-000000000002'), null::uuid, '다른 멤버 학습 기록의 방 연결만 비움');
select is((select count(*)::int from public.profiles where id = 'ffffffff-0000-0000-0000-000000000002'), 1, '다른 멤버 프로필 유지');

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
select * from finish();
rollback;
