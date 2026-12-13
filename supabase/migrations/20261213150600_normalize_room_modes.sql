alter table public.rooms
  drop constraint if exists rooms_mode_check;

update public.rooms
set mode = lower(mode)
where mode is distinct from lower(mode);

alter table public.rooms
  add constraint rooms_mode_check
  check (mode in ('solo', 'peer', 'live'));
