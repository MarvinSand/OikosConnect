-- Phase 162: Gemeinde im Profil mit einer eigenen Community verknüpfen (Name im Profil wird antippbar). Idempotent.
--
-- `profiles.church_name` bleibt der angezeigte Text (auch für ältere App-Versionen). Die Verknüpfung liegt daneben
-- und gilt nur, solange der Text im Profil noch derselbe ist: Wer ihn (z. B. in einer älteren App) ändert, löst sie
-- damit. Ist „Öffentlich anzeigen“ aus, steht der Text nicht in `profiles` (phase148), die Verknüpfung also auch nicht.

create table if not exists public.profile_church_links (
  user_id      uuid primary key references public.profiles(id) on delete cascade,
  community_id uuid references public.communities(id) on delete cascade,  -- null = Verknüpfung gelöst
  church_name  text not null default ''                                   -- Text im Profil beim Verknüpfen
);
create index if not exists idx_profile_church_links_community on public.profile_church_links (community_id);
alter table public.profile_church_links enable row level security;  -- bewusst ohne Policy: nur die Funktionen unten
revoke all on public.profile_church_links from anon, authenticated;

-- Verknüpfen (nur eigene Communities, keine Regions-Gruppen) oder mit null lösen. Nach dem Speichern des Profils aufrufen.
create or replace function public.set_my_church_community(p_community uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := (select auth.uid());
  v_name text;
begin
  if v_me is null or public.is_user_banned() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_community is not null and not exists (
    select 1 from public.communities c
      join public.community_members m on m.community_id = c.id and m.user_id = v_me
     where c.id = p_community and c.region_key is null
  ) then raise exception 'not a member' using errcode = '42501'; end if;

  select btrim(coalesce(p.church_name, h.vals ->> 'church_name', '')) into v_name
    from public.profiles p left join public.profile_hidden_values h on h.user_id = p.id
   where p.id = v_me;
  insert into public.profile_church_links (user_id, community_id, church_name)
    values (v_me, p_community, coalesce(v_name, ''))
    on conflict (user_id) do update set community_id = excluded.community_id, church_name = excluded.church_name;
end $$;

-- Verknüpfte Community einer Person, sofern man beides sehen darf: Text im Profil sichtbar, Person noch Mitglied,
-- nicht blockiert, Community öffentlich oder man ist selbst Mitglied. Sonst keine Zeile.
create or replace function public.get_church_community(p_user uuid)
returns table (id uuid, name text) language sql stable security definer set search_path = public as $$
  select c.id, c.name
    from public.profile_church_links l
    join public.profiles p on p.id = l.user_id
    left join public.profile_hidden_values h on h.user_id = p.id and p.id = (select auth.uid())
    join public.communities c on c.id = l.community_id
   where l.user_id = p_user
     and l.church_name <> ''
     and lower(btrim(coalesce(p.church_name, h.vals ->> 'church_name'))) = lower(l.church_name)
     and (p.show_church is not false or p.id = (select auth.uid()))
     and not public.is_blocked_pair(p.id)
     and exists (select 1 from public.community_members m where m.community_id = c.id and m.user_id = p.id)
     and (c.is_public or public.is_community_member(c.id));
$$;

revoke execute on function public.set_my_church_community(uuid), public.get_church_community(uuid) from public, anon;
grant execute on function public.set_my_church_community(uuid), public.get_church_community(uuid) to authenticated;
