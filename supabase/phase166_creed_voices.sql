-- Phase 166: Eigene Aufnahme eines Bekenntnisses („Meine Stimme“). Freiwillig, hört nur die Person selbst. Idempotent.
-- Eine Aufnahme je Person und Bekenntnis. cues = Startzeit je Zeile fürs Mitlesen: [[Sekunde, Text], …]
create table if not exists public.creed_voice_recordings (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  creed_id   uuid not null references public.creeds(id) on delete cascade,
  audio_path text not null,
  duration   numeric(7,2) not null check (duration > 0 and duration <= 660),
  cues       jsonb not null default '[]' check (jsonb_typeof(cues) = 'array' and octet_length(cues::text) < 100000),
  created_at timestamptz not null default now(),
  constraint creed_voice_recordings_one unique (user_id, creed_id),
  constraint creed_voice_recordings_path check (audio_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]+$' and split_part(audio_path, '/', 1) = user_id::text)
);
create index if not exists idx_creed_voice_recordings_creed on public.creed_voice_recordings (creed_id);

alter table public.creed_voice_recordings enable row level security;
revoke all on public.creed_voice_recordings from anon;
-- Neu aufnehmen tauscht die Datei, nie die Person oder das Bekenntnis
revoke update on public.creed_voice_recordings from authenticated;
grant update (audio_path, duration, cues) on public.creed_voice_recordings to authenticated;

drop policy if exists "Own creed voices" on public.creed_voice_recordings;
create policy "Own creed voices" on public.creed_voice_recordings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- Nur zu Bekenntnissen, die man sehen darf (die RLS der Bekenntnisse entscheidet)
drop policy if exists "Only visible creeds" on public.creed_voice_recordings;
create policy "Only visible creeds" on public.creed_voice_recordings as restrictive for insert to authenticated
  with check (exists (select 1 from public.creeds c where c.id = creed_voice_recordings.creed_id));
drop policy if exists "banned_cannot_insert" on public.creed_voice_recordings;
create policy "banned_cannot_insert" on public.creed_voice_recordings as restrictive for insert to authenticated
  with check ((select not public.is_user_banned()));
drop policy if exists "banned_cannot_update" on public.creed_voice_recordings;
create policy "banned_cannot_update" on public.creed_voice_recordings as restrictive for update to authenticated
  using (true) with check ((select not public.is_user_banned()));

create or replace trigger creed_voice_recordings_author before insert or update on public.creed_voice_recordings
  for each row execute function public.guard_author_client('user_id');

-- ── Dateien: privater Bucket, Pfad <user>/<bekenntnis>/<zeit>.<endung>, Abspielen nur über signierte Adressen ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('creed-voices', 'creed-voices', false, 15728640, array['audio/webm','audio/mp4','audio/aac','audio/mpeg','audio/ogg','audio/x-m4a'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "creed-voices lesen" on storage.objects;
create policy "creed-voices lesen" on storage.objects for select to authenticated
  using (bucket_id = 'creed-voices' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "creed-voices hochladen" on storage.objects;
create policy "creed-voices hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'creed-voices' and (storage.foldername(name))[1] = (select auth.uid())::text and (select not public.is_user_banned()));
drop policy if exists "creed-voices löschen" on storage.objects;
create policy "creed-voices löschen" on storage.objects for delete to authenticated
  using (bucket_id = 'creed-voices' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ── Aufräumen (phase149) kennt den neuen Bucket: Dateien ohne Zeile verschwinden nach 7 Tagen ──
do $$
declare d text := pg_get_functiondef('public.unused_storage_files(interval)'::regprocedure);
begin
  if position('''creed-voices''' in d) = 0 then
    execute replace(d, '''community-banners'',', '''community-banners'', ''creed-voices'',');
  end if;
end $$;
