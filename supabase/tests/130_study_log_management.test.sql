begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into auth.users(id, email, aud, role) values
 ('eeeeeeee-0000-0000-0000-000000000001', 'log1@test.dev', 'authenticated', 'authenticated'),
 ('eeeeeeee-0000-0000-0000-000000000002', 'log2@test.dev', 'authenticated', 'authenticated');
insert into public.study_plans(id,user_id,title,subject,planned_date,last_request_id) values
 ('eeeeeeee-1000-0000-0000-000000000001','eeeeeeee-0000-0000-0000-000000000001','복습 계획','수학','2027-01-02','eeeeeeee-2000-0000-0000-000000000001');
insert into public.study_logs(id,user_id,subject,content,duration_min,created_at,plan_id) values
 ('eeeeeeee-3000-0000-0000-000000000001','eeeeeeee-0000-0000-0000-000000000001','수학','한글 기초',30,'2027-01-01 14:59+00',null),
 ('eeeeeeee-3000-0000-0000-000000000002','eeeeeeee-0000-0000-0000-000000000001','수학','영문 English',30,'2027-01-01 15:00+00','eeeeeeee-1000-0000-0000-000000000001'),
 ('eeeeeeee-3000-0000-0000-000000000003','eeeeeeee-0000-0000-0000-000000000001','영어','English reading',60,'2027-01-01 15:10+00',null),
 ('eeeeeeee-3000-0000-0000-000000000004','eeeeeeee-0000-0000-0000-000000000001','수학','대수 %_ 기호',60,'2027-01-01 15:20+00',null),
 ('eeeeeeee-3000-0000-0000-000000000005','eeeeeeee-0000-0000-0000-000000000002','수학','다른 사람의 기록',720,'2027-01-01 15:20+00',null);
insert into public.quizzes(user_id,study_log_id,questions,model) values
 ('eeeeeeee-0000-0000-0000-000000000001','eeeeeeee-3000-0000-0000-000000000002','[{}]'::jsonb,'test'),
 ('eeeeeeee-0000-0000-0000-000000000001','eeeeeeee-3000-0000-0000-000000000002','[{}]'::jsonb,'test');

select set_config('request.jwt.claims','{"sub":"eeeeeeee-0000-0000-0000-000000000001","role":"authenticated"}',true);
select set_config('role','authenticated',true);
select is((public.study_log_search()->>'count')::int,4,'whole result count belongs to caller');
select is((public.study_log_search()->>'minutes')::int,180,'whole result minutes belong to caller');
select is((public.study_log_search(p_query => '한글')->>'count')::int,1,'Korean content search');
select is((public.study_log_search(p_query => ' English ')->>'count')::int,2,'trimmed English search');
select is((public.study_log_search(p_query => '%_')->>'count')::int,1,'wildcards are literal');
select is((public.study_log_search(p_start => '2027-01-02',p_end => '2027-01-02')->>'count')::int,3,'Korea midnight boundary');
select is((public.study_log_search(p_subject => '수학')->>'count')::int,3,'subject filter');
select is((public.study_log_search(p_quiz => 'yes')->>'count')::int,1,'two quizzes count once');
select is((public.study_log_search(p_quiz => 'no')->>'count')::int,3,'quiz absent filter');
select is((public.study_log_search(p_plan => 'yes')->>'count')::int,1,'linked plan filter');
select is((public.study_log_search(p_plan => 'no')->>'count')::int,3,'unlinked plan filter');
select is((public.study_log_search(p_subject => '수학',p_quiz => 'yes',p_plan => 'yes')->>'minutes')::int,30,'combined filter total');
select is((public.study_log_search(p_sort => 'longest',p_limit => 1)#>>'{rows,0,id}')::uuid,'eeeeeeee-3000-0000-0000-000000000004'::uuid,'stable duration sort first');
select is((public.study_log_search(p_sort => 'longest',p_limit => 1,p_cursor_minutes => 60,p_cursor_id => 'eeeeeeee-3000-0000-0000-000000000004')#>>'{rows,0,id}')::uuid,'eeeeeeee-3000-0000-0000-000000000003'::uuid,'duration cursor tie');
select is((public.study_log_search(p_sort => 'oldest',p_limit => 1)#>>'{rows,0,id}')::uuid,'eeeeeeee-3000-0000-0000-000000000001'::uuid,'oldest sort');
select is(public.study_log_subjects(),array['수학','영어']::text[],'subjects from all own records');
select throws_ok($$select public.study_log_search(p_sort => 'random')$$,'22023','INVALID_LOG_SEARCH','unsupported sort rejected');
reset role;

update public.study_logs set duration_min = 45 where id = 'eeeeeeee-3000-0000-0000-000000000002';
delete from public.study_logs where id = 'eeeeeeee-3000-0000-0000-000000000004';
select set_config('role','authenticated',true);
select is((public.study_log_search()->>'minutes')::int,135,'edit and deletion refresh total');
reset role;
delete from auth.users where id = 'eeeeeeee-0000-0000-0000-000000000001';
select set_config('role','authenticated',true);
select throws_ok($$select public.study_log_search()$$,'P0001','NOT_AUTHENTICATED','deleted account JWT denied');
select * from finish();
rollback;
