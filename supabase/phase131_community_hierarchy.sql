-- phase131: Hierarchie für Listen (Home-Community-Tab): alle angenommenen Untergruppen,
-- die der Nutzer sehen darf (Child öffentlich oder Mitglied; Parent öffentlich oder Mitglied).
create or replace function public.get_community_hierarchy()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'parent_id', p.id, 'parent_name', p.name,
    'id', c.id, 'name', c.name, 'description', c.description, 'avatar_url', c.avatar_url,
    'is_public', c.is_public, 'join_mode', c.join_mode, 'community_type', c.community_type,
    'member_count', (select count(*) from community_members m where m.community_id = c.id)
  ) order by c.name), '[]'::jsonb)
  from community_links l
  join communities p on p.id = l.parent_id
  join communities c on c.id = l.child_id
  where l.status = 'approved'
    and (c.is_public or exists (select 1 from community_members m where m.community_id = c.id and m.user_id = (select auth.uid())))
    and (p.is_public or exists (select 1 from community_members m where m.community_id = p.id and m.user_id = (select auth.uid())));
$$;
revoke all on function public.get_community_hierarchy() from public, anon;
grant execute on function public.get_community_hierarchy() to authenticated;
