begin;

create table public.public_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null,
  avatar_key text not null default 'sunrise',
  updated_at timestamptz not null default now(),
  constraint public_profiles_username_format_check
    check (
      char_length(username) between 3 and 20
      and username ~ '^[A-Za-z0-9_]+$'
    ),
  constraint public_profiles_username_reserved_check
    check (
      lower(username) not in (
        'admin', 'administrator', 'anthropic', 'api', 'auth', 'billing',
        'bot', 'claude', 'contact', 'dicebear', 'feedback', 'github', 'google',
        'guest', 'help', 'legal', 'login', 'mod', 'moderator', 'moderators',
        'null', 'official', 'openai', 'owner', 'privacy', 'profile', 'root',
        'say_hello', 'sayhello', 'security', 'service', 'staff', 'supabase',
        'support', 'support_team', 'system', 'team', 'terms', 'user', 'users'
      )
    ),
  constraint public_profiles_avatar_key_check
    check (avatar_key in (
      'sunrise', 'orbit', 'sprout', 'comet', 'wave', 'ember',
      'cloud', 'leaf', 'moon', 'spark', 'tide', 'bloom'
    ))
);

create unique index public_profiles_username_lower_key
  on public.public_profiles (lower(username));

create trigger public_profiles_set_updated_at
before update on public.public_profiles
for each row execute function public.set_updated_at();

alter table public.public_profiles enable row level security;

grant usage on schema public to authenticated;
revoke all on table public.public_profiles from public, anon, authenticated;
grant select, insert, update on table public.public_profiles to authenticated;

create policy "Authenticated users can read public profiles"
on public.public_profiles for select to authenticated
using (true);

create policy "Users can create their own public profile"
on public.public_profiles for insert to authenticated
with check (user_id = (select auth.uid()));

create policy "Users can update their own public profile"
on public.public_profiles for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create function public.ensure_public_profile(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  candidate_username text;
  attempt integer;
begin
  if p_user_id is null then
    return;
  end if;

  for attempt in 1..16 loop
    candidate_username := 'learner_'
      || pg_catalog.lpad(
        pg_catalog.floor(pg_catalog.random() * 10000)::integer::text,
        4,
        '0'
      );
    begin
      insert into public.public_profiles (user_id, username, avatar_key)
      values (p_user_id, candidate_username, 'sunrise')
      on conflict (user_id) do nothing;
      return;
    exception when unique_violation then
      if exists (
        select 1
        from public.public_profiles
        where user_id = p_user_id
      ) then
        return;
      end if;
    end;
  end loop;

  for attempt in 1..16 loop
    candidate_username := 'learner_'
      || pg_catalog.lpad(
        pg_catalog.floor(pg_catalog.random() * 1000000000000)::bigint::text,
        12,
        '0'
      );
    begin
      insert into public.public_profiles (user_id, username, avatar_key)
      values (p_user_id, candidate_username, 'sunrise')
      on conflict (user_id) do nothing;
      return;
    exception when unique_violation then
      if exists (
        select 1
        from public.public_profiles
        where user_id = p_user_id
      ) then
        return;
      end if;
    end;
  end loop;

  raise exception using
    errcode = '23505',
    message = 'Could not allocate a unique public profile username';
end;
$$;

revoke all on function public.ensure_public_profile(uuid) from public, anon, authenticated;

create function public.handle_new_public_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.ensure_public_profile(new.id);
  return new;
exception when others then
  raise warning 'Public profile creation failed during signup (SQLSTATE %)', SQLSTATE;
  return new;
end;
$$;

revoke all on function public.handle_new_public_profile() from public, anon, authenticated;

create trigger on_auth_user_created_public_profile
after insert on auth.users
for each row execute function public.handle_new_public_profile();

do $$
declare
  existing_user record;
begin
  for existing_user in
    select id from auth.users
  loop
    perform public.ensure_public_profile(existing_user.id);
  end loop;
end;
$$;

commit;
