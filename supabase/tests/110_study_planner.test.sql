begin;
create extension if not exists pgtap with schema extensions;
select plan(33);
create schema tests;
create function tests.login(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant usage on schema tests to authenticated;
grant execute on function tests.login(uuid) to authenticated;

insert into auth.users(id,email,raw_user_meta_data,aud,role) values
 ('eeeeeeee-4444-4000-8000-000000000001','planner-a@test.dev','{"nickname":"Planner A"}','authenticated','authenticated'),
 ('eeeeeeee-4444-4000-8000-000000000002','planner-b@test.dev','{"nickname":"Planner B"}','authenticated','authenticated');
select ok(has_function_privilege('authenticated','public.save_study_plan(uuid,uuid,timestamptz,text,text,text,date,int,smallint,boolean)','EXECUTE'),'authenticated may save');
select ok(not has_function_privilege('anon','public.save_study_plan(uuid,uuid,timestamptz,text,text,text,date,int,smallint,boolean)','EXECUTE'),'anonymous may not save');
select tests.login('eeeeeeee-4444-4000-8000-000000000001');
select is((select id from public.save_study_plan('eeeeeeee-4444-4000-8000-000000000011','eeeeeeee-4444-4000-8000-000000000021',null,'Read chapter','Math',null,(now() at time zone 'Asia/Seoul')::date,30,2,false)),
  'eeeeeeee-4444-4000-8000-000000000011'::uuid,'create owns a plan');
select is((select user_id from public.study_plans where id='eeeeeeee-4444-4000-8000-000000000011'),
  'eeeeeeee-4444-4000-8000-000000000001'::uuid,'user id comes from JWT');
select is((select id from public.save_study_plan('eeeeeeee-4444-4000-8000-000000000011','eeeeeeee-4444-4000-8000-000000000021',null,'Read chapter','Math',null,(now() at time zone 'Asia/Seoul')::date,30,2,false)),
  'eeeeeeee-4444-4000-8000-000000000011'::uuid,'same create request is idempotent');
select is((select count(*)::int from public.study_plans),1,'retry creates no duplicate');
select throws_ok($$select public.save_study_plan('eeeeeeee-4444-4000-8000-000000000011','eeeeeeee-4444-4000-8000-000000000022',null,'Different','Math',null,(now() at time zone 'Asia/Seoul')::date,30,2,false)$$,'23505',null,'same id different create rejected');
select throws_ok($$insert into public.study_plans(id,title,subject,planned_date,last_request_id) values (gen_random_uuid(),'Forged','Math',current_date,gen_random_uuid())$$,'42501',null,'direct write denied');
select throws_ok($$select public.save_study_plan(gen_random_uuid(),gen_random_uuid(),null,' ','Math',null,current_date,30,2,false)$$,'22023',null,'invalid title rejected');
select throws_ok($$select public.save_study_plan(gen_random_uuid(),gen_random_uuid(),null,'Valid','Math',null,current_date,721,2,false)$$,'22023',null,'invalid minutes rejected');
insert into public.study_logs(subject,content,duration_min,plan_id) values
 ('Math','First',20,'eeeeeeee-4444-4000-8000-000000000011'),
 ('Math','Second',25,'eeeeeeee-4444-4000-8000-000000000011'),
 ('Math','Unlinked',10,null);
select is((select minutes from public.study_plan_item_minutes(array['eeeeeeee-4444-4000-8000-000000000011'::uuid])),45::bigint,'linked actual sums two records once');
select is((public.study_planner_days((now() at time zone 'Asia/Seoul')::date,(now() at time zone 'Asia/Seoul')::date)->0->>'actual')::int,55,'day actual includes unlinked records');
select is((public.study_planner_days((now() at time zone 'Asia/Seoul')::date,(now() at time zone 'Asia/Seoul')::date)->0->>'estimated')::int,30,'estimated remains separate');
select set_config('tests.plan_version',(select updated_at::text from public.study_plans where id='eeeeeeee-4444-4000-8000-000000000011'),true);
select ok((select is_completed from public.save_study_plan('eeeeeeee-4444-4000-8000-000000000011','eeeeeeee-4444-4000-8000-000000000023',current_setting('tests.plan_version')::timestamptz,'Read chapter','Math',null,(now() at time zone 'Asia/Seoul')::date,30,2,true)),'completion saved');
select ok((select completed_at is not null from public.study_plans where id='eeeeeeee-4444-4000-8000-000000000011'),'completion timestamp set on server');
select is((public.study_planner_days((now() at time zone 'Asia/Seoul')::date,(now() at time zone 'Asia/Seoul')::date)->0->>'completedEstimated')::int,30,'completed estimate distinct from actual');
select is((public.study_planner_days((now() at time zone 'Asia/Seoul')::date,(now() at time zone 'Asia/Seoul')::date)->0->>'actual')::int,55,'completion never adds actual minutes');
select throws_ok($$select public.save_study_plan('eeeeeeee-4444-4000-8000-000000000011',gen_random_uuid(),current_setting('tests.plan_version')::timestamptz,'Stale','Math',null,(now() at time zone 'Asia/Seoul')::date,30,2,false)$$,'PT409',null,'stale tab cannot overwrite');
update public.study_logs set duration_min=30 where content='First';
select is((select minutes from public.study_plan_item_minutes(array['eeeeeeee-4444-4000-8000-000000000011'::uuid])),55::bigint,'log edit recalculates linked minutes');
delete from public.study_logs where content='Second';
select is((select minutes from public.study_plan_item_minutes(array['eeeeeeee-4444-4000-8000-000000000011'::uuid])),30::bigint,'log delete recalculates linked minutes');
reset role;
select tests.login('eeeeeeee-4444-4000-8000-000000000002');
select is((select count(*)::int from public.study_plans),0,'other user cannot read plans');
select is((select count(*)::int from public.study_plan_item_minutes(array['eeeeeeee-4444-4000-8000-000000000011'::uuid])),0,'other user gets no linked minutes');
select throws_ok($$insert into public.study_logs(subject,content,duration_min,plan_id) values ('Math','Other link',10,'eeeeeeee-4444-4000-8000-000000000011')$$,'23503',null,'other user cannot link plan');
select throws_ok($$select public.save_study_plan('eeeeeeee-4444-4000-8000-000000000011',gen_random_uuid(),null,'Forge','Math',null,current_date,30,2,false)$$,'PT404',null,'other user cannot update plan');
reset role;
select tests.login('eeeeeeee-4444-4000-8000-000000000001');
select ok(public.delete_study_plan('eeeeeeee-4444-4000-8000-000000000011',(select updated_at from public.study_plans where id='eeeeeeee-4444-4000-8000-000000000011')),'plan deletion succeeds');
select is((select count(*)::int from public.study_logs where content='First'),1,'deleting plan preserves log');
select is((select count(*)::int from public.study_logs where content='First' and plan_id is null),1,'deleting plan clears link');
select ok(public.delete_study_plan('eeeeeeee-4444-4000-8000-000000000011',now()),'delete retry is idempotent');
select is((select count(*)::int from public.study_logs where content='Unlinked'),1,'unlinked legacy log remains compatible');
select is((select id from public.save_study_plan('eeeeeeee-4444-4000-8000-000000000012','eeeeeeee-4444-4000-8000-000000000024',null,'Keep until account delete','Math',null,current_date,null,1,false)),
  'eeeeeeee-4444-4000-8000-000000000012'::uuid,'second plan remains for account deletion test');
select is((select count(*)::int from public.ai_usage where user_id='eeeeeeee-4444-4000-8000-000000000001'),0,'planner uses no AI quota');
reset role;
delete from auth.users where id='eeeeeeee-4444-4000-8000-000000000001';
select is((select count(*)::int from public.study_plans where id='eeeeeeee-4444-4000-8000-000000000012'),0,'account deletion cascades plans');
select tests.login('eeeeeeee-4444-4000-8000-000000000001');
select throws_ok($$select public.study_planner_days(current_date,current_date)$$,'P0001',null,'deleted account token rejected');
select * from finish();
rollback;
