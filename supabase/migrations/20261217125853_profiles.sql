-- #4 profiles: 가입한 사용자마다 1행. 닉네임을 다른 사람에게 보여주기 위한 공개 프로필.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 2 and 20),
  created_at timestamptz not null default now()
);

comment on table public.profiles is '사용자 공개 프로필. auth.users 가입 시 트리거로 생성된다.';

-- RLS ------------------------------------------------------------------------
alter table public.profiles enable row level security;

-- 지금은 본인 프로필만 조회할 수 있다.
-- 같은 방 멤버의 프로필 조회는 rooms/room_members가 생기는 #7에서 이 정책을 넓힌다.
create policy "profiles: 본인 조회"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

create policy "profiles: 본인 수정"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- INSERT/DELETE 정책은 만들지 않는다: 생성은 트리거, 삭제는 auth.users cascade로만 한다.

-- 권한: 로그인하지 않은 사용자(anon)는 접근 불가, 로그인 사용자는 nickname만 수정 가능.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (nickname) on public.profiles to authenticated;

-- 가입 트리거 ------------------------------------------------------------------
-- 회원가입 시 넘긴 metadata.nickname을 쓰고, 없거나 길이가 맞지 않으면 이메일 앞부분으로 만든다.
-- 잘못된 닉네임 때문에 가입 자체가 실패하지 않도록 여기서 2~20자로 맞춘다.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nickname text;
begin
  v_nickname := nullif(btrim(new.raw_user_meta_data ->> 'nickname'), '');

  if v_nickname is null or char_length(v_nickname) < 2 then
    v_nickname := split_part(coalesce(new.email, ''), '@', 1);
  end if;

  if char_length(v_nickname) < 2 then
    v_nickname := 'user-' || left(new.id::text, 8);
  end if;

  insert into public.profiles (id, nickname)
  values (new.id, left(v_nickname, 20));

  return new;
end;
$$;

-- 트리거 전용 함수라서 API로 직접 호출하지 못하게 막는다.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
