-- Phase 165: Eingesprochene Gebete für Personen aus der eigenen Oikos Map. Hört nur, wer sie gesprochen hat. Idempotent.
-- Löscht jemand das Anliegen, bleibt die Aufnahme bei der Person (title = Anliegen zum Zeitpunkt der Aufnahme).
create table if not exists public.oikos_voice_prayers (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  person_id         uuid not null references public.oikos_people(id) on delete cascade,
  prayer_request_id uuid references public.prayer_requests(id) on delete set null,
  title             text check (char_length(title) <= 500),
  audio_path        text not null check (audio_path like user_id::text || '/oikos-prayers/%' and char_length(audio_path) <= 300),
  duration          integer not null check (duration between 1 and 600),
  created_at        timestamptz not null default now()
);
create index if not exists idx_oikos_voice_prayers_person on public.oikos_voice_prayers (person_id, created_at desc);
create index if not exists idx_oikos_voice_prayers_user on public.oikos_voice_prayers (user_id);
create index if not exists idx_oikos_voice_prayers_request on public.oikos_voice_prayers (prayer_request_id) where prayer_request_id is not null;

alter table public.oikos_voice_prayers enable row level security;
-- Ändern geht nicht, nur aufnehmen, anhören und löschen; die Uhrzeit setzt der Server
revoke all on public.oikos_voice_prayers from anon, authenticated;
grant select, delete on public.oikos_voice_prayers to authenticated;
grant insert (user_id, person_id, prayer_request_id, title, audio_path, duration) on public.oikos_voice_prayers to authenticated;

drop policy if exists "Own voice prayers" on public.oikos_voice_prayers;
create policy "Own voice prayers" on public.oikos_voice_prayers for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- Nur zu Personen der eigenen Map, und das Anliegen muss zu dieser Person gehören
drop policy if exists "Only own people" on public.oikos_voice_prayers;
create policy "Only own people" on public.oikos_voice_prayers as restrictive for insert to authenticated
  with check (
    exists (select 1 from public.oikos_people p where p.id = oikos_voice_prayers.person_id and p.user_id = (select auth.uid()))
    and (prayer_request_id is null or exists (select 1 from public.prayer_requests r where r.id = oikos_voice_prayers.prayer_request_id and r.person_id = oikos_voice_prayers.person_id)));
drop policy if exists "banned_cannot_insert" on public.oikos_voice_prayers;
create policy "banned_cannot_insert" on public.oikos_voice_prayers as restrictive for insert to authenticated
  with check ((select not public.is_user_banned()));

create or replace trigger oikos_voice_prayers_author before insert or update on public.oikos_voice_prayers
  for each row execute function public.guard_author_client('user_id');
