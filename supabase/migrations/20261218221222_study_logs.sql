-- #17 학습 기록 (study_logs)
--
-- 본인 기록만 보고 쓰고 고치고 지운다. 기록은 #18~#21에서 AI 퀴즈의 재료가 된다.
-- 어느 방에서 공부했는지(room_id)는 선택이고, 내가 멤버인 방만 붙일 수 있다.
-- 방이 지워지면 기록은 남기고 room_id만 비운다.

create table public.study_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  room_id uuid references public.rooms (id) on delete set null,
  subject text not null check (char_length(subject) between 1 and 40 and subject = btrim(subject)),
  -- AI에 그대로 보내므로 길이를 제한한다 (토큰 절약)
  content text not null check (char_length(btrim(content)) between 1 and 4000),
  duration_min int not null check (duration_min between 1 and 720),
  created_at timestamptz not null default now()
);

comment on table public.study_logs is '학습 기록. 본인만 읽고 쓴다. AI 퀴즈의 재료.';

-- 내 기록을 최신순으로 읽는다 (목록, 오늘 합계)
create index study_logs_user_created_idx on public.study_logs (user_id, created_at desc);
-- 방이 지워질 때 set null을 빠르게 (외래 키 인덱스)
create index study_logs_room_id_idx on public.study_logs (room_id);

alter table public.study_logs enable row level security;

create policy "study_logs: 본인 조회"
  on public.study_logs for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "study_logs: 본인 작성"
  on public.study_logs for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and (room_id is null or (select private.is_room_member(room_id)))
  );

create policy "study_logs: 본인 수정"
  on public.study_logs for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "study_logs: 본인 삭제"
  on public.study_logs for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.study_logs from anon, authenticated;
grant select, delete on public.study_logs to authenticated;
-- 작성자·방·작성 시각은 정해지면 바꾸지 않는다
grant insert (room_id, subject, content, duration_min) on public.study_logs to authenticated;
grant update (subject, content, duration_min) on public.study_logs to authenticated;
