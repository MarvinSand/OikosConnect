-- Phase 137: Bekenntnisse - "X-mal übernommen" + Kopien nicht öffentlich listen
-- Kopien sind creeds mit source_creed_id (wird beim Übernehmen schon gesetzt).
-- Neu: creeds.adoption_count (Anzahl verschiedener Nutzer mit einer Kopie), per Trigger gepflegt;
-- Kopien einer Kopie zeigen immer auf das Original (Wurzel).

alter table public.creeds add column if not exists adoption_count integer not null default 0;
create index if not exists idx_creeds_source_creed_id on public.creeds (source_creed_id) where source_creed_id is not null;

create or replace function public.creeds_resolve_root()
returns trigger language plpgsql as $$
declare root uuid;
begin
  if new.source_creed_id is not null then
    select source_creed_id into root from public.creeds where id = new.source_creed_id;
    if root is not null then new.source_creed_id := root; end if;
  end if;
  return new;
end $$;

create or replace function public.creeds_update_adoption_count()
returns trigger language plpgsql security definer set search_path = public as $$
declare ids uuid[] := '{}';
begin
  if tg_op in ('INSERT','UPDATE') and new.source_creed_id is not null then ids := ids || new.source_creed_id; end if;
  if tg_op in ('DELETE','UPDATE') and old.source_creed_id is not null then ids := ids || old.source_creed_id; end if;
  if array_length(ids,1) > 0 then
    update public.creeds c set adoption_count = (
      select count(distinct k.user_id) from public.creeds k
      where k.source_creed_id = c.id and k.user_id is distinct from c.user_id
    ) where c.id = any(ids);
  end if;
  return null;
end $$;

drop trigger if exists creeds_resolve_root_trg on public.creeds;
create trigger creeds_resolve_root_trg before insert on public.creeds
  for each row execute function public.creeds_resolve_root();

drop trigger if exists creeds_adoption_count_trg on public.creeds;
create trigger creeds_adoption_count_trg after insert or update of source_creed_id or delete on public.creeds
  for each row execute function public.creeds_update_adoption_count();

-- Bestand: Kopien auf das Original umbiegen, dann Zähler berechnen
update public.creeds k set source_creed_id = s.source_creed_id
  from public.creeds s where k.source_creed_id = s.id and s.source_creed_id is not null;

update public.creeds c set adoption_count = (
  select count(distinct k.user_id) from public.creeds k
  where k.source_creed_id = c.id and k.user_id is distinct from c.user_id
);
