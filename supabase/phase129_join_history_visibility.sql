-- phase129: Chatverlauf bei angenommener Beitrittsanfrage wählbar
-- community_members.history_visible_from: NULL = ganzer Verlauf, sonst nur Nachrichten ab diesem Zeitpunkt.
alter table public.community_members add column if not exists history_visible_from timestamptz;

-- Prüfung in SECURITY-DEFINER-Funktion (Policy auf messages darf messages nie direkt abfragen).
create or replace function public.message_visible_to_me(p_conv uuid, p_created timestamptz)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select not exists (
    select 1
    from conversations c
    join community_members cm on cm.community_id = c.community_id
    where c.id = p_conv
      and cm.user_id = auth.uid()
      and cm.history_visible_from is not null
      and p_created < cm.history_visible_from
  );
$$;
grant execute on function public.message_visible_to_me(uuid, timestamptz) to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'messages' and policyname = 'Community history cutoff') then
    create policy "Community history cutoff" on public.messages
      as restrictive for select to authenticated
      using (public.message_visible_to_me(conversation_id, created_at));
  end if;
end $$;

-- Neue Variante mit Verlaufs-Auswahl ('none' | '7d' | '30d' | 'all'), bewusst ohne Default
-- (sonst Überladungs-Mehrdeutigkeit mit der 3-Parameter-Version).
create or replace function public.decide_join_request(p_request_id uuid, p_approve boolean, p_note text, p_history text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req community_join_requests%rowtype;
  v_c communities%rowtype;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 500), '');
  v_from timestamptz := case p_history
    when 'none' then now()
    when '7d' then now() - interval '7 days'
    when '30d' then now() - interval '30 days'
    else null end;
begin
  select * into v_req from community_join_requests where id = p_request_id and status = 'pending';
  if v_req.id is null then raise exception 'Anfrage nicht gefunden oder bereits bearbeitet'; end if;
  if not exists (select 1 from community_members where community_id = v_req.community_id and user_id = auth.uid() and role = 'admin') then
    raise exception 'Nur Admins dürfen Beitrittsanfragen bearbeiten';
  end if;

  update community_join_requests
     set status = case when p_approve then 'approved' else 'declined' end,
         decided_by = auth.uid(), decided_at = now(), decision_note = v_note
   where id = p_request_id;

  select * into v_c from communities where id = v_req.community_id;
  if p_approve then
    insert into community_members (community_id, user_id, role, history_visible_from)
    values (v_req.community_id, v_req.user_id, 'member', v_from) on conflict do nothing;
  end if;

  insert into notifications (user_id, type, title, body, data)
  values (
    v_req.user_id, 'community_join_decision',
    case when p_approve then 'Willkommen in ' || v_c.name || ' 🎉' else 'Deine Anfrage an ' || v_c.name || ' wurde abgelehnt' end,
    coalesce(v_note, case when p_approve then 'Deine Beitrittsanfrage wurde angenommen' else 'Deine Beitrittsanfrage wurde leider abgelehnt' end),
    jsonb_build_object('community_id', v_req.community_id, 'approved', p_approve,
                       'url', case when p_approve then '/community/' || v_req.community_id else '/friends' end)
  );
end;
$$;

-- Alte 3-Parameter-Version delegiert (ganzer Verlauf wie bisher)
create or replace function public.decide_join_request(p_request_id uuid, p_approve boolean, p_note text default null)
returns void
language sql
security definer
set search_path = public
as $$ select public.decide_join_request(p_request_id, p_approve, p_note, 'all'); $$;

