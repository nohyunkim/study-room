begin;
create extension if not exists pgtap with schema extensions;
select plan(37);
create schema tests;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant usage on schema tests to authenticated;
grant execute on function tests.login(uuid) to authenticated;

insert into auth.users(id,email,raw_user_meta_data,aud,role) values
 ('eeeeeeee-3333-4000-8000-000000000001','review-a@test.dev','{"nickname":"Review A"}','authenticated','authenticated'),
 ('eeeeeeee-3333-4000-8000-000000000002','review-b@test.dev','{"nickname":"Review B"}','authenticated','authenticated');
insert into public.study_logs(id,user_id,subject,content,duration_min) values
 ('eeeeeeee-3333-4000-8000-000000000011','eeeeeeee-3333-4000-8000-000000000001','Math','Source A',30),
 ('eeeeeeee-3333-4000-8000-000000000012','eeeeeeee-3333-4000-8000-000000000002','History','Source B',30);
insert into public.quizzes(id,user_id,study_log_id,questions,model) values
 ('eeeeeeee-3333-4000-8000-000000000021','eeeeeeee-3333-4000-8000-000000000001','eeeeeeee-3333-4000-8000-000000000011',
  '[{"question":"Q1","choices":["A","B","C","D"],"answer_index":1,"explanation":"E1"},{"question":"Q2","choices":["A","B","C","D"],"answer_index":2,"explanation":"E2"}]','test'),
 ('eeeeeeee-3333-4000-8000-000000000022','eeeeeeee-3333-4000-8000-000000000002','eeeeeeee-3333-4000-8000-000000000012',
  '[{"question":"Other","choices":["A","B","C","D"],"answer_index":0,"explanation":"E"}]','test');
select ok(has_function_privilege('authenticated','public.submit_quiz_attempt(uuid,uuid,text,jsonb,int)','EXECUTE'),'authenticated submit grant');
select ok(not has_function_privilege('anon','public.submit_quiz_attempt(uuid,uuid,text,jsonb,int)','EXECUTE'),'anon submit denied');
select tests.login('eeeeeeee-3333-4000-8000-000000000001');
select is((public.submit_quiz_attempt('eeeeeeee-3333-4000-8000-000000000031','eeeeeeee-3333-4000-8000-000000000021','full',
 '[{"question_index":0,"choice_index":0},{"question_index":1,"choice_index":2}]',12)->>'score')::int,1,'server scores source answers');
select is((select accuracy from public.quiz_attempts where id='eeeeeeee-3333-4000-8000-000000000031'),50.00::numeric,'accuracy stored by server');
select is((select wrong_count from public.quiz_attempts where id='eeeeeeee-3333-4000-8000-000000000031'),1,'wrong count generated');
select is((select duration_seconds from public.quiz_attempts where id='eeeeeeee-3333-4000-8000-000000000031'),12,'duration stored');
select is((select wrong_count from public.quiz_review_items where quiz_id='eeeeeeee-3333-4000-8000-000000000021' and question_index=0),1,'wrong item created');
select is((select due_date from public.quiz_review_items where quiz_id='eeeeeeee-3333-4000-8000-000000000021' and question_index=0),((now() at time zone 'Asia/Seoul')::date + 1),'first review after one Korea day');
select is((select count(*)::int from public.quiz_review_items),1,'correct answer is not a wrong note');
select is((public.submit_quiz_attempt('eeeeeeee-3333-4000-8000-000000000031','eeeeeeee-3333-4000-8000-000000000021','full',
 '[{"question_index":1,"choice_index":2},{"question_index":0,"choice_index":0}]',99)->>'attemptId')::uuid,'eeeeeeee-3333-4000-8000-000000000031'::uuid,'same request replays despite order and duration');
