-- Server-Cache für Bibeltext-Passagen (bible-api Edge Function), damit das
-- YouVersion-Kontingent (429) nicht von wiederholten Abrufen aufgebraucht wird.
-- Nur Service-Role (RLS an, keine Policies). Ablauf wird in der Function geprüft.
create table if not exists public.bible_passage_cache (
  cache_key text primary key,
  body text not null,
  fetched_at timestamptz not null default now()
);
alter table public.bible_passage_cache enable row level security;
