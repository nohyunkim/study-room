begin;
create extension if not exists pgtap with schema extensions;
select plan(16);
create schema tests;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant usage on schema tests to authenticated;
grant execute on function tests.login(uuid) to authenticated;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
 ('eeeeeeee-2222-0000-0000-000000000001', 'analytics-a@test.dev', '{"nickname":"A"}', 'authenticated', 'authenticated'),
 ('eeeeeeee-2222-0000-0000-000000000002', 'analytics-b@test.dev', '{"nickname":"B"}', 'authenticated', 'authenticated');
select ok(has_function_privilege('authenticated', 'public.study_analytics(date,date)', 'EXECUTE'), 'authenticated can execute');
select ok(not has_function_privilege('anon', 'public.study_analytics(date,date)', 'EXECUTE'), 'anon cannot execute');

select tests.login('eeeeeeee-2222-0000-0000-000000000001');
select is((public.study_analytics((now() at time zone 'Asia/Seoul')::date, (now() at time zone 'Asia/Seoul')::date)->'days'->0->>'minutes')::integer, 0, 'empty day is zero');
insert into public.study_logs (subject, content, duration_min) values ('Math', 'first', 20), ('Math', 'second', 25);
select is((public.study_analytics((now() at time zone 'Asia/Seoul')::date, (now() at time zone 'Asia/Seoul')::date)->'days'->0->>'minutes')::integer, 45, 'multiple logs sum');
select is((public.study_analytics((now() at time zone 'Asia/Seoul')::date, (now() at time zone 'Asia/Seoul')::date)->'subjects'->0->>'minutes')::integer, 45, 'real subject sums');
update public.study_logs set duration_min = 30 where content = 'first';
select is((public.study_analytics((now() at time zone 'Asia/Seoul')::date, (now() at time zone 'Asia/Seoul')::date)->'days'->0->>'minutes')::integer, 55, 'edit updates sum');
delete from public.study_logs where content = 'second';
select is((public.study_analytics((now() at time zone 'Asia/Seoul')::date, (now() at time zone 'Asia/Seoul')::date)->'days'->0->>'minutes')::integer, 30, 'delete updates sum');
select throws_ok($$ select public.study_analytics('2020-01-01', '2026-01-01') $$, '22023', null, 'long range rejected');
select throws_ok($$ select public.study_analytics('2099-01-01', '2099-01-01') $$, '22023', null, 'future rejected');

reset role;
insert into public.study_logs (user_id, subject, content, duration_min, created_at) values
 ('eeeeeeee-2222-0000-0000-000000000001', 'Math', 'before midnight', 7,
  (((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul') - interval '1 millisecond'),
 ('eeeeeeee-2222-0000-0000-000000000001', 'Math', 'after midnight', 5,
  (((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul'));
select tests.login('eeeeeeee-2222-0000-0000-000000000001');
select is((public.study_analytics((now() at time zone 'Asia/Seoul')::date, (now() at time zone 'Asia/Seoul')::date)->'days'->0->>'minutes')::integer, 35, 'Korea midnight lower bound included');
select is((public.study_analytics((now() at time zone 'Asia/Seoul')::date - 1, (now() at time zone 'Asia/Seoul')::date)->'days'->0->>'minutes')::integer, 7, 'before midnight belongs to previous Korea day');
select is((public.study_analytics((now() at time zone 'Asia/Seoul')::date - 1, (now() at time zone 'Asia/Seoul')::date)->>'currentStreak')::integer, 2, 'streak spans two Korea days');
select is(jsonb_array_length(public.study_analytics((now() at time zone 'Asia/Seoul')::date - 1, (now() at time zone 'Asia/Seoul')::date)->'previousDays'), 2, 'previous trend has same number of days');

select tests.login('eeeeeeee-2222-0000-0000-000000000002');
select is((public.study_analytics((now() at time zone 'Asia/Seoul')::date, (now() at time zone 'Asia/Seoul')::date)->'days'->0->>'minutes')::integer, 0, 'other user isolated');
reset role;
delete from auth.users where id = 'eeeeeeee-2222-0000-0000-000000000001';
select tests.login('eeeeeeee-2222-0000-0000-000000000001');
select throws_ok($$ select public.study_analytics(current_date, current_date) $$, '28000', null, 'deleted account JWT rejected');
reset role;
set local role anon;
select throws_ok($$ select public.study_analytics(current_date, current_date) $$, '42501', null, 'anon cannot execute');
reset role;
select * from finish();
rollback;
