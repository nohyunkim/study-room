-- #11 방 실시간 채널 권한
-- 방마다 private 채널 "room:<room_id>"를 쓴다. 참여 상태(Presence)와 "멤버가 바뀌었다" 알림(Broadcast)이 오간다.
-- private 채널은 realtime.messages의 RLS로 권한을 확인한다: 받기(select)·보내기(insert) 모두 그 방 멤버만.
-- 참여 상태는 DB 테이블에 저장하지 않는다 (Presence는 Realtime 서버 메모리에만 있다).

-- 채널 이름이 "room:<uuid>" 형식이고 내가 그 방 멤버인지
create function private.can_use_room_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_topic is null
    or p_topic !~ '^room:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return private.is_room_member(substr(p_topic, 6)::uuid);
end;
$$;

revoke execute on function private.can_use_room_topic(text) from public, anon;
grant execute on function private.can_use_room_topic(text) to authenticated;

create policy "realtime: 방 멤버만 받기"
  on realtime.messages for select
  to authenticated
  using (
    realtime.messages.extension in ('presence', 'broadcast')
    and (select private.can_use_room_topic((select realtime.topic())))
  );

create policy "realtime: 방 멤버만 보내기"
  on realtime.messages for insert
  to authenticated
  with check (
    realtime.messages.extension in ('presence', 'broadcast')
    and (select private.can_use_room_topic((select realtime.topic())))
  );
