-- phase134: Dokument-Verlauf (wer hat was wann geändert) + letzter Bearbeiter
alter table public.community_documents add column if not exists updated_by uuid references auth.users(id) on delete set null;

create table if not exists public.community_document_activity (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.community_documents(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  action text not null,          -- created | edited | renamed | moved | visibility
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists cda_doc_idx on public.community_document_activity(document_id, created_at desc);
alter table public.community_document_activity enable row level security;
drop policy if exists "Verlauf lesen" on public.community_document_activity;
create policy "Verlauf lesen" on public.community_document_activity for select
  using (public.can_read_document(document_id));

-- Schreib-Änderungen eines Nutzers zusammenfassen (max. 1 Eintrag je 10 Min.), auch vom Office-Server genutzt
create or replace function public.log_document_edit(p_doc uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from public.community_document_activity
    where document_id = p_doc and action = 'edited' and user_id is not distinct from p_user and created_at > now() - interval '10 minutes'
    order by created_at desc limit 1;
  if v is not null then update public.community_document_activity set created_at = now() where id = v;
  else insert into public.community_document_activity(document_id, user_id, action) values (p_doc, p_user, 'edited');
  end if;
end $$;
revoke execute on function public.log_document_edit(uuid, uuid) from public, anon, authenticated;

create or replace function public.log_document_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare uid uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    insert into public.community_document_activity(document_id, user_id, action, detail) values (new.id, new.created_by, 'created', new.title);
    return new;
  end if;
  if uid is null then return new; end if;  -- Office-Server protokolliert selbst
  if new.title is distinct from old.title then
    insert into public.community_document_activity(document_id, user_id, action, detail) values (new.id, uid, 'renamed', old.title || ' → ' || new.title);
  end if;
  if new.folder_id is distinct from old.folder_id then
    insert into public.community_document_activity(document_id, user_id, action) values (new.id, uid, 'moved');
  end if;
  if new.visibility is distinct from old.visibility or new.members_can_edit is distinct from old.members_can_edit then
    insert into public.community_document_activity(document_id, user_id, action) values (new.id, uid, 'visibility');
  end if;
  if new.ydoc_b64 is distinct from old.ydoc_b64 then perform public.log_document_edit(new.id, uid); end if;
  return new;
end $$;
drop trigger if exists cd_activity on public.community_documents;
create trigger cd_activity after insert or update on public.community_documents
  for each row execute function public.log_document_activity();

-- updated_by nur bei Inhalts-/Titeländerung durch einen angemeldeten Nutzer setzen
create or replace function public.touch_community_document() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  if (select auth.uid()) is not null and (new.title is distinct from old.title or new.ydoc_b64 is distinct from old.ydoc_b64) then
    new.updated_by := (select auth.uid());
  elsif (select auth.uid()) is not null then
    new.updated_by := old.updated_by;  -- nicht von Clients setzbar
  end if;
  return new;
end $$;
