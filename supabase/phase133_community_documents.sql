-- Dokumentenbibliothek in Communities (Dez. 2026, phase133, Prototyp)
-- Dateien in privatem Storage-Bucket `community-docs`, Volltextsuche (Postgres, Deutsch) über extrahierten Text,
-- Rechte per RLS pro Ordner/Dokument, Textdokumente = Yjs-Dokument (TipTap) mit Realtime-Broadcast.
-- Pro Community aktivierbar (`documents_enabled`, Standard aus) – Community-Admins schalten es in den Einstellungen ein.
-- Idempotent. Live eingespielt am 14.12.2026 (in Teilen per execute_sql, ohne drop policy – Policies existieren dort bereits).

-- ── Feature-Flag pro Community ─────────────────────────────────
alter table public.communities add column if not exists documents_enabled boolean not null default false;

-- Aktivieren/Deaktivieren dürfen Community-Admins (bestehende Update-Policy auf communities) und App-Admins.
-- Zusätzlich Guard, damit Nicht-Admins (falls die Update-Policy mehr erlaubt) das Flag nicht ändern können.
create or replace function public.guard_documents_enabled() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.documents_enabled is distinct from old.documents_enabled
     and auth.uid() is not null
     and not (public.is_community_admin(old.id) or public.is_app_admin()) then
    new.documents_enabled := old.documents_enabled;
  end if;
  return new;
end $$;
drop trigger if exists communities_guard_documents_enabled on public.communities;
create trigger communities_guard_documents_enabled before update on public.communities
  for each row execute function public.guard_documents_enabled();

