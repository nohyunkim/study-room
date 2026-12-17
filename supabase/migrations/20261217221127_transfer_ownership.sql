-- #35 방장 넘기기
-- 방장이 같은 방의 다른 멤버에게 방장을 넘긴다. 이전 방장은 일반 멤버가 되어 방을 나갈 수 있다.
--
-- 오류 코드 (message, errcode P0001). #8의 코드에 더해:
--   INVALID_TARGET  자기 자신에게 넘기려 함
--   NOT_MEMBER      대상이 이 방의 멤버가 아님

create function public.transfer_ownership(p_room_id uuid, p_new_owner_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
begin
  -- 같은 방에서 넘기기·강퇴·입장이 동시에 일어나도 순서가 꼬이지 않게 방 행을 잠근다.
  perform 1 from public.rooms where id = p_room_id for update;

  if not exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = v_uid and role = 'owner'
  ) then
    raise exception 'NOT_OWNER';
  end if;

  if p_new_owner_id is null or p_new_owner_id = v_uid then
    raise exception 'INVALID_TARGET';
  end if;

  if not exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = p_new_owner_id
  ) then
    raise exception 'NOT_MEMBER';
  end if;

  -- 방마다 방장은 한 명이라는 유니크 인덱스가 있어서, 이전 방장을 먼저 멤버로 내린다.
  update public.room_members set role = 'member'
  where room_id = p_room_id and user_id = v_uid;

  update public.room_members set role = 'owner'
  where room_id = p_room_id and user_id = p_new_owner_id;

  update public.rooms set owner_id = p_new_owner_id
  where id = p_room_id;
end;
$$;

revoke execute on function public.transfer_ownership(uuid, uuid) from public, anon;
grant execute on function public.transfer_ownership(uuid, uuid) to authenticated;
