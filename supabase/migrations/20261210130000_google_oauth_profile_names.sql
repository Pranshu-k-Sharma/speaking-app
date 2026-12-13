create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_name text;
begin
  profile_name := left(
    btrim(coalesce(
      new.raw_user_meta_data ->> 'display_name',
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      ''
    )),
    80
  );

  insert into public.profiles (id, display_name)
  values (new.id, profile_name)
  on conflict (id) do update
  set display_name = excluded.display_name
  where public.profiles.display_name = '';

  return new;
end;
$$;

update public.profiles as profile
set display_name = left(
  btrim(coalesce(
    auth_user.raw_user_meta_data ->> 'full_name',
    auth_user.raw_user_meta_data ->> 'name',
    ''
  )),
  80
)
from auth.users as auth_user
where profile.id = auth_user.id
  and profile.display_name = ''
  and coalesce(
    auth_user.raw_user_meta_data ->> 'full_name',
    auth_user.raw_user_meta_data ->> 'name',
    ''
  ) <> '';
