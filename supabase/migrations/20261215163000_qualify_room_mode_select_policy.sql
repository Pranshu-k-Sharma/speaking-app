begin;

drop policy if exists "Owners and users can read public peer rooms"
  on public.rooms;

create policy "Owners and users can read public peer rooms"
on public.rooms for select to authenticated
using (
  rooms.owner_id = (select auth.uid())
  or (
    rooms.mode = 'peer'
    and rooms.visibility = 'public'
  )
);

commit;