select is((select count(*)::int from public.quiz_attempts),1,'retry creates no second attempt');
select throws_ok($$select public.submit_quiz_attempt('eeeeeeee-3333-4000-8000-000000000031','eeeeeeee-3333-4000-8000-000000000021','full','[{"question_index":0,"choice_index":1},{"question_index":1,"choice_index":2}]',12)$$,'23505',null,'same ID with different answers rejected');
select throws_ok($$select public.submit_quiz_attempt('eeeeeeee-3333-4000-8000-000000000032','eeeeeeee-3333-4000-8000-000000000021','full','[{"question_index":0,"choice_index":0,"is_correct":true},{"question_index":1,"choice_index":2}]',12)$$,'22023',null,'forged result field rejected');
select throws_ok($$select public.submit_quiz_attempt('eeeeeeee-3333-4000-8000-000000000032','eeeeeeee-3333-4000-8000-000000000021','full','[{"question_index":0,"choice_index":1}]',12)$$,'22023',null,'partial full attempt rejected');
select throws_ok($$select public.submit_quiz_attempt('eeeeeeee-3333-4000-8000-000000000032','eeeeeeee-3333-4000-8000-000000000022','full','[{"question_index":0,"choice_index":0}]',12)$$,'P0002',null,'other user quiz rejected');
select throws_ok($$insert into public.quiz_attempts(id) values ('eeeeeeee-3333-4000-8000-000000000099')$$,'42501',null,'client cannot forge stored scores');
select is((public.submit_quiz_attempt('eeeeeeee-3333-4000-8000-000000000032','eeeeeeee-3333-4000-8000-000000000021','review','[{"question_index":0,"choice_index":0}]',3)->>'score')::int,0,'review wrong scored');
select is((select wrong_count from public.quiz_review_items where quiz_id='eeeeeeee-3333-4000-8000-000000000021' and question_index=0),2,'repeated wrong increases one note');
select is((select count(*)::int from public.quiz_review_items),1,'wrong note remains unique');
select is((public.submit_quiz_attempt('eeeeeeee-3333-4000-8000-000000000033','eeeeeeee-3333-4000-8000-000000000021','review','[{"question_index":0,"choice_index":1}]',3)->>'score')::int,1,'review correct scored');
select is((select stage from public.quiz_review_items where quiz_id='eeeeeeee-3333-4000-8000-000000000021' and question_index=0),1,'first correct advances stage');
select is((select due_date from public.quiz_review_items where quiz_id='eeeeeeee-3333-4000-8000-000000000021' and question_index=0),((now() at time zone 'Asia/Seoul')::date + 3),'next review after three days');
select public.submit_quiz_attempt('eeeeeeee-3333-4000-8000-000000000034','eeeeeeee-3333-4000-8000-000000000021','review','[{"question_index":0,"choice_index":1}]',3);
select is((select due_date from public.quiz_review_items where quiz_id='eeeeeeee-3333-4000-8000-000000000021' and question_index=0),((now() at time zone 'Asia/Seoul')::date + 7),'second correct schedules seven days');
select public.submit_quiz_attempt('eeeeeeee-3333-4000-8000-000000000035','eeeeeeee-3333-4000-8000-000000000021','review','[{"question_index":0,"choice_index":1}]',3);
select ok((select completed_at is not null from public.quiz_review_items where quiz_id='eeeeeeee-3333-4000-8000-000000000021' and question_index=0),'third correct completes review');
select public.submit_quiz_attempt('eeeeeeee-3333-4000-8000-000000000036','eeeeeeee-3333-4000-8000-000000000021','review','[{"question_index":0,"choice_index":0}]',3);
select is((select stage from public.quiz_review_items where quiz_id='eeeeeeee-3333-4000-8000-000000000021' and question_index=0),0,'another wrong resets stage');
select ok(public.complete_quiz_review('eeeeeeee-3333-4000-8000-000000000021',0),'manual completion succeeds');
select ok((select completed_at is not null from public.quiz_review_items where quiz_id='eeeeeeee-3333-4000-8000-000000000021' and question_index=0),'manual completion persists');
select is((public.quiz_review_summary()->>'attempts')::int,6,'summary counts distinct saved attempts');
select is((public.quiz_review_summary()->>'firstQuestions')::int,2,'first and repeat separated');
select is((public.quiz_review_summary()->>'repeatQuestions')::int,5,'repeat questions counted separately');
select is((select count(*)::int from public.ai_usage where user_id='eeeeeeee-3333-4000-8000-000000000001'),0,'replay and review never consume AI quota');
select tests.login('eeeeeeee-3333-4000-8000-000000000002');
select is((select count(*)::int from public.quiz_attempts),0,'attempt RLS isolates another user');
select is((select count(*)::int from public.quiz_review_items),0,'review RLS isolates another user');
select ok(not public.complete_quiz_review('eeeeeeee-3333-4000-8000-000000000021',0),'other user cannot complete review');
reset role;
delete from public.quizzes where id='eeeeeeee-3333-4000-8000-000000000021';
select tests.login('eeeeeeee-3333-4000-8000-000000000001');
select is((select count(*)::int from public.quiz_attempts),0,'quiz deletion cascades attempts');
select is((select count(*)::int from public.quiz_review_items),0,'quiz deletion cascades review notes');
reset role;
delete from auth.users where id='eeeeeeee-3333-4000-8000-000000000001';
select tests.login('eeeeeeee-3333-4000-8000-000000000001');
select throws_ok($$select public.quiz_review_summary()$$,'P0001',null,'deleted account JWT rejected');
select * from finish();
rollback;
