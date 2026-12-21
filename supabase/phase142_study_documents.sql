-- phase142: Dokumentenablage (DMS) pro Bibelstudium
-- Dokumente/Ordner gehören entweder einer Community (community_id) ODER einem Bibelstudium (call_room_id).
-- Studien: "Mitglied" = can_access_call_room(), "Admin" = is_study_manager() (Ersteller/Leiter). Pfad im Bucket: <room_id>/<doc_id>/<datei>.
-- Idempotent, ohne drop policy (alter policy), in Schritten einspielbar.

alter table public.community_documents add column if not exists call_room_id uuid references public.call_rooms(id) on delete cascade;
alter table public.community_document_folders add column if not exists call_room_id uuid references public.call_rooms(id) on delete cascade;
alter table public.community_documents alter column community_id drop not null;
alter table public.community_document_folders alter column community_id drop not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cd_scope_chk') then
    alter table public.community_documents add constraint cd_scope_chk check (num_nonnulls(community_id, call_room_id) = 1);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cdf_scope_chk') then
    alter table public.community_document_folders add constraint cdf_scope_chk check (num_nonnulls(community_id, call_room_id) = 1);
  end if;
end $$;
create index if not exists cd_call_room_idx on public.community_documents(call_room_id);
create index if not exists cdf_call_room_idx on public.community_document_folders(call_room_id);

-- Bereichs-Helfer
create or replace function public.doc_scope_member(p_community uuid, p_room uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p_community is not null then public.is_community_member(p_community)
              when p_room is not null then public.can_access_call_room(p_room) else false end;
$$;
create or replace function public.doc_scope_admin(p_community uuid, p_room uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p_community is not null then public.is_community_admin(p_community)
              when p_room is not null then public.is_study_manager(p_room) else false end;
$$;
revoke execute on function public.doc_scope_member(uuid, uuid), public.doc_scope_admin(uuid, uuid) from public, anon;
grant execute on function public.doc_scope_member(uuid, uuid), public.doc_scope_admin(uuid, uuid) to authenticated;

-- Hochladen/Anlegen in Studien: Leitung immer, übrige Teilnehmende nur bei nicht-öffentlichen Studien (kein Spam in öffentlichen)
create or replace function public.can_add_study_document(p_room uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_room is not null and public.can_access_call_room(p_room)
    and (public.is_study_manager(p_room) or exists (select 1 from public.call_rooms r where r.id = p_room and r.visibility <> 'public'));
$$;
revoke execute on function public.can_add_study_document(uuid) from public, anon;
grant execute on function public.can_add_study_document(uuid) to authenticated;

-- Rechte-Funktionen (gleiche Signatur, jetzt für beide Bereiche)
create or replace function public.can_read_document(p_doc uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.community_documents d
    left join public.community_document_folders f on f.id = d.folder_id
    where d.id = p_doc and (
      d.created_by = (select auth.uid())
      or public.doc_scope_admin(d.community_id, d.call_room_id)
      or case when d.visibility = 'inherit' then coalesce(f.visibility, 'community') else d.visibility end = 'public'
      or (case when d.visibility = 'inherit' then coalesce(f.visibility, 'community') else d.visibility end = 'community'
          and public.doc_scope_member(d.community_id, d.call_room_id))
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
      or public.doc_scope_admin(d.community_id, d.call_room_id)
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
    where d.id = p_doc and (d.created_by = (select auth.uid()) or public.doc_scope_admin(d.community_id, d.call_room_id)));
$$;
create or replace function public.can_read_folder(p_folder uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.community_document_folders f
    where f.id = p_folder and (
      f.created_by = (select auth.uid())
      or public.doc_scope_admin(f.community_id, f.call_room_id)
      or f.visibility = 'public'
      or (f.visibility = 'community' and public.doc_scope_member(f.community_id, f.call_room_id))
      or exists (select 1 from public.community_document_shares s where s.folder_id = f.id and s.user_id = (select auth.uid()))
    ));
$$;
create or replace function public.can_manage_folder(p_folder uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.community_document_folders f
    where f.id = p_folder and (f.created_by = (select auth.uid()) or public.doc_scope_admin(f.community_id, f.call_room_id)));
$$;

create or replace function public.guard_document_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then return new; end if;
  new.community_id := old.community_id; new.call_room_id := old.call_room_id; new.created_by := old.created_by; new.kind := old.kind;
  if not public.can_manage_document(old.id) then
    new.visibility := old.visibility; new.members_can_edit := old.members_can_edit;
    new.folder_id := old.folder_id; new.storage_path := old.storage_path;
  end if;
  return new;
end $$;

-- Suche pro Studie (SECURITY INVOKER → RLS „Dokumente lesen“ greift)
create or replace function public.search_study_documents(p_room uuid, p_query text)
returns table (id uuid, title text, snippet text, rank real)
language sql stable security invoker set search_path = public as $$
  with q as (select websearch_to_tsquery('german', p_query) as tsq)
  select d.id, d.title,
         ts_headline('german', coalesce(d.search_text, ''), q.tsq, 'MaxWords=24,MinWords=8,ShortWord=2,MaxFragments=1'),
         ts_rank(d.search_tsv, q.tsq)
  from public.community_documents d, q
  where d.call_room_id = p_room
    and (d.search_tsv @@ q.tsq or d.title ilike '%' || replace(replace(p_query, '%', ''), '_', '') || '%')
  order by 4 desc, d.updated_at desc
  limit 50;
$$;
grant execute on function public.search_study_documents(uuid, text) to authenticated;

-- Policies: Anlegen für beide Bereiche
alter policy "Ordner anlegen" on public.community_document_folders
  with check (created_by = (select auth.uid()) and (
    (community_id is not null and public.is_community_member(community_id) and public.documents_enabled_for(community_id))
    or public.can_add_study_document(call_room_id)));
alter policy "Dokumente anlegen" on public.community_documents
  with check (created_by = (select auth.uid()) and (
    (community_id is not null and public.is_community_member(community_id) and public.documents_enabled_for(community_id))
    or public.can_add_study_document(call_room_id))
    and (folder_id is null or exists (select 1 from public.community_document_folders f where f.id = folder_id
         and f.community_id is not distinct from community_documents.community_id
         and f.call_room_id is not distinct from community_documents.call_room_id)));

-- Storage: erstes Pfadsegment = Community- ODER Studien-ID
alter policy "community-docs hochladen" on storage.objects
  with check (bucket_id = 'community-docs' and (
    (public.is_community_member(public.safe_uuid((storage.foldername(name))[1])) and public.documents_enabled_for(public.safe_uuid((storage.foldername(name))[1])))
    or public.can_add_study_document(public.safe_uuid((storage.foldername(name))[1]))));
