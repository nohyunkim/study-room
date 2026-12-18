-- #13 공유 타이머: room_timers 테이블, timer_* RPC, server_now()
--
-- 타이머는 방마다 한 행이다. 클라이언트는 매초 쓰지 않는다:
-- 상태가 바뀔 때(시작·일시정지·넘기기·초기화)만 RPC가 서버 시각 now()로 기록하고,
-- 화면은 started_at과 elapsed_before_sec으로 남은 시간을 직접 계산한다.
--   running: 남은 시간 = duration_sec - elapsed_before_sec - (서버 현재 시각 - started_at)
--   paused/idle: 남은 시간 = duration_sec - elapsed_before_sec
--
-- 오류 코드 (message, errcode P0001). #8의 코드에 더해:
--   INVALID_PHASE     phase가 focus/break가 아님
--   INVALID_DURATION  집중 5~180분, 휴식 1~60분 범위를 벗어남

create table public.room_timers (
  room_id uuid primary key references public.rooms (id) on delete cascade,
  status text not null default 'idle' check (status in ('idle', 'running', 'paused')),
  phase text not null default 'focus' check (phase in ('focus', 'break')),
  -- 이번 페이즈의 총 길이
  duration_sec int not null check (duration_sec > 0),
  -- 마지막으로 시작하거나 재개한 서버 시각. running일 때만 값이 있다.
  started_at timestamptz,
  -- 일시정지 전까지 이번 페이즈에서 흐른 시간 누계
  elapsed_before_sec int not null default 0 check (elapsed_before_sec >= 0),
  -- 방의 집중·휴식 길이 설정 (기본 50분 / 10분)
  focus_sec int not null default 3000 check (focus_sec between 300 and 10800),
  break_sec int not null default 600 check (break_sec between 60 and 3600),
  -- 몇 번째 집중인지 (휴식 → 집중으로 넘어갈 때 1 증가)
  round int not null default 1 check (round >= 1),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  check ((status = 'running') = (started_at is not null))
);

comment on table public.room_timers is
  '방 공유 타이머 (방당 1행). 변경은 방장만 timer_* RPC로 하고, 시각은 서버 now()로 기록한다.';

-- RLS: 멤버는 읽기만, 변경은 RPC로만 ----------------------------------------------------
alter table public.room_timers enable row level security;

create policy "room_timers: 멤버 조회"
  on public.room_timers for select
  to authenticated
  using (private.is_room_member(room_id));

revoke all on public.room_timers from anon, authenticated;
grant select on public.room_timers to authenticated;

