-- phase130: Untergruppen (Unter-Communities).
-- Admin einer Community fragt bei einer anderen an, als Untergruppe angezeigt zu werden.
-- Max. 2 Ebenen (Netzwerk -> Hausgemeinde), eine Community hat höchstens eine obere Community.

create table if not exists public.community_links (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.communities(id) on delete cascade,
  child_id uuid not null references public.communities(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  requested_by uuid not null references auth.users(id) on delete cascade,
  decided_by uuid references auth.users(id) on delete set null,
  members_merged boolean not null default false,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (parent_id <> child_id)
);
alter table public.community_links add column if not exists direction text not null default 'request' check (direction in ('request','invite'));
create unique index if not exists community_links_pair_uq on public.community_links(parent_id, child_id);
-- höchstens ein offener/angenommener Elternteil je Child
create unique index if not exists community_links_one_parent_uq on public.community_links(child_id) where status in ('pending','approved');
create index if not exists community_links_parent_idx on public.community_links(parent_id);
create index if not exists community_links_requested_by_idx on public.community_links(requested_by);

alter table public.community_links enable row level security;

create or replace function public.is_community_admin_of(p_community uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from community_members where community_id = p_community and user_id = (select auth.uid()) and role = 'admin');
$$;

-- Schreiben nur über RPCs; lesen dürfen die Admins beider Seiten.
drop policy if exists "Link admins read" on public.community_links;
create policy "Link admins read" on public.community_links for select to authenticated
  using (public.is_community_admin_of(parent_id) or public.is_community_admin_of(child_id));

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type = any (array[
    'oikos_entry', 'prayer_log', 'prayer_shared', 'community_invite',
    'connection_request', 'connection_accepted', 'friend_request',
    'friend_accepted', 'community_event', 'birthday', 'feed_post',
    'prayer_reminder', 'sibling_requests_reminder', 'weekly_digest',
    'bible_note_comment', 'message',
    'community_join_request', 'community_join_decision',
    'community_question', 'community_answer', 'study_reminder', 'feedback_reply',
    'community_link_request', 'community_link_decision'
  ]::text[]));

