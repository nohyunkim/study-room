-- #72 회원 탈퇴: Auth 사용자가 삭제될 때 작성자의 채팅 본문과 저장 닉네임도 삭제한다.
-- 나머지 사용자 데이터는 기존 auth.users -> profiles 외래 키의 cascade로 삭제된다.
-- 방장인 방은 함께 삭제되므로 다른 멤버의 해당 방 메시지도 방과 함께 삭제된다.
create function private.delete_departing_user_messages()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.room_messages where user_id = old.id;
  return old;
end;
$$;

revoke execute on function private.delete_departing_user_messages() from public, anon, authenticated;

create trigger profiles_delete_messages
  before delete on public.profiles
  for each row execute function private.delete_departing_user_messages();
