-- Phase 164: Eigene Notizen zu einem Gebet. Sieht nur, wer sie geschrieben hat. Idempotent.
-- Eine Notiz je Person und Gebet. Löscht jemand das Gebet, bleibt die Notiz ohne Bezug erhalten.
create table if not exists public.prayer_private_notes (
  id                         uuid primary key default gen_random_uuid(),
  user_id                    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  prayer_request_id          uuid references public.prayer_requests(id) on delete set null,
  personal_prayer_request_id uuid references public.personal_prayer_requests(id) on delete set null,
  text                       text not null check (char_length(text) between 1 and 4000),
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  constraint prayer_private_notes_one_prayer check (num_nonnulls(prayer_request_id, personal_prayer_request_id) <= 1)
);
create unique index if not exists prayer_private_notes_oikos_uq on public.prayer_private_notes (user_id, prayer_request_id) where prayer_request_id is not null;
create unique index if not exists prayer_private_notes_personal_uq on public.prayer_private_notes (user_id, personal_prayer_request_id) where personal_prayer_request_id is not null;
create index if not exists idx_prayer_private_notes_oikos on public.prayer_private_notes (prayer_request_id);
create index if not exists idx_prayer_private_notes_personal on public.prayer_private_notes (personal_prayer_request_id);

alter table public.prayer_private_notes enable row level security;
revoke all on public.prayer_private_notes from anon;
-- Ändern lässt sich nur der Text, nie die Person oder das Gebet
revoke update on public.prayer_private_notes from authenticated;
grant update (text, updated_at) on public.prayer_private_notes to authenticated;

drop policy if exists "Own private prayer notes" on public.prayer_private_notes;
create policy "Own private prayer notes" on public.prayer_private_notes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- Nur zu Gebeten, die man sehen darf (die RLS der Gebete entscheidet)
drop policy if exists "Only visible prayers" on public.prayer_private_notes;
create policy "Only visible prayers" on public.prayer_private_notes as restrictive for insert to authenticated
  with check (
    (prayer_request_id is not null and exists (select 1 from public.prayer_requests p where p.id = prayer_private_notes.prayer_request_id))
    or (personal_prayer_request_id is not null and exists (select 1 from public.personal_prayer_requests p where p.id = prayer_private_notes.personal_prayer_request_id)));
drop policy if exists "banned_cannot_insert" on public.prayer_private_notes;
create policy "banned_cannot_insert" on public.prayer_private_notes as restrictive for insert to authenticated
  with check ((select not public.is_user_banned()));

create or replace trigger prayer_private_notes_author before insert or update on public.prayer_private_notes
  for each row execute function public.guard_author_client('user_id');