-- Anfrage: Admin des Childs fragt beim Parent an
create or replace function public.request_community_link(p_child uuid, p_parent uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_child communities%rowtype; v_parent communities%rowtype;
begin
  if not public.is_community_admin_of(p_child) then raise exception 'Nur Admins der Community dürfen anfragen'; end if;
  if p_child = p_parent then raise exception 'Ungültige Auswahl'; end if;
  select * into v_parent from communities where id = p_parent and is_public;
  if v_parent.id is null then raise exception 'Community nicht gefunden'; end if;
  select * into v_child from communities where id = p_child;
  if exists (select 1 from community_links where child_id = p_child and status in ('pending','approved')) then
    raise exception 'Diese Community hat bereits eine obere Community oder eine offene Anfrage';
  end if;
  if exists (select 1 from community_links where child_id = p_parent and status = 'approved') then
    raise exception 'Die gewählte Community ist selbst eine Untergruppe';
  end if;
  if exists (select 1 from community_links where parent_id = p_child and status = 'approved') then
    raise exception 'Diese Community hat selbst Untergruppen';
  end if;
  delete from community_links where parent_id = p_parent and child_id = p_child and status = 'declined';
  insert into community_links (parent_id, child_id, requested_by) values (p_parent, p_child, auth.uid()) returning id into v_id;
  insert into notifications (user_id, type, title, body, data)
  select cm.user_id, 'community_link_request', v_child.name || ' möchte Untergruppe von ' || v_parent.name || ' sein',
         'Du kannst die Anfrage annehmen und dabei die Mitglieder übernehmen.',
         jsonb_build_object('community_id', p_parent, 'url', '/community/' || p_parent || '?tab=groups')
  from community_members cm where cm.community_id = p_parent and cm.role = 'admin' and cm.user_id <> auth.uid();
  return v_id;
end $$;

-- Entscheidung durch Admin des Parents, optional Mitglieder übernehmen
create or replace function public.decide_community_link(p_id uuid, p_approve boolean, p_merge_members boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare v_l community_links%rowtype; v_parent communities%rowtype; v_child communities%rowtype;
begin
  select * into v_l from community_links where id = p_id and status = 'pending';
  if v_l.id is null then raise exception 'Anfrage nicht gefunden oder bereits bearbeitet'; end if;
  -- Anfrage (request): Admin der oberen Community entscheidet; Einladung (invite): Admin der eingeladenen Community
  if v_l.direction = 'request' and not public.is_community_admin_of(v_l.parent_id) then raise exception 'Nur Admins der oberen Community dürfen entscheiden'; end if;
  if v_l.direction = 'invite' and not public.is_community_admin_of(v_l.child_id) then raise exception 'Nur Admins der eingeladenen Community dürfen entscheiden'; end if;
  select * into v_parent from communities where id = v_l.parent_id;
  select * into v_child from communities where id = v_l.child_id;
  update community_links set status = case when p_approve then 'approved' else 'declined' end,
    decided_by = auth.uid(), decided_at = now(), members_merged = (p_approve and p_merge_members) where id = p_id;
  if p_approve and p_merge_members then
    insert into community_members (community_id, user_id, role)
    select v_l.parent_id, cm.user_id, 'member' from community_members cm where cm.community_id = v_l.child_id
    on conflict do nothing;
  end if;
  -- Gegenseite benachrichtigen (bei Anfrage die Admins des Childs, bei Einladung die Admins des Parents)
  insert into notifications (user_id, type, title, body, data)
  select cm.user_id, 'community_link_decision',
    case when p_approve then v_child.name || ' ist jetzt Untergruppe von ' || v_parent.name
         when v_l.direction = 'request' then 'Anfrage an ' || v_parent.name || ' abgelehnt'
         else v_child.name || ' hat die Einladung abgelehnt' end,
    case when p_approve and p_merge_members then 'Die Mitglieder wurden in die obere Community übernommen.' else null end,
    jsonb_build_object('community_id', case when v_l.direction = 'request' then v_l.child_id else v_l.parent_id end, 'approved', p_approve,
      'url', '/community/' || case when v_l.direction = 'request' then v_l.child_id else v_l.parent_id end)
  from community_members cm
  where cm.community_id = case when v_l.direction = 'request' then v_l.child_id else v_l.parent_id end and cm.role = 'admin';
end $$;

-- Anfrage zurückziehen / Verbindung lösen (Admin einer der beiden Seiten)
create or replace function public.remove_community_link(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_l community_links%rowtype;
begin
  select * into v_l from community_links where id = p_id;
  if v_l.id is null then return; end if;
  if not (public.is_community_admin_of(v_l.parent_id) or public.is_community_admin_of(v_l.child_id)) then
    raise exception 'Keine Berechtigung';
  end if;
  delete from community_links where id = p_id;
end $$;

-- Anzeige: obere Community + Untergruppen (nur öffentliche oder eigene) + offene Anfragen für Admins
create or replace function public.get_community_links(p_community uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_admin boolean; v_res jsonb;
begin
  v_admin := public.is_community_admin_of(p_community);
  select jsonb_build_object(
    'parent', (select jsonb_build_object('link_id', l.id, 'id', c.id, 'name', c.name, 'avatar_url', c.avatar_url, 'status', l.status, 'direction', l.direction)
               from community_links l join communities c on c.id = l.parent_id
               where l.child_id = p_community and (l.status = 'approved' or (v_admin and l.status = 'pending'))
                 and (c.is_public or exists (select 1 from community_members m where m.community_id = c.id and m.user_id = v_uid))
               limit 1),
    'children', coalesce((select jsonb_agg(jsonb_build_object('link_id', l.id, 'id', c.id, 'name', c.name, 'avatar_url', c.avatar_url,
                  'community_type', c.community_type, 'is_public', c.is_public,
                  'member_count', (select count(*) from community_members m where m.community_id = c.id)) order by c.name)
               from community_links l join communities c on c.id = l.child_id
               where l.parent_id = p_community and l.status = 'approved'
                 and (c.is_public or exists (select 1 from community_members m where m.community_id = c.id and m.user_id = v_uid))), '[]'::jsonb),
    'pending', case when v_admin then coalesce((select jsonb_agg(jsonb_build_object('link_id', l.id, 'direction', l.direction, 'id', c.id, 'name', c.name, 'avatar_url', c.avatar_url,
                  'member_count', (select count(*) from community_members m where m.community_id = c.id)) order by l.created_at)
               from community_links l join communities c on c.id = l.child_id
               where l.parent_id = p_community and l.status = 'pending'), '[]'::jsonb) else '[]'::jsonb end
  ) into v_res;
  return v_res;
end $$;

-- Einladung: Admin der oberen Community lädt eine (öffentliche) andere Community ein
create or replace function public.invite_community_link(p_parent uuid, p_child uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_parent communities%rowtype;
begin
  if not public.is_community_admin_of(p_parent) then raise exception 'Nur Admins der Community dürfen einladen'; end if;
  if p_child = p_parent then raise exception 'Ungültige Auswahl'; end if;
  if not exists (select 1 from communities where id = p_child and is_public) then raise exception 'Community nicht gefunden'; end if;
  select * into v_parent from communities where id = p_parent;
  if exists (select 1 from community_links where child_id = p_child and status in ('pending','approved')) then
    raise exception 'Diese Community hat bereits eine obere Community oder eine offene Anfrage';
  end if;
  if exists (select 1 from community_links where child_id = p_parent and status = 'approved') then
    raise exception 'Diese Community ist selbst eine Untergruppe';
  end if;
  if exists (select 1 from community_links where parent_id = p_child and status = 'approved') then
    raise exception 'Die eingeladene Community hat selbst Untergruppen';
  end if;
  delete from community_links where parent_id = p_parent and child_id = p_child and status = 'declined';
  insert into community_links (parent_id, child_id, requested_by, direction) values (p_parent, p_child, auth.uid(), 'invite') returning id into v_id;
  insert into notifications (user_id, type, title, body, data)
  select cm.user_id, 'community_link_request', v_parent.name || ' lädt euch als Untergruppe ein',
         'Du kannst die Einladung annehmen und dabei die Mitglieder übernehmen.',
         jsonb_build_object('community_id', p_child, 'url', '/community/' || p_child || '?tab=groups')
  from community_members cm where cm.community_id = p_child and cm.role = 'admin' and cm.user_id <> auth.uid();
  return v_id;
end $$;

-- Eigene Untergruppe: Admin beider Communities (z. B. frisch erstellte Untergruppe) verknüpft ohne Rückfrage
create or replace function public.add_subcommunity(p_parent uuid, p_child uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not (public.is_community_admin_of(p_parent) and public.is_community_admin_of(p_child)) then
    raise exception 'Du musst Admin beider Communities sein';
  end if;
  if p_child = p_parent then raise exception 'Ungültige Auswahl'; end if;
  if exists (select 1 from community_links where child_id = p_child and status in ('pending','approved'))
     or exists (select 1 from community_links where child_id = p_parent and status = 'approved')
     or exists (select 1 from community_links where parent_id = p_child and status = 'approved') then
    raise exception 'Verknüpfung nicht möglich';
  end if;
  insert into community_links (parent_id, child_id, requested_by, status, decided_by, decided_at)
  values (p_parent, p_child, auth.uid(), 'approved', auth.uid(), now()) returning id into v_id;
  return v_id;
end $$;

revoke all on function public.invite_community_link(uuid, uuid), public.add_subcommunity(uuid, uuid) from public, anon;
grant execute on function public.invite_community_link(uuid, uuid), public.add_subcommunity(uuid, uuid) to authenticated;

revoke all on function public.request_community_link(uuid, uuid), public.decide_community_link(uuid, boolean, boolean),
  public.remove_community_link(uuid), public.get_community_links(uuid) from public, anon;
grant execute on function public.request_community_link(uuid, uuid), public.decide_community_link(uuid, boolean, boolean),
  public.remove_community_link(uuid), public.get_community_links(uuid) to authenticated;