-- 클라이언트가 postgres_changes로 변경을 받는다 (#15). 테이블 RLS가 그대로 적용된다.
alter publication supabase_realtime add table public.room_timers;

-- 기존 방에도 타이머 행을 만든다.
insert into public.room_timers (room_id, duration_sec)
select id, 3000 from public.rooms
on conflict (room_id) do nothing;

-- create_room: 방을 만들 때 타이머 행도 함께 만든다 (#8 함수 교체) -------------------------
create or replace function public.create_room(p_name text, p_max_members int default 8)
returns public.rooms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_room public.rooms;
begin
  if char_length(v_name) not between 1 and 40 then
    raise exception 'INVALID_NAME';
  end if;
  if p_max_members is null or p_max_members not between 2 and 8 then
    raise exception 'INVALID_CAPACITY';
  end if;
  perform private.check_room_limit(v_uid);

  loop
    begin
      insert into public.rooms (name, owner_id, invite_code, max_members)
      values (v_name, v_uid, private.gen_invite_code(), p_max_members)
      returning * into v_room;
      exit;
    exception when unique_violation then
      -- 초대 코드 충돌: 다시 뽑는다
    end;
  end loop;

  insert into public.room_members (room_id, user_id, role)
  values (v_room.id, v_uid, 'owner');

  insert into public.room_timers (room_id, duration_sec, updated_by)
  values (v_room.id, 3000, v_uid);

  return v_room;
end;
$$;

-- 방장 확인 후 타이머 행을 잠가서 가져온다 (동시에 두 번 눌러도 순서대로 처리)
create function private.lock_timer_as_owner(p_room_id uuid)
returns public.room_timers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_timer public.room_timers;
begin
  if not exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = v_uid and role = 'owner'
  ) then
    raise exception 'NOT_OWNER';
  end if;
  select * into v_timer from public.room_timers where room_id = p_room_id for update;
  return v_timer;
end;
$$;

revoke execute on function private.lock_timer_as_owner(uuid) from public, anon;
grant execute on function private.lock_timer_as_owner(uuid) to authenticated;

-- timer_start: 시작하거나 일시정지에서 이어서 시작한다 ----------------------------------------
create function public.timer_start(p_room_id uuid)
returns public.room_timers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timer public.room_timers := private.lock_timer_as_owner(p_room_id);
begin
  if v_timer.status = 'running' then
    return v_timer;
  end if;
  update public.room_timers
  set status = 'running',
      started_at = now(),
      updated_by = (select auth.uid()),
      updated_at = now()
  where room_id = p_room_id
  returning * into v_timer;
  return v_timer;
end;
$$;

-- timer_pause: 흐른 시간을 누계에 더하고 멈춘다 (페이즈 길이를 넘지 않게) -------------------------
create function public.timer_pause(p_room_id uuid)
returns public.room_timers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timer public.room_timers := private.lock_timer_as_owner(p_room_id);
begin
  if v_timer.status <> 'running' then
    return v_timer;
  end if;
  update public.room_timers
  set status = 'paused',
      elapsed_before_sec = least(
        duration_sec,
        elapsed_before_sec + floor(extract(epoch from now() - started_at))::int
      ),
      started_at = null,
      updated_by = (select auth.uid()),
      updated_at = now()
  where room_id = p_room_id
  returning * into v_timer;
  return v_timer;
end;
$$;

-- timer_reset: 첫 집중 시작 전 상태로 되돌린다 ---------------------------------------------
create function public.timer_reset(p_room_id uuid)
returns public.room_timers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timer public.room_timers := private.lock_timer_as_owner(p_room_id);
begin
  update public.room_timers
  set status = 'idle',
      phase = 'focus',
      duration_sec = focus_sec,
      started_at = null,
      elapsed_before_sec = 0,
      round = 1,
      updated_by = (select auth.uid()),
      updated_at = now()
  where room_id = p_room_id
  returning * into v_timer;
  return v_timer;
end;
$$;

-- timer_set_phase: 다음 페이즈로 넘기고 바로 시작한다. 휴식 → 집중이면 회차가 1 늘어난다 ---------
create function public.timer_set_phase(p_room_id uuid, p_phase text)
returns public.room_timers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timer public.room_timers := private.lock_timer_as_owner(p_room_id);
begin
  if p_phase is null or p_phase not in ('focus', 'break') then
    raise exception 'INVALID_PHASE';
  end if;
  update public.room_timers
  set phase = p_phase,
      duration_sec = case when p_phase = 'focus' then focus_sec else break_sec end,
      round = case when phase = 'break' and p_phase = 'focus' then round + 1 else round end,
      status = 'running',
      started_at = now(),
      elapsed_before_sec = 0,
      updated_by = (select auth.uid()),
      updated_at = now()
  where room_id = p_room_id
  returning * into v_timer;
  return v_timer;
end;
$$;

-- timer_configure: 집중·휴식 길이(분)를 바꾼다. 시작 전(idle)이면 지금 페이즈 길이에도 바로 반영 ---
create function public.timer_configure(p_room_id uuid, p_focus_min int, p_break_min int)
returns public.room_timers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timer public.room_timers := private.lock_timer_as_owner(p_room_id);
begin
  if p_focus_min is null or p_focus_min not between 5 and 180
    or p_break_min is null or p_break_min not between 1 and 60 then
    raise exception 'INVALID_DURATION';
  end if;
  update public.room_timers
  set focus_sec = p_focus_min * 60,
      break_sec = p_break_min * 60,
      duration_sec = case
        when status = 'idle' then case when phase = 'focus' then p_focus_min else p_break_min end * 60
        else duration_sec
      end,
      updated_by = (select auth.uid()),
      updated_at = now()
  where room_id = p_room_id
  returning * into v_timer;
  return v_timer;
end;
$$;

-- server_now: 클라이언트 시계 오차 보정용 ---------------------------------------------------
create function public.server_now()
returns timestamptz
language sql
stable
set search_path = ''
as $$ select now() $$;

revoke execute on function public.timer_start(uuid) from public, anon;
revoke execute on function public.timer_pause(uuid) from public, anon;
revoke execute on function public.timer_reset(uuid) from public, anon;
revoke execute on function public.timer_set_phase(uuid, text) from public, anon;
revoke execute on function public.timer_configure(uuid, int, int) from public, anon;
revoke execute on function public.server_now() from public, anon;
grant execute on function public.timer_start(uuid) to authenticated;
grant execute on function public.timer_pause(uuid) to authenticated;
grant execute on function public.timer_reset(uuid) to authenticated;
grant execute on function public.timer_set_phase(uuid, text) to authenticated;
grant execute on function public.timer_configure(uuid, int, int) to authenticated;
grant execute on function public.server_now() to authenticated;
