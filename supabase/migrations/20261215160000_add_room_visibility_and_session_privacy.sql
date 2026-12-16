begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

alter table public.rooms
  add column if not exists visibility text not null default 'public';

create table if not exists public.room_invites (
  room_id uuid primary key references public.rooms (id) on delete cascade,
  code text not null unique
);

create or replace function public.generate_room_invite_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  crypto_schema text;
  generated_code text;
begin
  select n.nspname
  into crypto_schema
  from pg_catalog.pg_extension as e
  join pg_catalog.pg_namespace as n
    on n.oid = e.extnamespace
  where e.extname = 'pgcrypto';

  if crypto_schema is null then
    raise exception 'The pgcrypto extension is required to generate room invites.';
  end if;

  execute pg_catalog.format(
    'select pg_catalog.encode(%I.gen_random_bytes(16), %L)',
    crypto_schema,
    'hex'
  )
  into generated_code;

  return generated_code;
end;
$$;

revoke all on function public.generate_room_invite_code()
  from public, anon, authenticated;

create or replace function public.create_private_room_invite()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.visibility = 'private' then
    insert into public.room_invites (room_id, code)
    values (new.id, public.generate_room_invite_code())
    on conflict (room_id) do nothing;
  end if;

  return new;
end;
$$;

revoke all on function public.create_private_room_invite()
  from public, anon, authenticated;

drop trigger if exists rooms_create_private_invite on public.rooms;
create trigger rooms_create_private_invite
after insert on public.rooms
for each row
when (new.visibility = 'private')
execute function public.create_private_room_invite();

update public.rooms
set visibility = 'private'
where mode = 'live'
  and visibility <> 'private';

insert into public.room_invites (room_id, code)
select rooms.id, public.generate_room_invite_code()
from public.rooms as rooms
where rooms.visibility = 'private'
on conflict (room_id) do nothing;

alter table public.rooms
  drop constraint if exists rooms_visibility_check,
  drop constraint if exists rooms_live_must_be_private_check;

alter table public.rooms
  add constraint rooms_visibility_check
    check (visibility in ('public', 'private')),
  add constraint rooms_live_must_be_private_check
    check (mode <> 'live' or visibility = 'private');

create or replace function public.prevent_room_visibility_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.visibility is distinct from old.visibility then
    raise exception 'Room visibility cannot be changed after creation.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists rooms_visibility_immutable on public.rooms;
create trigger rooms_visibility_immutable
before update of visibility on public.rooms
for each row
execute function public.prevent_room_visibility_change();

alter table public.room_invites enable row level security;
revoke all on public.room_invites from public, anon, authenticated;
grant select on public.room_invites to authenticated;

drop policy if exists "Room owners can read their invite codes" on public.room_invites;
create policy "Room owners can read their invite codes"
on public.room_invites for select to authenticated
using (
  exists (
    select 1
    from public.rooms
    where rooms.id = room_invites.room_id
      and rooms.owner_id = (select auth.uid())
  )
);

create table if not exists public.peer_room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  language text not null check (language in ('English', 'Hindi', 'Spanish')),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

alter table public.peer_room_members enable row level security;
revoke all on public.peer_room_members from public, anon, authenticated;
grant select on public.peer_room_members to authenticated;

drop policy if exists "Users can read their own peer room memberships" on public.peer_room_members;
create policy "Users can read their own peer room memberships"
on public.peer_room_members for select to authenticated
using (user_id = (select auth.uid()));

create or replace function public.authorize_peer_room(
  p_room_id uuid,
  p_invite_code text default null
)
returns table (id uuid, mode text, language text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  authorized_room_id uuid;
  authorized_mode text;
  authorized_language text;
  authenticated_user_id uuid;
begin
  authenticated_user_id := (select auth.uid());
  if authenticated_user_id is null then
    return;
  end if;

  select rooms.id, rooms.mode, rooms.language
  into authorized_room_id, authorized_mode, authorized_language
  from public.rooms as rooms
  where rooms.id = p_room_id
    and rooms.mode = 'peer'
    and (
      rooms.visibility = 'public'
      or exists (
        select 1
        from public.room_invites as invites
        where invites.room_id = rooms.id
          and invites.code = lower(p_invite_code)
      )
    );

  if authorized_room_id is null then
    return;
  end if;

  insert into public.peer_room_members (room_id, user_id, language)
  values (authorized_room_id, authenticated_user_id, authorized_language)
  on conflict (room_id, user_id)
  do update set
    language = excluded.language,
    joined_at = excluded.joined_at;

  return query
  select authorized_room_id, authorized_mode, authorized_language;
end;
$$;

revoke all on function public.authorize_peer_room(uuid, text)
  from public, anon, authenticated;
grant execute on function public.authorize_peer_room(uuid, text)
  to authenticated;

drop policy if exists "Authenticated users can read rooms" on public.rooms;
create policy "Owners and users can read public peer rooms"
on public.rooms for select to authenticated
using (
  owner_id = (select auth.uid())
  or (mode = 'peer' and visibility = 'public')
);

alter table public.sessions
  add column if not exists mode text,
  add column if not exists language text;

update public.sessions as sessions
set
  mode = rooms.mode,
  language = rooms.language
from public.rooms as rooms
where rooms.id = sessions.room_id
  and (sessions.mode is null or sessions.language is null);

alter table public.sessions
  alter column room_id drop not null,
  alter column mode set not null,
  alter column language set not null,
  drop constraint if exists sessions_room_owner_fkey,
  drop constraint if exists sessions_room_fkey,
  drop constraint if exists sessions_mode_check,
  drop constraint if exists sessions_language_check;

alter table public.sessions
  add constraint sessions_room_fkey
    foreign key (room_id)
    references public.rooms (id)
    on delete set null,
  add constraint sessions_mode_check
    check (mode in ('live', 'peer')),
  add constraint sessions_language_check
    check (language in ('English', 'Hindi', 'Spanish'));

drop policy if exists "Users can create sessions for their own rooms" on public.sessions;
drop policy if exists "Users can create sessions for rooms they can read" on public.sessions;

create policy "Users can create sessions for rooms they joined"
on public.sessions for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and (
    (
      sessions.mode = 'live'
      and exists (
        select 1
        from public.rooms as rooms
        where rooms.id = sessions.room_id
          and rooms.mode = 'live'
          and rooms.language = sessions.language
          and rooms.owner_id = (select auth.uid())
      )
    )
    or (
      sessions.mode = 'peer'
      and exists (
        select 1
        from public.peer_room_members as members
        where members.room_id = sessions.room_id
          and members.user_id = (select auth.uid())
          and members.language = sessions.language
      )
    )
  )
);

commit;
