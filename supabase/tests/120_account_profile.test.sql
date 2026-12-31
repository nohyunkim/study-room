begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

create schema tests;
grant usage on schema tests to authenticated;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema tests to authenticated;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('eeeeeeee-5555-4000-8000-000000000001', 'account-a@test.local', '{"nickname":"Original A"}', 'authenticated', 'authenticated'),
  ('eeeeeeee-5555-4000-8000-000000000002', 'account-b@test.local', '{"nickname":"Original B"}', 'authenticated', 'authenticated');

select tests.login('eeeeeeee-5555-4000-8000-000000000001');
update public.profiles set nickname = 'Changed A' where id = 'eeeeeeee-5555-4000-8000-000000000001';
select is((select nickname from public.profiles where id = 'eeeeeeee-5555-4000-8000-000000000001'), 'Changed A', 'owner can change nickname');
select is((select daily_goal_min from public.profiles where id = 'eeeeeeee-5555-4000-8000-000000000001'), 240, 'nickname change preserves goal');
select is((select count(*)::int from public.profiles where id = 'eeeeeeee-5555-4000-8000-000000000001'), 1, 'nickname change preserves user id');
update public.profiles set nickname = 'Spoofed B' where id = 'eeeeeeee-5555-4000-8000-000000000002';
reset role;
select is((select nickname from public.profiles where id = 'eeeeeeee-5555-4000-8000-000000000002'), 'Original B', 'RLS rejects other user change');
select tests.login('eeeeeeee-5555-4000-8000-000000000001');
select throws_ok($$ update public.profiles set id = 'eeeeeeee-5555-4000-8000-000000000002' where id = 'eeeeeeee-5555-4000-8000-000000000001' $$, '42501', null, 'cannot forge profile user id');

select * from finish();
rollback;
