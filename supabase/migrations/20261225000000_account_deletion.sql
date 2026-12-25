-- #72 회원 탈퇴: 소유 방은 남은 멤버에게 넘기고, 빈 방은 비활성화해 공유 데이터를 보존한다.
-- 방장 참조를 nullable로 바꾸지 않으면 profiles cascade가 방 전체를 삭제한다.
alter table public.rooms drop constraint rooms_owner_id_fkey;
alter table public.rooms alter column owner_id drop not null;
alter table public.rooms
  add constraint rooms_owner_id_fkey foreign key (owner_id)
  references public.profiles (id) on delete set null;
alter table public.rooms add column is_active boolean not null default true;
alter table public.rooms add constraint rooms_active_owner_check
  check ((is_active and owner_id is not null) or (not is_active and owner_id is null));

create function private.prepare_departing_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room record;
  v_new_owner uuid;
begin
  -- join_room_by_code도 방 행을 잠그므로 신규 참여와 방장 승계를 직렬화한다.
  for v_room in
    select id from public.rooms where owner_id = old.id order by id for update
  loop
    -- 직접 나가기와 경쟁하면 멤버 행 잠금이 풀릴 때까지 기다린 뒤 다시 판단한다.
    select user_id into v_new_owner
    from public.room_members
    where room_id = v_room.id and user_id <> old.id
    order by joined_at, user_id limit 1 for update;

    if v_new_owner is not null then
      update public.room_members set role = 'member'
      where room_id = v_room.id and user_id = old.id;
      update public.room_members set role = 'owner'
      where room_id = v_room.id and user_id = v_new_owner;
      update public.rooms set owner_id = v_new_owner where id = v_room.id;
    else
      update public.rooms set owner_id = null, is_active = false where id = v_room.id;
    end if;
  end loop;

  -- room_messages.user_id의 set null만으로는 본문·저장 닉네임이 남는다.
  delete from public.room_messages where user_id = old.id;
  return old;
end;
$$;

revoke execute on function private.prepare_departing_profile() from public, anon, authenticated;

create trigger profiles_prepare_delete
  before delete on public.profiles
  for each row execute function private.prepare_departing_profile();

-- 비활성 방의 초대 코드로 다시 참여할 수 없다.
create or replace function public.join_room_by_code(p_code text)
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
  select * into v_room from public.rooms where invite_code = v_code for update;
  if not found or not v_room.is_active then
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