-- ── Tabellen ───────────────────────────────────────────────────
create table if not exists public.community_document_folders (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- community = alle Mitglieder, people = nur freigegebene Personen, public = jeder angemeldete Nutzer (später)
  visibility text not null default 'community' check (visibility in ('community','people','public')),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists cdf_community_idx on public.community_document_folders(community_id);
create index if not exists cdf_created_by_idx on public.community_document_folders(created_by);

create table if not exists public.community_documents (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  folder_id uuid references public.community_document_folders(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  kind text not null check (kind in ('file','text')),
  storage_path text,
  mime_type text,
  size_bytes bigint,
  ydoc_b64 text,                       -- Yjs-Zustand (Base64) für kind='text'
  search_text text check (search_text is null or char_length(search_text) <= 300000),
  extract_status text not null default 'none' check (extract_status in ('none','pending','done','empty','failed')),
  visibility text not null default 'inherit' check (visibility in ('inherit','community','people','public')),
  members_can_edit boolean not null default false,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_tsv tsvector generated always as (
    to_tsvector('german', coalesce(title,'') || ' ' || coalesce(search_text,''))
  ) stored
);
create index if not exists cd_community_idx on public.community_documents(community_id);
create index if not exists cd_folder_idx on public.community_documents(folder_id);
create index if not exists cd_created_by_idx on public.community_documents(created_by);
create index if not exists cd_tsv_idx on public.community_documents using gin(search_tsv);

create table if not exists public.community_document_shares (
  id uuid primary key default gen_random_uuid(),
  document_id uuid references public.community_documents(id) on delete cascade,
  folder_id uuid references public.community_document_folders(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  can_edit boolean not null default false,
  created_at timestamptz not null default now(),
  check ((document_id is null) <> (folder_id is null))
);
create unique index if not exists cds_doc_user_idx on public.community_document_shares(document_id, user_id) where document_id is not null;
create unique index if not exists cds_folder_user_idx on public.community_document_shares(folder_id, user_id) where folder_id is not null;
create index if not exists cds_user_idx on public.community_document_shares(user_id);

-- updated_at
create or replace function public.touch_community_document() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists cd_touch on public.community_documents;
create trigger cd_touch before update on public.community_documents
  for each row execute function public.touch_community_document();

-- ── Rechte-Funktionen (SECURITY DEFINER → keine RLS-Rekursion) ──
create or replace function public.safe_uuid(p text) returns uuid
language plpgsql immutable as $$ begin return p::uuid; exception when others then return null; end $$;

create or replace function public.can_read_document(p_doc uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.community_documents d
    left join public.community_document_folders f on f.id = d.folder_id
    where d.id = p_doc and (
      d.created_by = (select auth.uid())
      or public.is_community_admin(d.community_id)
      or case when d.visibility = 'inherit' then coalesce(f.visibility, 'community') else d.visibility end = 'public'
      or (case when d.visibility = 'inherit' then coalesce(f.visibility, 'community') else d.visibility end = 'community'
          and public.is_community_member(d.community_id))
      or exists (select 1 from public.community_document_shares s
                 where s.user_id = (select auth.uid())
                   and (s.document_id = d.id or (d.visibility = 'inherit' and s.folder_id = d.folder_id)))
    )
  );
$$;

create or replace function public.can_edit_document(p_doc uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.community_documents d
    where d.id = p_doc and (
      d.created_by = (select auth.uid())
      or public.is_community_admin(d.community_id)
      or exists (select 1 from public.community_document_shares s
                 where s.user_id = (select auth.uid()) and s.can_edit
                   and (s.document_id = d.id or (d.visibility = 'inherit' and s.folder_id = d.folder_id)))
      or (d.members_can_edit and public.can_read_document(d.id))
    )
  );
$$;

create or replace function public.can_manage_document(p_doc uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.community_documents d
    where d.id = p_doc and (d.created_by = (select auth.uid()) or public.is_community_admin(d.community_id)));
$$;

create or replace function public.can_read_folder(p_folder uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.community_document_folders f
    where f.id = p_folder and (
      f.created_by = (select auth.uid())
      or public.is_community_admin(f.community_id)
      or f.visibility = 'public'
      or (f.visibility = 'community' and public.is_community_member(f.community_id))
      or exists (select 1 from public.community_document_shares s where s.folder_id = f.id and s.user_id = (select auth.uid()))
    ));
$$;

create or replace function public.can_manage_folder(p_folder uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.community_document_folders f
    where f.id = p_folder and (f.created_by = (select auth.uid()) or public.is_community_admin(f.community_id)));
$$;

create or replace function public.documents_enabled_for(p_community uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select documents_enabled from public.communities where id = p_community), false);
$$;

revoke execute on function public.can_read_document(uuid), public.can_edit_document(uuid), public.can_manage_document(uuid),
  public.can_read_folder(uuid), public.can_manage_folder(uuid), public.documents_enabled_for(uuid) from public, anon;
grant execute on function public.can_read_document(uuid), public.can_edit_document(uuid), public.can_manage_document(uuid),
  public.can_read_folder(uuid), public.can_manage_folder(uuid), public.documents_enabled_for(uuid) to authenticated;

-- ── RLS ────────────────────────────────────────────────────────
alter table public.community_document_folders enable row level security;
alter table public.community_documents enable row level security;
alter table public.community_document_shares enable row level security;

drop policy if exists "Ordner lesen" on public.community_document_folders;
-- created_by-Zweig nötig: bei INSERT … RETURNING sieht die STABLE-Funktion die neue Zeile noch nicht
create policy "Ordner lesen" on public.community_document_folders for select
  using (created_by = (select auth.uid()) or public.can_read_folder(id));
drop policy if exists "Ordner anlegen" on public.community_document_folders;
create policy "Ordner anlegen" on public.community_document_folders for insert
  with check (created_by = (select auth.uid()) and public.is_community_member(community_id) and public.documents_enabled_for(community_id));
drop policy if exists "Ordner ändern" on public.community_document_folders;
create policy "Ordner ändern" on public.community_document_folders for update
  using (public.can_manage_folder(id)) with check (public.can_manage_folder(id));
drop policy if exists "Ordner löschen" on public.community_document_folders;
create policy "Ordner löschen" on public.community_document_folders for delete
  using (public.can_manage_folder(id));

drop policy if exists "Dokumente lesen" on public.community_documents;
create policy "Dokumente lesen" on public.community_documents for select
  using (created_by = (select auth.uid()) or public.can_read_document(id));
drop policy if exists "Dokumente anlegen" on public.community_documents;
create policy "Dokumente anlegen" on public.community_documents for insert
  with check (created_by = (select auth.uid()) and public.is_community_member(community_id) and public.documents_enabled_for(community_id)
    and (folder_id is null or exists (select 1 from public.community_document_folders f where f.id = folder_id and f.community_id = community_documents.community_id)));
drop policy if exists "Dokumente ändern" on public.community_documents;
create policy "Dokumente ändern" on public.community_documents for update
  using (public.can_edit_document(id)) with check (public.can_edit_document(id));
drop policy if exists "Dokumente löschen" on public.community_documents;
create policy "Dokumente löschen" on public.community_documents for delete
  using (public.can_manage_document(id));

-- Nur Besitzer/Admin dürfen Sichtbarkeit, Ordner und Titel-Besitz ändern (Bearbeiter dürfen Inhalt/Titel)
create or replace function public.guard_document_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then return new; end if;
  new.community_id := old.community_id; new.created_by := old.created_by; new.kind := old.kind;
  if not public.can_manage_document(old.id) then
    new.visibility := old.visibility; new.members_can_edit := old.members_can_edit;
    new.folder_id := old.folder_id; new.storage_path := old.storage_path;
  end if;
  return new;
end $$;
drop trigger if exists cd_guard_update on public.community_documents;
create trigger cd_guard_update before update on public.community_documents
  for each row execute function public.guard_document_update();

drop policy if exists "Freigaben lesen" on public.community_document_shares;
create policy "Freigaben lesen" on public.community_document_shares for select
  using (user_id = (select auth.uid())
    or (document_id is not null and public.can_manage_document(document_id))
    or (folder_id is not null and public.can_manage_folder(folder_id)));
drop policy if exists "Freigaben anlegen" on public.community_document_shares;
create policy "Freigaben anlegen" on public.community_document_shares for insert
  with check ((document_id is not null and public.can_manage_document(document_id))
    or (folder_id is not null and public.can_manage_folder(folder_id)));
drop policy if exists "Freigaben ändern" on public.community_document_shares;
create policy "Freigaben ändern" on public.community_document_shares for update
  using ((document_id is not null and public.can_manage_document(document_id))
    or (folder_id is not null and public.can_manage_folder(folder_id)));
drop policy if exists "Freigaben löschen" on public.community_document_shares;
create policy "Freigaben löschen" on public.community_document_shares for delete
  using ((document_id is not null and public.can_manage_document(document_id))
    or (folder_id is not null and public.can_manage_folder(folder_id)));

-- Ordner löschen darf Dokumente nie weiter öffnen: erben sie die Sichtbarkeit, wird sie (samt Freigaben) fest ans Dokument geschrieben
create or replace function public.preserve_access_on_folder_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.visibility <> 'community' then
    insert into public.community_document_shares (document_id, user_id, can_edit)
      select d.id, s.user_id, s.can_edit
      from public.community_documents d
      join public.community_document_shares s on s.folder_id = old.id
      where d.folder_id = old.id and d.visibility = 'inherit'
      on conflict do nothing;
    update public.community_documents set visibility = old.visibility
      where folder_id = old.id and visibility = 'inherit';
  end if;
  return old;
end $$;
drop trigger if exists cdf_preserve_access on public.community_document_folders;
create trigger cdf_preserve_access before delete on public.community_document_folders
  for each row execute function public.preserve_access_on_folder_delete();

-- ── Volltextsuche (SECURITY INVOKER → RLS „Dokumente lesen“ greift) ──
create or replace function public.search_community_documents(p_community uuid, p_query text)
returns table (id uuid, title text, snippet text, rank real)
language sql stable security invoker set search_path = public as $$
  with q as (select websearch_to_tsquery('german', p_query) as tsq)
  select d.id, d.title,
         ts_headline('german', coalesce(d.search_text, ''), q.tsq, 'MaxWords=24,MinWords=8,ShortWord=2,MaxFragments=1'),
         ts_rank(d.search_tsv, q.tsq)
  from public.community_documents d, q
  where d.community_id = p_community
    and (d.search_tsv @@ q.tsq or d.title ilike '%' || replace(replace(p_query, '%', ''), '_', '') || '%')
  order by 4 desc, d.updated_at desc
  limit 50;
$$;
grant execute on function public.search_community_documents(uuid, text) to authenticated;

-- ── Storage: privater Bucket, Pfad <community_id>/<document_id>/<datei> ──
insert into storage.buckets (id, name, public, file_size_limit)
values ('community-docs', 'community-docs', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "community-docs lesen" on storage.objects;
create policy "community-docs lesen" on storage.objects for select to authenticated
  using (bucket_id = 'community-docs' and public.can_read_document(public.safe_uuid((storage.foldername(name))[2])));
drop policy if exists "community-docs hochladen" on storage.objects;
create policy "community-docs hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'community-docs'
    and public.is_community_member(public.safe_uuid((storage.foldername(name))[1]))
    and public.documents_enabled_for(public.safe_uuid((storage.foldername(name))[1])));
drop policy if exists "community-docs löschen" on storage.objects;
create policy "community-docs löschen" on storage.objects for delete to authenticated
  using (bucket_id = 'community-docs'
    and (owner_id = (select auth.uid())::text or public.can_manage_document(public.safe_uuid((storage.foldername(name))[2]))));

-- ── Realtime (Yjs-Broadcast, privater Kanal `doc:<id>`): lesen = Leser, senden = Bearbeiter ──
drop policy if exists "doc broadcast empfangen" on realtime.messages;
create policy "doc broadcast empfangen" on realtime.messages for select to authenticated
  using (realtime.topic() like 'doc:%' and public.can_read_document(public.safe_uuid(substr(realtime.topic(), 5))));
drop policy if exists "doc broadcast senden" on realtime.messages;
create policy "doc broadcast senden" on realtime.messages for insert to authenticated
  with check (realtime.topic() like 'doc:%' and public.can_edit_document(public.safe_uuid(substr(realtime.topic(), 5))));
