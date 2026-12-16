begin;

alter table public.rooms
  add column if not exists scenario text not null default 'free_chat',
  add column if not exists persona text not null default 'friendly_friend',
  add column if not exists hindi_help boolean not null default false;

alter table public.rooms
  alter column scenario set default 'free_chat',
  alter column persona set default 'friendly_friend',
  alter column hindi_help set default false;

update public.rooms
set
  scenario = coalesce(scenario, 'free_chat'),
  persona = coalesce(persona, 'friendly_friend'),
  hindi_help = coalesce(hindi_help, false)
where scenario is null
   or persona is null
   or hindi_help is null;

alter table public.rooms
  alter column scenario set not null,
  alter column persona set not null,
  alter column hindi_help set not null;

alter table public.rooms
  drop constraint if exists rooms_scenario_check,
  drop constraint if exists rooms_persona_check,
  drop constraint if exists rooms_hindi_help_check;

alter table public.rooms
  add constraint rooms_scenario_check
    check (scenario in ('free_chat', 'restaurant', 'job_interview', 'airport_travel', 'shopping', 'doctor_visit')),
  add constraint rooms_persona_check
    check (persona in ('friendly_friend', 'strict_teacher', 'interviewer')),
  add constraint rooms_hindi_help_check
    check (hindi_help in (true, false));

commit;
