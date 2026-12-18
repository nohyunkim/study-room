-- 하루 목표 테스트: 기본값, 범위, 본인만 수정 (#29)
-- 실행: npm run db:test. 모든 변경은 마지막 rollback으로 되돌린다.

begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create schema tests;
grant usage on schema tests to authenticated;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('ffffffff-0000-0000-0000-000000000001', 'a@test.dev', '{"nickname":"에이"}', 'authenticated', 'authenticated'),
  ('ffffffff-0000-0000-0000-000000000002', 'b@test.dev', '{"nickname":"비비"}', 'authenticated', 'authenticated');

select tests.login('ffffffff-0000-0000-0000-000000000001');
select is(
  (select daily_goal_min from public.profiles where id = 'ffffffff-0000-0000-0000-000000000001'),
  240, '가입하면 하루 목표는 4시간'
);

update public.profiles set daily_goal_min = 180 where id = 'ffffffff-0000-0000-0000-000000000001';
select is(
  (select daily_goal_min from public.profiles where id = 'ffffffff-0000-0000-0000-000000000001'),
  180, '본인은 목표를 바꾼다'
);
select throws_ok(
  $$ update public.profiles set daily_goal_min = 29 where id = 'ffffffff-0000-0000-0000-000000000001' $$,
  '23514', null, '30분보다 짧은 목표 거부'
);
select throws_ok(
  $$ update public.profiles set daily_goal_min = 721 where id = 'ffffffff-0000-0000-0000-000000000001' $$,
  '23514', null, '12시간보다 긴 목표 거부'
);
select throws_ok(
  $$ update public.profiles set id = gen_random_uuid() where id = 'ffffffff-0000-0000-0000-000000000001' $$,
  '42501', null, '다른 열은 여전히 고칠 수 없다'
);

-- 남의 목표는 바꿀 수 없다 (RLS로 0행)
update public.profiles set daily_goal_min = 600 where id = 'ffffffff-0000-0000-0000-000000000002';
reset role;
select is(
  (select daily_goal_min from public.profiles where id = 'ffffffff-0000-0000-0000-000000000002'),
  240, '남의 목표는 바꿀 수 없다'
);

-- 닉네임 수정 권한은 그대로
select tests.login('ffffffff-0000-0000-0000-000000000001');
select lives_ok(
  $$ update public.profiles set nickname = '에이에이' where id = 'ffffffff-0000-0000-0000-000000000001' $$,
  '닉네임은 계속 고칠 수 있다'
);

select * from finish();
rollback;
