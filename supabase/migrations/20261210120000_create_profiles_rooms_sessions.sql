create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_display_name_length check (char_length(display_name) <= 80)
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  language text not null check (language in ('English', 'Hindi', 'Spanish')),
  level text not null check (level in ('Beginner', 'Intermediate', 'Advanced')),
  topic text not null check (char_length(btrim(topic)) between 1 and 120),
  mode text not null check (mode in ('Solo', 'Peer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rooms_id_owner_key unique (id, owner_id)
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  room_id uuid not null,
  speaking_seconds integer not null default 0 check (speaking_seconds >= 0),
  speaking_time_estimated boolean not null default false,
  filler_items jsonb not null default '[]'::jsonb
    check (jsonb_typeof(filler_items) = 'array'),
  filler_total integer not null default 0 check (filler_total >= 0),
  grammar_mistakes jsonb not null default '[]'::jsonb
    check (jsonb_typeof(grammar_mistakes) = 'array'),
  feedback_status text not null default 'pending'
    check (feedback_status in ('pending', 'complete', 'empty', 'error')),
  created_at timestamptz not null default now(),
  constraint sessions_room_owner_fkey
    foreign key (room_id, owner_id)
    references public.rooms (id, owner_id)
    on delete cascade
);

create index rooms_owner_created_idx
  on public.rooms (owner_id, created_at desc);
create index sessions_owner_created_idx
  on public.sessions (owner_id, created_at desc);
create index sessions_room_created_idx
  on public.sessions (room_id, created_at desc);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create trigger rooms_set_updated_at
before update on public.rooms
for each row execute function public.set_updated_at();

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 80)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

insert into public.profiles (id, display_name)
select id, left(btrim(coalesce(raw_user_meta_data ->> 'display_name', '')), 80)
from auth.users
on conflict (id) do nothing;

alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.sessions enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.rooms to authenticated;
grant select, insert, update, delete on public.sessions to authenticated;

create policy "Users can read their own profile"
on public.profiles for select to authenticated
using (id = (select auth.uid()));

create policy "Users can create their own profile"
on public.profiles for insert to authenticated
with check (id = (select auth.uid()));

create policy "Users can update their own profile"
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "Users can manage their own rooms"
on public.rooms for all to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

create policy "Users can read their own sessions"
on public.sessions for select to authenticated
using (owner_id = (select auth.uid()));

create policy "Users can create sessions for their own rooms"
on public.sessions for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1
    from public.rooms
    where rooms.id = sessions.room_id
      and rooms.owner_id = (select auth.uid())
  )
);

create policy "Users can update their own sessions"
on public.sessions for update to authenticated
using (owner_id = (select auth.uid()))
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1
    from public.rooms
    where rooms.id = sessions.room_id
      and rooms.owner_id = (select auth.uid())
  )
);

create policy "Users can delete their own sessions"
on public.sessions for delete to authenticated
using (owner_id = (select auth.uid()));
