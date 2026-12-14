drop policy if exists "Users can manage their own rooms" on public.rooms;

create policy "Authenticated users can read rooms"
on public.rooms for select to authenticated
using (true);

create policy "Users can create their own rooms"
on public.rooms for insert to authenticated
with check (owner_id = (select auth.uid()));

create policy "Owners can update their own rooms"
on public.rooms for update to authenticated
using (owner_id = (select auth.uid()))
with check (owner_id = (select auth.uid()));

create policy "Owners can delete their own rooms"
on public.rooms for delete to authenticated
using (owner_id = (select auth.uid()));
