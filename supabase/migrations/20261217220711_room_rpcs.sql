-- #8 방 만들기, 초대 코드로 입장, 초대 코드 재발급 RPC
-- rooms·room_members에는 INSERT 권한이 없어서 방 생성과 입장은 이 함수들로만 한다.
--
-- 오류는 화면에서 문장으로 바꿀 수 있게 message에 고정된 코드를 넣는다 (errcode P0001).
--   NOT_AUTHENTICATED  로그인하지 않음
--   INVALID_NAME       방 이름이 1~40자가 아님
--   INVALID_CAPACITY   정원이 2~8명이 아님
--   ROOM_LIMIT         참여 중인 방이 이미 최대 개수
--   ROOM_NOT_FOUND     초대 코드에 맞는 방이 없음
--   ROOM_FULL          정원이 다 참
--   NOT_OWNER          방장이 아님
-- 방을 만들 때 함께 만들 타이머 행(room_timers)은 #13에서 create_room에 추가한다.

-- 한 사용자가 참여할 수 있는 방 개수 (무료 티어 보호)
create function private.max_rooms_per_user()
returns int
language sql
immutable
set search_path = ''
as $$ select 10 $$;

-- 초대 코드: 헷갈리는 0/O, 1/I를 뺀 32글자 중 8자리.
-- 256은 32의 배수라서 바이트 % 32가 고르게 나온다.
create function private.gen_invite_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(8);
  code text := '';
begin
  for i in 0..7 loop
    code := code || substr(alphabet, get_byte(bytes, i) % 32 + 1, 1);
  end loop;
  return code;
end;
$$;

-- 지금 로그인한 사용자 id. 없으면 NOT_AUTHENTICATED
create function private.require_uid()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED';
  end if;
  return v_uid;
end;
$$;

-- 참여 중인 방이 최대 개수면 ROOM_LIMIT
create function private.check_room_limit(p_uid uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.room_members where user_id = p_uid) >= private.max_rooms_per_user() then
    raise exception 'ROOM_LIMIT';
  end if;
end;
$$;

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;

-- create_room -------------------------------------------------------------------
-- 방을 만들고 만든 사람을 방장으로 넣는다. 초대 코드가 겹치면 새로 뽑아 다시 시도한다.
create function public.create_room(p_name text, p_max_members int default 8)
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

  return v_room;
end;
$$;

-- join_room_by_code -------------------------------------------------------------
-- 초대 코드로 방에 들어간다. 이미 멤버면 그대로 방 id를 돌려준다.
-- 코드는 대소문자, 하이픈, 공백을 가리지 않는다 (예: "k7pm-q2xr").
create function public.join_room_by_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
  v_room public.rooms;
begin
  -- 같은 방에 동시에 들어올 때 정원을 넘지 않도록 방 행을 잠근다.
  select * into v_room from public.rooms where invite_code = v_code for update;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if exists (select 1 from public.room_members where room_id = v_room.id and user_id = v_uid) then
    return v_room.id;
  end if;

  perform private.check_room_limit(v_uid);
  if (select count(*) from public.room_members where room_id = v_room.id) >= v_room.max_members then
    raise exception 'ROOM_FULL';
  end if;

  insert into public.room_members (room_id, user_id, role)
  values (v_room.id, v_uid, 'member');

  return v_room.id;
end;
$$;

-- regenerate_invite_code --------------------------------------------------------
-- 방장만 초대 코드를 새로 만든다. 이전 코드로는 더 이상 들어올 수 없다.
create function public.regenerate_invite_code(p_room_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_code text;
begin
  if not exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = v_uid and role = 'owner'
  ) then
    raise exception 'NOT_OWNER';
  end if;

  loop
    begin
      update public.rooms set invite_code = private.gen_invite_code()
      where id = p_room_id
      returning invite_code into v_code;
      exit;
    exception when unique_violation then
      -- 초대 코드 충돌: 다시 뽑는다
    end;
  end loop;

  return v_code;
end;
$$;

-- 로그인한 사용자만 호출할 수 있다.
revoke execute on function public.create_room(text, int) from public, anon;
revoke execute on function public.join_room_by_code(text) from public, anon;
revoke execute on function public.regenerate_invite_code(uuid) from public, anon;
grant execute on function public.create_room(text, int) to authenticated;
grant execute on function public.join_room_by_code(text) to authenticated;
grant execute on function public.regenerate_invite_code(uuid) to authenticated;
