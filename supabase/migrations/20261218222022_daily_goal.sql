-- #29 하루 목표 공부 시간
--
-- profiles에 하루 목표(분)를 둔다. 기본 4시간, 30분~12시간.
-- 달성률은 화면에서 오늘(한국 시간) 남긴 학습 기록 합계로 계산한다.
-- 사람별 타이머 참여 시간은 DB에 남기지 않으므로(상태는 Presence로만) 학습 기록이 기준이다.

alter table public.profiles
  add column daily_goal_min int not null default 240
    check (daily_goal_min between 30 and 720);

comment on column public.profiles.daily_goal_min is '하루 목표 공부 시간(분). 본인만 바꾼다.';

-- 본인 수정 정책(profiles: 본인 수정)은 그대로 쓰고, 고칠 수 있는 열만 늘린다.
grant update (daily_goal_min) on public.profiles to authenticated;
