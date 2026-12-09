-- Gemeinsame Geschwister (akzeptierte Verbindungen) zwischen mir und einem anderen Profil.
-- Die friendships-RLS zeigt nur eigene Zeilen, daher SECURITY DEFINER.
create or replace function public.get_mutual_connections(p_user uuid)
returns table (id uuid, username text, full_name text, avatar_url text, is_christian boolean)
language sql
stable
security definer
set search_path = public
as $$
  with me as (select (select auth.uid()) as uid),
  mine as (
    select case when f.requester_id = me.uid then f.addressee_id else f.requester_id end as fid
    from friendships f, me
    where f.status = 'accepted' and (f.requester_id = me.uid or f.addressee_id = me.uid)
  ),
  theirs as (
    select case when f.requester_id = p_user then f.addressee_id else f.requester_id end as fid
    from friendships f
    where f.status = 'accepted' and (f.requester_id = p_user or f.addressee_id = p_user)
  )
  select p.id, p.username, p.full_name, p.avatar_url, p.is_christian
  from profiles p
  where p.id in (select fid from mine intersect select fid from theirs)
    and not public.is_blocked_pair(p.id)
  order by (p.avatar_url is not null and p.avatar_url <> '') desc,
           lower(coalesce(nullif(trim(p.full_name), ''), p.username, ''))
$$;

revoke execute on function public.get_mutual_connections(uuid) from public, anon;
grant execute on function public.get_mutual_connections(uuid) to authenticated;
