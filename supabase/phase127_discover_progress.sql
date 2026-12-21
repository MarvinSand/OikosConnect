-- „Entdecke Jesus“: Fortschritt, private Notizen und Entscheidung je Einheit.
-- Eine Zeile pro Nutzer + Weg + Einheit. Nur der Nutzer selbst sieht/ändert sie.
create table if not exists public.discover_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  path text not null check (path in ('entdecke', 'mehr_als_sonntag')),
  unit text not null check (char_length(unit) between 1 and 40),
  note text check (note is null or char_length(note) <= 4000),
  decision text check (decision is null or decision in ('yes', 'not_yet', 'talk')),
  completed_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, path, unit)
);

alter table public.discover_progress enable row level security;

drop policy if exists "discover progress select own" on public.discover_progress;
create policy "discover progress select own" on public.discover_progress
  for select using (user_id = (select auth.uid()));

drop policy if exists "discover progress insert own" on public.discover_progress;
create policy "discover progress insert own" on public.discover_progress
  for insert with check (user_id = (select auth.uid()));

drop policy if exists "discover progress update own" on public.discover_progress;
create policy "discover progress update own" on public.discover_progress
  for update using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "discover progress delete own" on public.discover_progress;
create policy "discover progress delete own" on public.discover_progress
  for delete using (user_id = (select auth.uid()));
