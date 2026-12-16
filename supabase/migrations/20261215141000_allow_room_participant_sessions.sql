begin;

alter table public.sessions
  drop constraint if exists sessions_room_owner_fkey;

alter table public.sessions
  add constraint sessions_room_fkey
  foreign key (room_id)
  references public.rooms (id)
  on delete cascade;

drop policy if exists "Users can create sessions for their own rooms" on public.sessions;

create policy "Users can create sessions for rooms they can read"
on public.sessions for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and exists (
    select 1
    from public.rooms
    where rooms.id = sessions.room_id
  )
);

commit;
