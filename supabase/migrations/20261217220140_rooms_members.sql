-- #7 rooms, room_members, 권한 헬퍼 함수, RLS
-- 방 생성·입장·초대 코드 재발급은 #8의 RPC로만 한다. 그래서 두 테이블 모두 INSERT 권한을 주지 않는다.

-- 헬퍼 함수 스키마 ------------------------------------------------------------
-- security definer 함수는 API(PostgREST)에 노출되지 않는 private 스키마에 둔다.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- rooms -------------------------------------------------------------------------
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  -- 영문 대문자·숫자 8자리. 헷갈리는 0/O, 1/I는 쓰지 않는다.
  invite_code text not null unique check (invite_code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  max_members int not null default 8 check (max_members between 2 and 8),
  created_at timestamptz not null default now()
);

comment on table public.rooms is '스터디 방. 멤버만 조회할 수 있고, 생성·입장은 RPC로만 한다.';

create index rooms_owner_id_idx on public.rooms (owner_id);

-- room_members ------------------------------------------------------------------
create table public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

comment on table public.room_members is '방 참여자와 역할. 방마다 owner는 한 명이다.';

-- "내 방 목록"은 user_id로 찾는다. (room_id 쪽은 기본 키 인덱스가 담당)
create index room_members_user_id_idx on public.room_members (user_id);
-- 방마다 방장은 한 명만 있을 수 있다.
create unique index room_members_one_owner_idx on public.room_members (room_id) where role = 'owner';

-- 헬퍼 함수 ---------------------------------------------------------------------
-- room_members 정책 안에서 room_members를 다시 조회하면 무한 재귀가 생기므로
-- RLS를 거치지 않는 security definer 함수로 확인한다.
create function private.is_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.room_members m
    where m.room_id = p_room_id and m.user_id = (select auth.uid())
  );
$$;

create function private.is_room_owner(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.room_members m
    where m.room_id = p_room_id and m.user_id = (select auth.uid()) and m.role = 'owner'
  );
$$;

-- 나와 같은 방에 있는 사용자인지 (프로필 닉네임 공개 범위)
create function private.shares_room_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.room_members me
    join public.room_members other on other.room_id = me.room_id
    where me.user_id = (select auth.uid()) and other.user_id = p_user_id
  );
$$;

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

-- 정원을 현재 인원보다 작게 줄이지 못하게 막는다.
create function private.check_max_members()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.max_members < (select count(*) from public.room_members where room_id = new.id) then
    raise exception '정원은 현재 인원보다 작게 줄일 수 없습니다.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke execute on function private.check_max_members() from public, anon, authenticated;

create trigger rooms_check_max_members
  before update of max_members on public.rooms
  for each row execute function private.check_max_members();

-- RLS: rooms --------------------------------------------------------------------
alter table public.rooms enable row level security;

create policy "rooms: 멤버 조회"
  on public.rooms for select
  to authenticated
  using (private.is_room_member(id));

create policy "rooms: 방장 수정"
  on public.rooms for update
  to authenticated
  using (private.is_room_owner(id))
  with check (private.is_room_owner(id));

create policy "rooms: 방장 삭제"
  on public.rooms for delete
  to authenticated
  using (private.is_room_owner(id));

revoke all on public.rooms from anon, authenticated;
grant select, delete on public.rooms to authenticated;
-- 방장이 바꿀 수 있는 것은 이름과 정원뿐이다. (owner_id, invite_code는 RPC로만)
grant update (name, max_members) on public.rooms to authenticated;

-- RLS: room_members -------------------------------------------------------------
alter table public.room_members enable row level security;

create policy "room_members: 같은 방 멤버 조회"
  on public.room_members for select
  to authenticated
  using (private.is_room_member(room_id));

-- 나가기와 강퇴를 정책 하나로 둔다 (같은 동작에 정책이 여러 개면 매 행마다 모두 평가된다).
-- - 멤버는 스스로 나갈 수 있다. 방장은 나가는 대신 방을 삭제한다 (방장 없는 방을 만들지 않기 위해).
-- - 방장은 다른 멤버를 내보낼 수 있다.
create policy "room_members: 나가기·강퇴"
  on public.room_members for delete
  to authenticated
  using (
    (user_id = (select auth.uid()) and role = 'member')
    or (user_id <> (select auth.uid()) and private.is_room_owner(room_id))
  );

revoke all on public.room_members from anon, authenticated;
grant select, delete on public.room_members to authenticated;

-- profiles: 같은 방 멤버의 닉네임도 볼 수 있게 넓힌다 ---------------------------------
drop policy "profiles: 본인 조회" on public.profiles;

create policy "profiles: 본인 또는 같은 방 멤버 조회"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or private.shares_room_with(id));
