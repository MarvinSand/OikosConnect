-- Audio-/Videonachrichten im Chat und im Feed (Dez. 2026, phase132)
-- Audio max. 3 Min., Video max. 1 Min. (Client prüft + komprimiert, Bucket begrenzt Dateigröße auf 15 MB).
-- Pfad im Bucket: <user_id>/<…>. Idempotent.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 15728640, array['audio/webm','audio/mp4','audio/aac','audio/mpeg','audio/ogg','audio/x-m4a','video/webm','video/mp4','video/quicktime'])
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "media upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "media delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and owner_id = (select auth.uid())::text);

alter table public.messages
  add column if not exists media_path text,
  add column if not exists media_duration integer;
alter table public.messages drop constraint if exists messages_type_check;
alter table public.messages add constraint messages_type_check
  check (type = any (array['text','prayer_request','bible_verse','join_request','photo','audio','video']::text[]));
alter table public.messages drop constraint if exists messages_media_duration_check;
alter table public.messages add constraint messages_media_duration_check
  check (media_duration is null or (media_duration between 0 and 181));

alter table public.feed_posts
  add column if not exists media_url text,
  add column if not exists media_type text,
  add column if not exists media_duration integer;
alter table public.feed_posts drop constraint if exists feed_posts_media_type_check;
alter table public.feed_posts add constraint feed_posts_media_type_check
  check (media_type is null or media_type in ('audio','video'));
