alter table public.rooms
  drop constraint if exists rooms_mode_check;

alter table public.rooms
  add constraint rooms_mode_check
  check (mode in ('Solo', 'Peer', 'Live'));
