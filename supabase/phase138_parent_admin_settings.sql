-- phase138: Admins einer Obergruppe dürfen die Einstellungen ihrer Untergruppen ändern (auch ohne Mitgliedschaft).
create or replace function public.is_parent_admin(p_community uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.community_links l
    join public.community_members m on m.community_id = l.parent_id
    where l.child_id = p_community and l.status = 'approved'
      and m.user_id = (select auth.uid()) and m.role = 'admin'
  );
$$;
revoke all on function public.is_parent_admin(uuid) from public, anon;
grant execute on function public.is_parent_admin(uuid) to authenticated;

alter policy "Community bearbeiten" on public.communities
  using (
    exists (select 1 from public.community_members cm
            where cm.community_id = communities.id and cm.user_id = (select auth.uid()) and cm.role = 'admin')
    or public.is_parent_admin(id)
  );

alter policy "Standorte anlegen" on public.community_locations
  with check (public.is_community_admin(community_id) or public.is_parent_admin(community_id));
alter policy "Standorte bearbeiten" on public.community_locations
  using (public.is_community_admin(community_id) or public.is_parent_admin(community_id))
  with check (public.is_community_admin(community_id) or public.is_parent_admin(community_id));
alter policy "Standorte löschen" on public.community_locations
  using (public.is_community_admin(community_id) or public.is_parent_admin(community_id));
