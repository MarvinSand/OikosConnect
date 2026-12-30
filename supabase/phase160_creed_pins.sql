-- Phase 160: Bekenntnisse anpinnen (Übernehmen ohne Änderung), freiwillig „wer bekennt mit“,
-- Audio wandert bei Kopien offizieller Bekenntnisse immer mit. Idempotent.

-- Angepinnt = Verweis auf das Original statt Kopie. Nur für einen selbst sichtbar.
create table if not exists public.creed_pins (
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  creed_id   uuid not null references public.creeds(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, creed_id)
);
create index if not exists idx_creed_pins_creed_id on public.creed_pins (creed_id);
alter table public.creed_pins enable row level security;
revoke all on public.creed_pins from anon;

drop policy if exists "Read own creed pins" on public.creed_pins;
create policy "Read own creed pins" on public.creed_pins for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "Insert own creed pins" on public.creed_pins;
create policy "Insert own creed pins" on public.creed_pins for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (select 1 from public.creeds c where c.id = creed_pins.creed_id));
drop policy if exists "Delete own creed pins" on public.creed_pins;
create policy "Delete own creed pins" on public.creed_pins for delete to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists "banned_cannot_insert" on public.creed_pins;
create policy "banned_cannot_insert" on public.creed_pins as restrictive for insert to authenticated
  with check ((select not public.is_user_banned()));

-- „Andere dürfen sehen, dass ich es bekenne“: aus, bis die Person es selbst einschaltet.
alter table public.creed_confessions add column if not exists show_public boolean not null default false;
create index if not exists idx_creed_confessions_shown on public.creed_confessions (creed_id) where show_public;

drop policy if exists "Read shown creed confessions" on public.creed_confessions;
create policy "Read shown creed confessions" on public.creed_confessions for select to authenticated
  using (show_public and count > 0 and exists (select 1 from public.creeds c where c.id = creed_confessions.creed_id));
drop policy if exists "Hide blocked users" on public.creed_confessions;
create policy "Hide blocked users" on public.creed_confessions as restrictive for select to authenticated
  using (not public.is_blocked_pair(user_id));

-- „N× übernommen“ zählt Kopien und Angepinnte, jede Person einmal.
create or replace function public.creeds_recount_adoptions(p_ids uuid[])
returns void language sql security definer set search_path = public as $$
  update public.creeds c set adoption_count = (
    select count(distinct x.u) from (
      select k.user_id as u from public.creeds k where k.source_creed_id = c.id
      union all
      select p.user_id from public.creed_pins p where p.creed_id = c.id
    ) x where x.u is distinct from c.user_id
  ) where c.id = any(p_ids);
$$;
revoke execute on function public.creeds_recount_adoptions(uuid[]) from public, anon, authenticated;

create or replace function public.creeds_update_adoption_count()
returns trigger language plpgsql security definer set search_path = public as $$
declare ids uuid[] := '{}';
begin
  if tg_op in ('INSERT','UPDATE') and new.source_creed_id is not null then ids := ids || new.source_creed_id; end if;
  if tg_op in ('DELETE','UPDATE') and old.source_creed_id is not null then ids := ids || old.source_creed_id; end if;
  if array_length(ids,1) > 0 then perform public.creeds_recount_adoptions(ids); end if;
  return null;
end $$;

create or replace function public.creed_pins_update_adoption_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then perform public.creeds_recount_adoptions(array[old.creed_id]);
  else perform public.creeds_recount_adoptions(array[new.creed_id]); end if;
  return null;
end $$;
revoke execute on function public.creed_pins_update_adoption_count() from public, anon, authenticated;

create or replace trigger creed_pins_adoption_count_trg after insert or delete on public.creed_pins
  for each row execute function public.creed_pins_update_adoption_count();

-- Kopien offizieller Bekenntnisse bekommen deren Audio immer mit (auch aus älteren App-Versionen).
-- Eigene Aufnahmen anderer bleiben beim Original (creeds_audio_path_check).
create or replace function public.creeds_resolve_root()
returns trigger language plpgsql set search_path = public as $$
declare root uuid;
begin
  if new.source_creed_id is not null then
    select source_creed_id into root from public.creeds where id = new.source_creed_id;
    if root is not null then new.source_creed_id := root; end if;
    if new.audio_path is null then
      select s.audio_path, s.audio_duration into new.audio_path, new.audio_duration
        from public.creeds s where s.id = new.source_creed_id and s.audio_path like '/audio/%';
    end if;
  end if;
  return new;
end $$;

-- Bestand: ältere Kopien bekommen das Audio nachträglich.
update public.creeds k set audio_path = s.audio_path, audio_duration = s.audio_duration
  from public.creeds s
  where k.source_creed_id = s.id and k.audio_path is null and s.audio_path like '/audio/%';
