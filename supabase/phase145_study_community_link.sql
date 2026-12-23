-- phase145: Bibelstudium mit einer Community verbinden (auch öffentliche Studien).
-- call_rooms.community_id = verbundene Community, unabhängig von visibility.
-- Idempotent. (Beim Einspielen: alter policy statt drop/create.)

-- 1) Verbinden darf nur, wer das Studium leitet UND Mitglied der Ziel-Community ist.
create or replace function public.study_community_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.community_id is distinct from old.community_id and new.community_id is not null
     and (select auth.uid()) is not null then
    if not (public.is_study_manager(old.id) and public.is_community_member(new.community_id)) then
      raise exception 'not_allowed_to_link_community' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.study_community_guard() from public, anon, authenticated;
create or replace trigger call_rooms_community_guard
  before update of community_id on public.call_rooms
  for each row execute function public.study_community_guard();

-- 2) Community-Admins dürfen fremde ÖFFENTLICHE Studien nur trennen (RPC unten),
--    nicht bearbeiten oder löschen. Für Räume und reine Community-Studien bleibt alles wie bisher.
alter policy "Räume ändern" on public.call_rooms
  using (leader_id = (select auth.uid()) or created_by = (select auth.uid()) or (select auth.uid()) = any (leader_ids)
    or ((not is_study or visibility = 'community') and public.is_community_admin(community_id)))
  with check (leader_id = (select auth.uid()) or created_by = (select auth.uid()) or (select auth.uid()) = any (leader_ids)
    or ((not is_study or visibility = 'community') and public.is_community_admin(community_id)));
alter policy "Räume löschen" on public.call_rooms
  using (created_by = (select auth.uid())
    or ((not is_study or visibility = 'community') and public.is_community_admin(community_id)));

-- 3) Verbindung lösen: Leitung oder Community-Admin. Reine Community-Studien brauchen eine Community.
create or replace function public.unlink_study_community(p_room uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.call_rooms;
begin
  select * into r from public.call_rooms where id = p_room and is_study for update;
  if r.id is null or r.community_id is null then return; end if;
  if not (public.is_study_manager(p_room) or public.is_community_admin(r.community_id)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if r.visibility = 'community' then
    raise exception 'community_only_study';
  end if;
  update public.call_rooms set community_id = null where id = p_room;
end;
$$;
revoke all on function public.unlink_study_community(uuid) from public, anon;
grant execute on function public.unlink_study_community(uuid) to authenticated;

-- 4) Wird die Community gelöscht, bleiben verbundene öffentliche Studien bestehen
--    (der Fremdschlüssel würde sie sonst mitlöschen).
create or replace function public.keep_public_studies_on_community_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.call_rooms set community_id = null
   where community_id = old.id and is_study and visibility <> 'community';
  return old;
end;
$$;
revoke all on function public.keep_public_studies_on_community_delete() from public, anon, authenticated;
create or replace trigger communities_keep_public_studies
  before delete on public.communities
  for each row execute function public.keep_public_studies_on_community_delete();
