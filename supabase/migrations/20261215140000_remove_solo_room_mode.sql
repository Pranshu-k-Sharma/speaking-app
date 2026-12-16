begin;

update public.rooms
set mode = 'live'
where mode = 'solo';

alter table public.rooms
  drop constraint if exists rooms_mode_check;

alter table public.rooms
  add constraint rooms_mode_check
  check (mode in ('live', 'peer'));

commit;
