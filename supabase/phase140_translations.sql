-- Übersetzungs-Cache + Nutzungs-Log für die Edge Function `translate-text`.
-- Beide Tabellen nur über Service-Role (RLS an, keine Policies).
create table if not exists public.translation_cache (
  hash text primary key,              -- sha256(target + 0x00 + text)
  target text not null,
  source_lang text,
  translated text not null,
  chars int not null default 0,
  hits int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.translation_cache enable row level security;

create table if not exists public.translation_usage (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  chars int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists translation_usage_user_time_idx on public.translation_usage (user_id, created_at desc);
alter table public.translation_usage enable row level security;
