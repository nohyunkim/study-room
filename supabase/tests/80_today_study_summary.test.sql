-- Server-side Korea-day total. Every test row is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

create schema tests;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant usage on schema tests to authenticated;
grant execute on function tests.login(uuid) to authenticated;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('eeeeeeee-1111-0000-0000-000000000001', 'summary-a@test.dev', '{"nickname":"요약A"}', 'authenticated', 'authenticated'),
  ('eeeeeeee-1111-0000-0000-000000000002', 'summary-b@test.dev', '{"nickname":"요약B"}', 'authenticated', 'authenticated');

select ok(has_function_privilege('authenticated', 'public.today_study_summary()', 'EXECUTE'), 'authenticated can execute');
select ok(not has_function_privilege('anon', 'public.today_study_summary()', 'EXECUTE'), 'anon cannot execute');

select tests.login('eeeeeeee-1111-0000-0000-000000000001');
select is((select minutes from public.today_study_summary()), 0::bigint, 'no records returns zero minutes');
select is((select count from public.today_study_summary()), 0::bigint, 'no records returns zero count');
insert into public.study_logs (subject, content, duration_min)
  select '대량', '상한 초과 집계', 1 from generate_series(1, 1001);
select is((select minutes from public.today_study_summary()), 1001::bigint, 'all 1001 rows are summed');
select is((select count from public.today_study_summary()), 1001::bigint, 'all 1001 rows are counted');
select is((select minutes from public.today_study_summary()),
  (select coalesce(sum(duration_min), 0)::bigint from public.study_logs
    where user_id = auth.uid() and created_at >= now() - interval '1 minute'),
  'recently created records are included in the Korea-day summary');
select is(('2026-12-24'::date::timestamp at time zone 'Asia/Seoul'),
  '2026-12-23 15:00:00+00'::timestamptz,
  'Korea midnight converts to the prior UTC day');

reset role;
-- The client cannot set created_at. Create boundary fixtures with migration-level privileges.
insert into public.study_logs (user_id, subject, content, duration_min, created_at) values
  ('eeeeeeee-1111-0000-0000-000000000001', '어제', '경계 직전', 9,
    (((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul') - interval '1 millisecond'),
  ('eeeeeeee-1111-0000-0000-000000000001', '오늘', '경계 직후', 2,
    (((now() at time zone 'Asia/Seoul')::date)::timestamp at time zone 'Asia/Seoul')),
  ('eeeeeeee-1111-0000-0000-000000000001', '내일', '다음 날 경계', 8,
    ((((now() at time zone 'Asia/Seoul')::date + 1))::timestamp at time zone 'Asia/Seoul')),
  ('eeeeeeee-1111-0000-0000-000000000002', '타인', '다른 사용자', 7, now());

select tests.login('eeeeeeee-1111-0000-0000-000000000001');
select is((select minutes from public.today_study_summary()), 1003::bigint, 'Korea-day lower bound included and upper bound excluded');
select is((select count from public.today_study_summary()), 1002::bigint, 'only current Korea-day own rows counted');
update public.study_logs set duration_min = 3 where subject = '오늘';
select is((select minutes from public.today_study_summary()), 1004::bigint, 'editing a record updates sum');
delete from public.study_logs where subject = '오늘';
select is((select minutes from public.today_study_summary()), 1001::bigint, 'deleting a record updates sum');

select tests.login('eeeeeeee-1111-0000-0000-000000000002');
select is((select minutes from public.today_study_summary()), 7::bigint, 'other user sees only their own total');
select is((select count from public.today_study_summary()), 1::bigint, 'other user sees only their own count');
reset role;
set local role anon;
select throws_ok($$ select * from public.today_study_summary() $$, '42501', null, 'anonymous execution denied');
reset role;

select * from finish();
rollback;
