begin;

do $$
declare
  avatar_check record;
  dropped_avatar_check boolean := false;
begin
  for avatar_check in
    select constraint_row.conname
    from pg_catalog.pg_constraint as constraint_row
    where constraint_row.conrelid = 'public.public_profiles'::regclass
      and constraint_row.contype = 'c'
      and exists (
        select 1
        from unnest(constraint_row.conkey) as key_column(attnum)
        join pg_catalog.pg_attribute as column_row
          on column_row.attrelid = constraint_row.conrelid
          and column_row.attnum = key_column.attnum
        where column_row.attname = 'avatar_key'
      )
  loop
    execute format(
      'alter table public.public_profiles drop constraint %I',
      avatar_check.conname
    );
    dropped_avatar_check := true;
  end loop;

  if not dropped_avatar_check then
    raise exception 'Could not find a CHECK constraint on public.public_profiles.avatar_key';
  end if;

  alter table public.public_profiles
    add constraint public_profiles_avatar_key_check
    check (avatar_key in (
      'sunrise', 'orbit', 'sprout', 'comet', 'wave', 'ember',
      'cloud', 'leaf', 'moon', 'spark', 'tide', 'bloom',
      'av01', 'av02', 'av03', 'av04', 'av05', 'av06', 'av07',
      'av08', 'av09', 'av10', 'av11', 'av12', 'av13', 'av14',
      'av15', 'av16', 'av17', 'av18', 'av19', 'av20', 'av21',
      'av22', 'av23', 'av24', 'av25', 'av26', 'av27', 'av28'
    ));
end;
$$;

commit;
