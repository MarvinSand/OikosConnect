-- phase146: Zahlen in der Navigationsleiste + eine gemeinsame Chat-Liste
-- Abwärtskompatibel: get_my_conversations() behält ihre Spalten, nur die jsonb-Felder
-- bekommen zusätzliche Schlüssel (Bilder, Absendername, Zahl der ungelesenen Nachrichten).

create or replace function public.get_my_conversations()
 returns table(id uuid, type text, community_id uuid, activity_id uuid, last_read_at timestamp with time zone, last_message jsonb, other_user jsonb, community jsonb, activity jsonb, unread boolean)
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with my_membership as (
    select conversation_id, last_read_at from conversation_members where user_id = auth.uid()
  ),
  base as (
    select c.id, c.type, c.community_id, c.activity_id, mm.last_read_at
    from conversations c
    left join my_membership mm on mm.conversation_id = c.id
    where c.type not in ('moderation', 'study')
      and (c.id in (select conversation_id from my_membership)
       or (c.type = 'community' and c.community_id in (select get_my_community_ids())))
      and not (
        c.type = 'direct' and exists (
          select 1 from conversation_members bcm
          where bcm.conversation_id = c.id and bcm.user_id <> auth.uid()
            and public.is_blocked_pair(bcm.user_id)
        )
      )
  )
  select
    b.id, b.type, b.community_id, b.activity_id, b.last_read_at,
    lm.last_message || jsonb_build_object('unread_count', coalesce(uc.n, 0)),
    ou.other_user, comm.community, act.activity,
    coalesce(
      (lm.last_message ->> 'sender_id') is distinct from auth.uid()::text
      and (lm.last_message ->> 'created_at')::timestamptz > coalesce(b.last_read_at, 'epoch'::timestamptz),
      false
    ) as unread
  from base b
  left join lateral (
    select jsonb_build_object(
      'id', m.id, 'conversation_id', m.conversation_id, 'sender_id', m.sender_id,
      'type', m.type, 'text', m.text, 'is_deleted', m.is_deleted, 'created_at', m.created_at,
      'file_name', m.file_name,
      'sender_name', (select coalesce(nullif(sp.full_name, ''), sp.username) from profiles sp where sp.id = m.sender_id)
    ) as last_message
    from messages m
    where m.conversation_id = b.id
      and not public.is_blocked_pair(m.sender_id)
      and public.message_visible_to_me(m.conversation_id, m.created_at)
    order by m.created_at desc limit 1
  ) lm on true
  -- Ungelesene fremde Nachrichten, bei 100 gedeckelt (Anzeige „99+“)
  left join lateral (
    select count(*)::int as n from (
      select 1 from messages m
      where m.conversation_id = b.id
        and m.created_at > coalesce(b.last_read_at, 'epoch'::timestamptz)
        and m.sender_id is distinct from auth.uid()
        and not public.is_blocked_pair(m.sender_id)
        and public.message_visible_to_me(m.conversation_id, m.created_at)
      limit 100
    ) x
  ) uc on true
  left join lateral (
    select jsonb_build_object(
      'id', p.id, 'username', p.username, 'full_name', p.full_name,
      'is_christian', p.is_christian, 'gender', p.gender, 'avatar_url', p.avatar_url
    ) as other_user
    from conversation_members ocm join profiles p on p.id = ocm.user_id
    where ocm.conversation_id = b.id and ocm.user_id <> auth.uid() limit 1
  ) ou on b.type = 'direct'
  left join lateral (
    select jsonb_build_object('id', co.id, 'name', co.name, 'avatar_url', co.avatar_url, 'community_type', co.community_type) as community
    from communities co where co.id = b.community_id
  ) comm on b.type = 'community'
  left join lateral (
    select jsonb_build_object(
      'id', wa.id, 'title', wa.title, 'activity_emoji', wa.activity_emoji, 'activity_type', wa.activity_type,
      'avatar_url', wa.avatar_url
    ) as activity
    from world_map_activities wa where wa.id = b.activity_id
  ) act on b.type = 'activity';
$function$;

-- Zahl der Unterhaltungen mit ungelesener letzter Nachricht (gleiche Regeln wie die Chat-Liste,
-- also ohne Studien- und Moderations-Chats, die dort nicht stehen).
create or replace function public.get_unread_conversation_count()
 returns integer
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  with me as (select auth.uid() as uid),
  convs as (
    select c.id, c.type, mm.last_read_at
    from public.conversations c
    left join public.conversation_members mm on mm.conversation_id = c.id and mm.user_id = (select uid from me)
    where c.type not in ('moderation', 'study')
      and (mm.user_id is not null
       or (c.type = 'community' and c.community_id in (select public.get_my_community_ids())))
  )
  select count(*)::int
  from convs b
  cross join lateral (
    select m.sender_id, m.created_at from public.messages m
    where m.conversation_id = b.id
      and not public.is_blocked_pair(m.sender_id)
      and public.message_visible_to_me(m.conversation_id, m.created_at)
    order by m.created_at desc limit 1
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
    );
$function$;

-- Alle Zahlen der Navigation in EINEM Request. SECURITY INVOKER: die RLS der Tabellen
-- entscheidet, was der Nutzer sieht. p_seen = {"feed": "<Zeitpunkt>", …} (zuletzt gesehen).
create or replace function public.get_nav_counts(p_seen jsonb default '{}'::jsonb)
 returns jsonb
 language sql
 stable security invoker
 set search_path to 'public'
as $function$
  select jsonb_build_object(
    'highlights', (select count(*) from jsonb_array_elements(public.get_home_highlights()) h
      where (h ->> 'created_at')::timestamptz > coalesce((p_seen ->> 'highlights')::timestamptz, now())),
    'feed', (select count(*) from feed_posts p
      where p.created_at > coalesce((p_seen ->> 'feed')::timestamptz, now())
        and p.author_id <> (select auth.uid()) and p.moderation_hidden_at is null),
    'prayers', (select count(*) from personal_prayer_requests r
      where r.created_at > coalesce((p_seen ->> 'prayers')::timestamptz, now())
        and r.owner_id <> (select auth.uid()) and r.visibility = 'public' and r.moderation_hidden_at is null),
    'events', (select count(*) from world_map_activities a
      where a.created_at > coalesce((p_seen ->> 'events')::timestamptz, now())
        and a.author_id <> (select auth.uid()) and (a.expires_at is null or a.expires_at > now())),
    'studies', (select count(*) from call_rooms c
      where c.is_study and c.created_at > coalesce((p_seen ->> 'studies')::timestamptz, now())
        and c.created_by <> (select auth.uid())),
    'requests', (select count(*) from friendships f
      where f.addressee_id = (select auth.uid()) and f.status = 'pending'
        and not public.is_blocked_pair(f.requester_id)),
    'chats', public.get_unread_conversation_count()
  );
$function$;

revoke execute on function public.get_unread_conversation_count() from public, anon;
grant execute on function public.get_unread_conversation_count() to authenticated, service_role;
revoke execute on function public.get_nav_counts(jsonb) from public, anon;
grant execute on function public.get_nav_counts(jsonb) to authenticated, service_role;