-- Chat-Liste: letzte Nachricht/Ungelesen respektiert den Verlaufs-Schnitt
create or replace function public.get_my_conversations()
returns table(id uuid, type text, community_id uuid, activity_id uuid, last_read_at timestamptz, last_message jsonb, other_user jsonb, community jsonb, activity jsonb, unread boolean)
language sql stable security definer
set search_path to 'public'
as $function$
  with my_membership as (
    select conversation_id, last_read_at
    from conversation_members
    where user_id = auth.uid()
  ),
  base as (
    select c.id, c.type, c.community_id, c.activity_id, mm.last_read_at
    from conversations c
    left join my_membership mm on mm.conversation_id = c.id
    where c.type <> 'moderation'
      and (c.id in (select conversation_id from my_membership)
       or (c.type = 'community' and c.community_id in (select get_my_community_ids())))
      and not (
        c.type = 'direct' and exists (
          select 1 from conversation_members bcm
          where bcm.conversation_id = c.id
            and bcm.user_id <> auth.uid()
            and public.is_blocked_pair(bcm.user_id)
        )
      )
  )
  select
    b.id, b.type, b.community_id, b.activity_id, b.last_read_at,
    lm.last_message, ou.other_user, comm.community, act.activity,
    coalesce(
      (lm.last_message ->> 'sender_id') is distinct from auth.uid()::text
      and (lm.last_message ->> 'created_at')::timestamptz > coalesce(b.last_read_at, 'epoch'::timestamptz),
      false
    ) as unread
  from base b
  left join lateral (
    select jsonb_build_object(
      'id', m.id, 'conversation_id', m.conversation_id, 'sender_id', m.sender_id,
      'type', m.type, 'text', m.text, 'is_deleted', m.is_deleted, 'created_at', m.created_at
    ) as last_message
    from messages m
    where m.conversation_id = b.id
      and not public.is_blocked_pair(m.sender_id)
      and public.message_visible_to_me(m.conversation_id, m.created_at)
    order by m.created_at desc
    limit 1
  ) lm on true
  left join lateral (
    select jsonb_build_object(
      'id', p.id, 'username', p.username, 'full_name', p.full_name,
      'is_christian', p.is_christian, 'gender', p.gender, 'avatar_url', p.avatar_url
    ) as other_user
    from conversation_members ocm
    join profiles p on p.id = ocm.user_id
    where ocm.conversation_id = b.id and ocm.user_id <> auth.uid()
    limit 1
  ) ou on b.type = 'direct'
  left join lateral (
    select jsonb_build_object('id', co.id, 'name', co.name) as community
    from communities co where co.id = b.community_id
  ) comm on b.type = 'community'
  left join lateral (
    select jsonb_build_object(
      'id', wa.id, 'title', wa.title, 'activity_emoji', wa.activity_emoji, 'activity_type', wa.activity_type
    ) as activity
    from world_map_activities wa where wa.id = b.activity_id
  ) act on b.type = 'activity';
$function$;

create or replace function public.has_unread_conversations()
returns boolean
language sql stable security definer
set search_path to 'public'
as $function$
  with me as (select auth.uid() as uid),
  convs as (
    select c.id, c.type, mm.last_read_at
    from public.conversations c
    left join public.conversation_members mm on mm.conversation_id = c.id and mm.user_id = (select uid from me)
    where c.type <> 'moderation'
      and (mm.user_id is not null
       or (c.type = 'community' and c.community_id in (select public.get_my_community_ids())))
  )
  select exists (
    select 1
    from convs b
    cross join lateral (
      select m.sender_id, m.created_at
      from public.messages m
      where m.conversation_id = b.id
        and not public.is_blocked_pair(m.sender_id)
        and public.message_visible_to_me(m.conversation_id, m.created_at)
      order by m.created_at desc
      limit 1
    ) lm
    where lm.sender_id is distinct from (select uid from me)
      and lm.created_at > coalesce(b.last_read_at, 'epoch'::timestamptz)
      and not (
        b.type = 'direct' and exists (
          select 1 from public.conversation_members bcm
          where bcm.conversation_id = b.id
            and bcm.user_id <> (select uid from me)
            and public.is_blocked_pair(bcm.user_id)
        )
      )
  );
$function$;
