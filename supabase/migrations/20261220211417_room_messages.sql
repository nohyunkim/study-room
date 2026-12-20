-- #57 방 채팅: room_messages 테이블, send_room_message RPC
--
-- 메시지는 저장해서 나중에 들어온 멤버도 최근 대화를 볼 수 있게 한다.
-- 실시간 전달은 room_timers처럼 postgres_changes(INSERT)로 받는다 (테이블 RLS가 그대로 적용된다).
-- 쓰기는 RPC로만 한다: 본문 정리·멤버 확인·도배 제한·오래된 메시지 정리를 한곳에서 처리하려고.
--
-- 오류 코드 (message, errcode P0001). #8의 코드(NOT_AUTHENTICATED, NOT_MEMBER)에 더해:
--   INVALID_MESSAGE  앞뒤 공백을 뺀 본문이 1~300자가 아님
--   TOO_FAST         10초 안에 5개 넘게 보냄

create table public.room_messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.rooms (id) on delete cascade,
  -- 보낸 사람. 탈퇴하면 비우고 nickname으로 표시한다.
  user_id uuid references public.profiles (id) on delete set null,
  -- 보낼 때의 닉네임. 방을 나간 사람의 프로필은 읽을 수 없어서 함께 저장한다.
  nickname text not null check (char_length(nickname) between 1 and 40),
  body text not null check (char_length(body) between 1 and 300 and body = btrim(body)),
  created_at timestamptz not null default now()
);

comment on table public.room_messages is
  '방 채팅 메시지. 멤버만 읽고, 쓰기는 send_room_message RPC로만 한다. 방마다 최근 200개만 남긴다.';

create index room_messages_room_id_id_idx on public.room_messages (room_id, id desc);
create index room_messages_user_id_created_at_idx on public.room_messages (user_id, created_at desc);

-- RLS: 멤버는 읽기만 ----------------------------------------------------------------
alter table public.room_messages enable row level security;

create policy "room_messages: 멤버 조회"
  on public.room_messages for select
  to authenticated
  using (private.is_room_member(room_id));

revoke all on public.room_messages from anon, authenticated;
grant select on public.room_messages to authenticated;

alter publication supabase_realtime add table public.room_messages;

-- send_room_message ------------------------------------------------------------------
create function public.send_room_message(p_room_id uuid, p_body text)
returns public.room_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_nickname text;
  v_recent int;
  v_message public.room_messages;
begin
  if char_length(v_body) not between 1 and 300 then
    raise exception 'INVALID_MESSAGE';
  end if;
  if p_room_id is null or not private.is_room_member(p_room_id) then
    raise exception 'NOT_MEMBER';
  end if;

  -- 같은 사람의 동시 요청이 한도를 함께 통과하지 않도록 사람 단위로 줄을 세운다.
  perform pg_advisory_xact_lock(hashtextextended('room_messages:' || v_uid::text, 0));
  select count(*) into v_recent
  from public.room_messages
  where user_id = v_uid and created_at > now() - interval '10 seconds';
  if v_recent >= 5 then
    raise exception 'TOO_FAST';
  end if;

  select nickname into v_nickname from public.profiles where id = v_uid;

  insert into public.room_messages (room_id, user_id, nickname, body)
  values (p_room_id, v_uid, coalesce(v_nickname, '알 수 없음'), v_body)
  returning * into v_message;

  -- 무료 플랜 저장 공간을 아끼려고 방마다 최근 200개만 남긴다.
  delete from public.room_messages
  where room_id = p_room_id
    and id < (
      select id from public.room_messages
      where room_id = p_room_id
      order by id desc
      offset 199 limit 1
    );

  return v_message;
end;
$$;

revoke execute on function public.send_room_message(uuid, text) from public, anon;
grant execute on function public.send_room_message(uuid, text) to authenticated;
