-- Fix: Foto senden im Chat/Community scheiterte. phase96 hat messages_type_check ohne 'photo' neu gesetzt.
alter table public.messages drop constraint if exists messages_type_check;
alter table public.messages add constraint messages_type_check
  check (type = any (array['text','prayer_request','bible_verse','join_request','photo']::text[]));
