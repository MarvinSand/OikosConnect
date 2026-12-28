-- Phase 158: Vorlese-Audio für Bekenntnisse
--
-- creeds.audio_path: Datei im Bucket „media“ (<user>/creeds/…) oder, bei offiziellen Bekenntnissen und
-- deren Kopien, eine mit der App ausgelieferte Datei (/audio/…). Sichtbarkeit wie das Bekenntnis selbst.
-- Die Prüfung verhindert, dass jemand die Datei einer anderen Person an ein eigenes Bekenntnis hängt.

alter table public.creeds
  add column if not exists audio_path text,
  add column if not exists audio_duration integer;

alter table public.creeds
  drop constraint if exists creeds_audio_path_check,
  add constraint creeds_audio_path_check check (
    audio_path is null
    or audio_path ~ '^/audio/[A-Za-z0-9._-]+$'
    or (user_id is not null and starts_with(audio_path, user_id::text || '/') and position('..' in audio_path) = 0)
  ),
  drop constraint if exists creeds_audio_duration_check,
  add constraint creeds_audio_duration_check check (audio_duration is null or audio_duration between 0 and 1800);
