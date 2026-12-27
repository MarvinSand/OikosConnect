-- Phase 147: Sicherheits-Check, Teil 2
--
-- Gefunden mit Wegwerf-Nutzern (alles zurückgerollt), Tests in supabase/tests/security_regression_2.sql.
-- Grundsatz: Installierte Store-Apps enthalten alten Client-Code. Deshalb nur engere Zeilen-Regeln, Schutz-Trigger
-- und maskierte Felder in Funktionen; keine Spalten-Rechte entzogen und keine Bild-Ordner auf privat gestellt.
-- Live eingespielt am 27.12.2026 (in Schritten per execute_sql). Idempotent.

-- 1) Karten: Blockierte sehen nichts mehr, fehlende Listen zählen als leer
create or replace function public.is_map_visible_to(p_map_id uuid, p_viewer_id uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select case
    when m.user_id = p_viewer_id then true
    when m.visibility = 'private' then false
    when public._blocked_between(m.user_id, p_viewer_id) then false
    when m.visibility = 'public' then true
    when m.visibility = 'all_siblings' then public._are_siblings(m.user_id, p_viewer_id)
    when m.visibility = 'specific_include' then p_viewer_id = any (coalesce(m.visibility_user_ids, '{}'::uuid[]))
    when m.visibility = 'specific_exclude' then
      public._are_siblings(m.user_id, p_viewer_id)
      and not (p_viewer_id = any (coalesce(m.visibility_user_ids, '{}'::uuid[])))
    when m.visibility = 'community' then exists (
      select 1 from community_members cm
      where cm.community_id = m.visibility_community_id and cm.user_id = p_viewer_id
    )
    else false
  end
  from oikos_maps m
  where m.id = p_map_id;
$function$;

-- Läuft bewusst mit den Rechten des Aufrufers: „Person oder ein Anliegen für sie ist für mich sichtbar“
create or replace function public.can_add_prayer_for_person(p_person uuid)
 returns boolean
 language sql
 stable
 set search_path to 'public'
as $function$
  select exists (select 1 from oikos_people p where p.id = p_person)
      or exists (select 1 from prayer_requests r where r.person_id = p_person);
$function$;
revoke execute on function public.can_add_prayer_for_person(uuid) from public, anon;
grant execute on function public.can_add_prayer_for_person(uuid) to authenticated;

-- 2) Öffentliche Einzelheiten nur, wenn auch die Karte bzw. das Gebet sichtbar ist
alter policy "Public impact_progress visible" on public.impact_map_progress
  using (is_public = true and exists (select 1 from public.oikos_people p where p.id = impact_map_progress.person_id));
alter policy "Öffentliche Stufen lesbar" on public.impact_map_progress
  using (owner_id = (select auth.uid()));
alter policy "Public places visible" on public.oikos_places
  using (is_public = true and exists (select 1 from public.oikos_maps m where m.id = oikos_places.map_id));
alter policy "anyone can read public entries" on public.person_storyline
  using (is_public = true and exists (select 1 from public.oikos_people p where p.id = person_storyline.person_id));
alter policy "Public updates readable" on public.prayer_updates
  using (is_public = true and (
    exists (select 1 from public.prayer_requests r where r.id = prayer_updates.prayer_request_id and r.owner_id = prayer_updates.author_id)
    or exists (select 1 from public.personal_prayer_requests r where r.id = prayer_updates.personal_prayer_request_id and r.owner_id = prayer_updates.author_id)));

-- 3) Schreiben nur in eigene Karten und zu eigenen Personen
alter policy "Users manage own people" on public.oikos_people
  with check ((select auth.uid()) = user_id
    and exists (select 1 from public.oikos_maps m where m.id = oikos_people.map_id and m.user_id = (select auth.uid())));
alter policy "Owner manages places" on public.oikos_places
  with check ((select auth.uid()) = owner_id
    and exists (select 1 from public.oikos_maps m where m.id = oikos_places.map_id and m.user_id = (select auth.uid())));
alter policy "owner can insert" on public.person_storyline
  with check (owner_id = (select auth.uid())
    and exists (select 1 from public.oikos_people p where p.id = person_storyline.person_id and p.user_id = (select auth.uid())));
alter policy "owner can update" on public.person_storyline
  with check (owner_id = (select auth.uid())
    and exists (select 1 from public.oikos_people p where p.id = person_storyline.person_id and p.user_id = (select auth.uid())));
alter policy "Owner manages impact_progress" on public.impact_map_progress
  with check ((select auth.uid()) = owner_id
    and exists (select 1 from public.oikos_people p where p.id = impact_map_progress.person_id and p.user_id = (select auth.uid())));
-- Besucher dürfen weiter Anliegen ergänzen, aber nur für Personen, die sie sehen dürfen
alter policy "Owner manages prayer_requests" on public.prayer_requests
  with check ((select auth.uid()) = owner_id and public.can_add_prayer_for_person(person_id));

-- Person und Besitzer eines Anliegens sind nach dem Anlegen fest
create or replace function public.guard_prayer_requests_client()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if current_user <> 'authenticated' then return new; end if;
  new.person_id := old.person_id; new.owner_id := old.owner_id; new.created_at := old.created_at;
  return new;
end $function$;

create or replace trigger trg_guard_prayer_requests_client before update on public.prayer_requests
  for each row execute function public.guard_prayer_requests_client();

-- 4) Blockieren gilt auch für Karten, Personen, Orte, Notizen und Oikos-Anliegen
drop policy if exists "Hide blocked users" on public.oikos_maps;
create policy "Hide blocked users" on public.oikos_maps as restrictive for select to authenticated using (not public.is_blocked_pair(user_id));
drop policy if exists "Hide blocked users" on public.oikos_people;
create policy "Hide blocked users" on public.oikos_people as restrictive for select to authenticated using (not public.is_blocked_pair(user_id));
drop policy if exists "Hide blocked users" on public.oikos_places;
create policy "Hide blocked users" on public.oikos_places as restrictive for select to authenticated using (not public.is_blocked_pair(owner_id));
drop policy if exists "Hide blocked users" on public.person_storyline;
create policy "Hide blocked users" on public.person_storyline as restrictive for select to authenticated using (not public.is_blocked_pair(owner_id));
drop policy if exists "Hide blocked users" on public.impact_map_progress;
create policy "Hide blocked users" on public.impact_map_progress as restrictive for select to authenticated using (not public.is_blocked_pair(owner_id));
drop policy if exists "Hide blocked users" on public.prayer_requests;
create policy "Hide blocked users" on public.prayer_requests as restrictive for select to authenticated using (not public.is_blocked_pair(owner_id));
drop policy if exists "Hide blocked users" on public.prayer_updates;
create policy "Hide blocked users" on public.prayer_updates as restrictive for select to authenticated using (not public.is_blocked_pair(author_id));
alter policy "Anfrage senden" on public.friendships
  with check ((select auth.uid()) = requester_id and status = 'pending' and requester_id <> addressee_id and not public.is_blocked_pair(addressee_id));

-- 5) Chats: Wer eine Community oder ein Studium verlassen hat, liest und schreibt dort nicht mehr mit
create or replace function public.get_my_conversation_ids()
 returns setof uuid
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select cm.conversation_id from conversation_members cm
  join conversations c on c.id = cm.conversation_id
  where cm.user_id = (select auth.uid())
    and case c.type
          when 'community' then exists (select 1 from community_members m where m.community_id = c.community_id and m.user_id = cm.user_id)
          when 'study' then public.can_access_call_room(c.call_room_id)
          else true
        end;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_conversations()
 RETURNS TABLE(id uuid, type text, community_id uuid, activity_id uuid, last_read_at timestamp with time zone, last_message jsonb, other_user jsonb, community jsonb, activity jsonb, unread boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with my_membership as (
    select conversation_id, last_read_at from conversation_members
    where user_id = auth.uid() and conversation_id in (select public.get_my_conversation_ids())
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

CREATE OR REPLACE FUNCTION public.get_unread_conversation_count()
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with me as (select auth.uid() as uid),
  convs as (
    select c.id, c.type, mm.last_read_at
    from public.conversations c
    left join public.conversation_members mm on mm.conversation_id = c.id and mm.user_id = (select uid from me)
    where c.type not in ('moderation', 'study')
      and (c.id in (select public.get_my_conversation_ids())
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

CREATE OR REPLACE FUNCTION public.has_unread_conversations()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with me as (select auth.uid() as uid),
  convs as (
    select c.id, c.type, mm.last_read_at
    from public.conversations c
    left join public.conversation_members mm on mm.conversation_id = c.id and mm.user_id = (select uid from me)
    where c.type <> 'moderation'
      and (c.id in (select public.get_my_conversation_ids())
       or (c.type = 'community' and c.community_id in (select public.get_my_community_ids())))
  )
  select exists (
    select 1 from convs b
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
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_or_create_study_chat(p_room uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_id uuid; v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.can_access_call_room(p_room) then raise exception 'no access'; end if;
  select id into v_id from conversations where call_room_id = p_room and type = 'study';
  if v_id is null then
    insert into conversations (type, call_room_id) values ('study', p_room) on conflict do nothing returning id into v_id;
    if v_id is null then select id into v_id from conversations where call_room_id = p_room and type = 'study'; end if;
  end if;
  if not exists (select 1 from conversation_members where conversation_id = v_id and user_id = v_uid) then
    insert into conversation_members (conversation_id, user_id) values (v_id, v_uid);
  end if;
  return v_id;
end $function$;

-- Reaktionen nur auf Nachrichten, die ich lesen darf (RLS von messages)
alter policy message_reactions_select on public.message_reactions
  using (exists (select 1 from public.messages m where m.id = message_reactions.message_id));
alter policy message_reactions_insert on public.message_reactions
  with check (user_id = (select auth.uid()) and exists (select 1 from public.messages m where m.id = message_reactions.message_id));

-- Kein zweiter Community-Chat und keine untergeschobenen Event-/Studien-Chats
alter policy "members can create community conversation" on public.conversations
  with check (type = 'community' and community_id is not null and activity_id is null and call_room_id is null
    and public.is_community_member(community_id));
create unique index if not exists conversations_one_per_community on public.conversations (community_id) where type = 'community';

-- 6) Beiträge: teilen, reagieren, merken, kommentieren nur, wenn der Beitrag für mich sichtbar ist
create or replace function public.can_see_feed_post(p_post uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  -- Spiegelt die SELECT-Policies von feed_posts (für SECURITY-DEFINER-Funktionen, die RLS umgehen)
  select exists (
    select 1 from feed_posts p, (select auth.uid() as uid) me
    where p.id = p_post and me.uid is not null
      and p.moderation_deleted_at is null
      and (p.moderation_hidden_at is null or p.author_id = me.uid or public.is_app_admin())
      and (p.author_id = me.uid
        or (not public.is_blocked_pair(p.author_id) and case p.visibility_mode
              when 'specific_include' then me.uid = any (coalesce(p.visibility_user_ids, '{}'::uuid[]))
              when 'public' then not (me.uid = any (coalesce(p.excluded_user_ids, '{}'::uuid[])))
              when 'siblings' then not (me.uid = any (coalesce(p.excluded_user_ids, '{}'::uuid[])))
                and public._are_siblings(me.uid, p.author_id)
              when 'communities' then not (me.uid = any (coalesce(p.excluded_user_ids, '{}'::uuid[])))
                and exists (select 1 from feed_post_communities f join community_members cm on cm.community_id = f.community_id
                            where f.post_id = p.id and cm.user_id = me.uid)
              else false end)));
$function$;
revoke execute on function public.can_see_feed_post(uuid) from public, anon;
grant execute on function public.can_see_feed_post(uuid) to authenticated;

create or replace function public.is_feed_post_author(p_post uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select exists (select 1 from feed_posts p where p.id = p_post and p.author_id = (select auth.uid()));
$function$;
revoke execute on function public.is_feed_post_author(uuid) from public, anon;
grant execute on function public.is_feed_post_author(uuid) to authenticated;

alter policy "Own feed reposts" on public.feed_reposts
  with check ((select auth.uid()) = user_id and exists (select 1 from public.feed_posts p where p.id = feed_reposts.post_id));
alter policy "Own feed reactions" on public.feed_reactions
  with check ((select auth.uid()) = user_id and exists (select 1 from public.feed_posts p where p.id = feed_reactions.post_id));
alter policy "Own feed bookmarks" on public.feed_bookmarks
  with check ((select auth.uid()) = user_id and exists (select 1 from public.feed_posts p where p.id = feed_bookmarks.post_id));
alter policy "Own comments" on public.feed_comments
  with check ((select auth.uid()) = author_id and exists (select 1 from public.feed_posts p where p.id = feed_comments.post_id));
alter policy "Own feed comment likes" on public.feed_comment_likes
  with check ((select auth.uid()) = user_id and exists (select 1 from public.feed_comments c where c.id = feed_comment_likes.comment_id));
alter policy "Own feed comment reposts" on public.feed_comment_reposts
  with check ((select auth.uid()) = user_id and exists (select 1 from public.feed_comments c where c.id = feed_comment_reposts.comment_id));
alter policy "Own feed comment bookmarks" on public.feed_comment_bookmarks
  with check ((select auth.uid()) = user_id and exists (select 1 from public.feed_comments c where c.id = feed_comment_bookmarks.comment_id));

-- Gebete und Bekenntnisse genauso
alter policy "Gebet eintragen" on public.personal_prayer_logs
  with check ((select auth.uid()) = user_id and exists (select 1 from public.personal_prayer_requests r where r.id = personal_prayer_logs.request_id));
alter policy "Auth users manage own logs" on public.prayer_logs
  with check ((select auth.uid()) = user_id and exists (select 1 from public.prayer_requests r where r.id = prayer_logs.prayer_request_id));
alter policy "Insert own prayer_notes" on public.prayer_notes
  with check (author_id = (select auth.uid())
    and (request_id is null or exists (select 1 from public.personal_prayer_requests r where r.id = prayer_notes.request_id))
    and (prayer_request_id is null or exists (select 1 from public.prayer_requests r where r.id = prayer_notes.prayer_request_id)));
alter policy "Update own prayer_notes" on public.prayer_notes
  with check (author_id = (select auth.uid())
    and (request_id is null or exists (select 1 from public.personal_prayer_requests r where r.id = prayer_notes.request_id))
    and (prayer_request_id is null or exists (select 1 from public.prayer_requests r where r.id = prayer_notes.prayer_request_id)));
alter policy "Insert own creed comment likes" on public.creed_comment_likes
  with check ((select auth.uid()) = user_id and exists (select 1 from public.creed_comments c where c.id = creed_comment_likes.comment_id));

-- Zuordnung Beitrag → Community: lesen nur Mitglieder und Verfasser, anlegen nur der Verfasser für eigene Communities.
-- Die INSERT-Policy fehlte bisher ganz, deshalb waren Beiträge „nur für Communities“ für niemanden sichtbar.
alter policy "Auth read feed post comms" on public.feed_post_communities
  using (public.is_community_member(community_id) or public.is_feed_post_author(post_id));
drop policy if exists "Verfasser ordnet eigene Communities zu" on public.feed_post_communities;
create policy "Verfasser ordnet eigene Communities zu" on public.feed_post_communities for insert to authenticated
  with check (public.is_feed_post_author(post_id) and public.is_community_member(community_id));

-- 7a) Platz für ausgeblendete Profil-Angaben („Öffentlich anzeigen“ aus). Die eigene Ansicht (get_my_profile*)
--     fügt sie wieder an. Gefüllt wird die Tabelle erst durch die Trigger aus phase148.
create table if not exists public.profile_hidden_values (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  vals jsonb not null default '{}'::jsonb
);
alter table public.profile_hidden_values enable row level security;
revoke all on public.profile_hidden_values from public, anon, authenticated;
comment on table public.profile_hidden_values is 'Ausgeblendete Profil-Angaben (Öffentlich anzeigen = aus). Kein Client-Zugriff, nur über get_my_profile/get_my_profile_bootstrap.';

create or replace function public.profile_hide_value() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
-- Argumente: Schalter, Feld. Läuft, wenn das Feld gesetzt wird und der Schalter aus ist (oder war).
declare
  f text := tg_argv[1];
  wert jsonb := to_jsonb(new) -> f;
begin
  if coalesce((to_jsonb(new) ->> tg_argv[0])::boolean, true) then
    update profile_hidden_values set vals = vals - f where user_id = new.id and vals ? f;
    return new;
  end if;
  insert into profile_hidden_values (user_id, vals)
    values (new.id, case when wert is null or wert = 'null' then '{}'::jsonb else jsonb_build_object(f, wert) end)
    on conflict (user_id) do update set vals = (profile_hidden_values.vals - f) || excluded.vals;
  return jsonb_populate_record(new, jsonb_build_object(f, null));
end;
$function$;

create or replace function public.profile_hide_switch() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
-- Argumente: Schalter, dann seine Felder. Ausblenden räumt die Werte weg, Einblenden holt sie zurück.
declare
  j jsonb := to_jsonb(new);
  h jsonb;
  f text;
  i int;
begin
  if coalesce((j ->> tg_argv[0])::boolean, true) then
    select vals into h from profile_hidden_values where user_id = new.id;
    if h is null then return new; end if;
    for i in 1 .. tg_nargs - 1 loop
      f := tg_argv[i];
      if h ? f then
        if j -> f = 'null' then new := jsonb_populate_record(new, jsonb_build_object(f, h -> f)); end if;
        h := h - f;
      end if;
    end loop;
    update profile_hidden_values set vals = h where user_id = new.id;
  else
    h := '{}';
    for i in 1 .. tg_nargs - 1 loop
      f := tg_argv[i];
      if j -> f <> 'null' then
        h := h || jsonb_build_object(f, j -> f);
        new := jsonb_populate_record(new, jsonb_build_object(f, null));
      end if;
    end loop;
    if h <> '{}' then
      insert into profile_hidden_values (user_id, vals) values (new.id, h)
        on conflict (user_id) do update set vals = profile_hidden_values.vals || excluded.vals;
    end if;
  end if;
  return new;
end;
$function$;
revoke execute on function public.profile_hide_value() from public, anon, authenticated;
revoke execute on function public.profile_hide_switch() from public, anon, authenticated;

create or replace function public.get_my_profile() returns setof public.profiles
language sql stable security definer set search_path to 'public' as $function$
  select r.* from public.profiles p
    left join public.profile_hidden_values h on h.user_id = p.id
    cross join lateral jsonb_populate_record(p, coalesce(h.vals, '{}'::jsonb)) r
  where p.id = (select auth.uid());
$function$;

CREATE OR REPLACE FUNCTION public.get_profile_completion_status()
 RETURNS TABLE(has_bio boolean, has_avatar boolean, has_location boolean, people_count integer, has_friend_or_pending_sent boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select
    coalesce(length(trim(coalesce(p.bio_text, (select h.vals ->> 'bio_text' from profile_hidden_values h where h.user_id = p.id)))), 0) > 0,
    p.avatar_url is not null,
    p.latitude is not null and p.longitude is not null,
    (select count(*)::int from oikos_people where user_id = auth.uid()),
    exists (
      select 1 from friendships f
      where (f.status = 'accepted' and (f.requester_id = auth.uid() or f.addressee_id = auth.uid()))
         or (f.status = 'pending' and f.requester_id = auth.uid())
    )
  from profiles p
  where p.id = auth.uid();
$function$;

-- 7) Ausgeblendete Profil-Angaben, Empfängerlisten und Blockierte nicht mehr über Funktionen ausliefern
CREATE OR REPLACE FUNCTION public.get_other_user_profile_bootstrap(p_target uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_profile jsonb;
  v_birthday date;
  v_friend record;
  v_friendship jsonb;
  v_blocked_by_me boolean;
  v_blocked_me boolean;
  v_prefs jsonb;
  v_conn_count int;
  v_communities jsonb;
  v_maps jsonb;
  v_posts jsonb;
  v_reposts jsonb;
  v_prayers jsonb;
  v_is_sibling boolean;
  v_blocked boolean := public.is_blocked_pair(p_target);
begin
  if v_me is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_target is null or p_target = v_me then
    raise exception 'invalid target' using errcode = '22023';
  end if;

  select jsonb_build_object(
    'id', p.id, 'username', p.username, 'full_name', p.full_name, 'avatar_url', p.avatar_url,
    'bio', case when p.show_bio is not false and not v_blocked then p.bio end,
    'bio_text', case when p.show_bio is not false and not v_blocked then p.bio_text end, 'show_bio', p.show_bio, 'is_christian', p.is_christian,
    'gender', p.gender, 'created_at', p.created_at, 'map_is_public', p.map_is_public,
    'discipleship_stage', p.discipleship_stage, 'show_on_world_map', p.show_on_world_map,
    'has_location', p.has_location, 'last_active_at', case when p.show_last_active is not false and not v_blocked then p.last_active_at end, 'show_last_active', p.show_last_active,
    'show_birthday', p.show_birthday, 'church_name', case when p.show_church is not false and not v_blocked then p.church_name end, 'show_church', p.show_church,
    'city', case when p.show_city is not false and not v_blocked then p.city end, 'show_city', p.show_city, 'country', case when p.show_city is not false and not v_blocked then p.country end, 'youversion_connected', p.youversion_connected
  )
  into v_profile
  from public.profiles p
  where p.id = p_target;

  if v_profile is null then
    return jsonb_build_object('profile', null);
  end if;

  if (v_profile->>'show_birthday')::boolean is true
     and not public.is_blocked_pair(p_target) then
    select p.birthday into v_birthday
    from public.profiles p
    where p.id = p_target and p.birthday is not null;
  end if;

  select f.id, f.status, f.requester_id, f.addressee_id
  into v_friend
  from public.friendships f
  where f.status <> 'declined'
    and (
      (f.requester_id = v_me and f.addressee_id = p_target)
      or (f.requester_id = p_target and f.addressee_id = v_me)
    )
  order by case f.status when 'accepted' then 0 when 'pending' then 1 else 2 end
  limit 1;

  if v_friend.id is null then
    v_friendship := jsonb_build_object('status', 'none', 'id', null);
    v_is_sibling := false;
  elsif v_friend.status = 'accepted' then
    v_friendship := jsonb_build_object('status', 'friends', 'id', v_friend.id);
    v_is_sibling := true;
  elsif v_friend.requester_id = v_me then
    v_friendship := jsonb_build_object('status', 'sent', 'id', v_friend.id);
    v_is_sibling := false;
  else
    v_friendship := jsonb_build_object('status', 'received', 'id', v_friend.id);
    v_is_sibling := false;
  end if;

  select exists(select 1 from public.user_blocks b where b.blocker_id = v_me and b.blocked_id = p_target) into v_blocked_by_me;
  select exists(select 1 from public.user_blocks b where b.blocker_id = p_target and b.blocked_id = v_me) into v_blocked_me;

  select to_jsonb(np) into v_prefs
  from public.notification_preferences np
  where np.user_id = v_me and np.target_user_id = p_target;

  select count(*)::int into v_conn_count
  from public.friendships f
  where f.status = 'accepted' and (f.requester_id = p_target or f.addressee_id = p_target);

  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'is_public', c.is_public) order by c.name), '[]'::jsonb)
  into v_communities
  from public.community_members cm
  join public.communities c on c.id = cm.community_id
  where cm.user_id = p_target and c.is_public is true and not v_blocked;

  select coalesce(jsonb_agg(m.obj order by m.created_at), '[]'::jsonb)
  into v_maps
  from (
    select jsonb_build_object(
      'id', om.id, 'user_id', om.user_id, 'name', om.name, 'kind', om.kind,
      'visibility', om.visibility, 'visibility_user_ids', case when v_me = any (om.visibility_user_ids) then array[v_me] else '{}'::uuid[] end,
      'visibility_community_id', om.visibility_community_id, 'created_at', om.created_at,
      'personCount', (select count(*)::int from public.oikos_people op where op.map_id = om.id)
    ) as obj, om.created_at
    from public.oikos_maps om
    where om.user_id = p_target and om.visibility <> 'private' and public.is_map_visible_to(om.id, v_me)
  ) m;

  select coalesce(jsonb_agg(p.obj order by p.created_at desc), '[]'::jsonb)
  into v_posts
  from (
    select jsonb_build_object(
      'id', fp.id, 'author_id', fp.author_id, 'type', fp.type, 'category', fp.category,
      'title', fp.title, 'body', fp.body, 'photo_url', fp.photo_url,
      'bible_reference', fp.bible_reference, 'bible_verse', fp.bible_verse,
      'bible_id', fp.bible_id, 'bible_book', fp.bible_book, 'bible_chapter', fp.bible_chapter,
      'bible_verse_start', fp.bible_verse_start, 'bible_verse_end', fp.bible_verse_end,
      'is_public', fp.is_public, 'visibility_mode', fp.visibility_mode,
      'visibility_user_ids', case when v_me = any (fp.visibility_user_ids) then array[v_me] else '{}'::uuid[] end, 'excluded_user_ids', '{}'::uuid[],
      'view_count', fp.view_count, 'bookmark_count', fp.bookmark_count, 'created_at', fp.created_at,
      'profiles', jsonb_build_object('id', pr.id, 'full_name', pr.full_name, 'username', pr.username, 'avatar_url', pr.avatar_url, 'is_christian', pr.is_christian),
      'reactions', coalesce((select jsonb_agg(jsonb_build_object('post_id', fr.post_id, 'user_id', fr.user_id, 'type', fr.type)) from public.feed_reactions fr where fr.post_id = fp.id), '[]'::jsonb),
      'commentCount', (select count(*)::int from public.feed_comments fc where fc.post_id = fp.id and fc.moderation_deleted_at is null and (fc.moderation_hidden_at is null or fc.author_id = v_me or public.is_app_admin())),
      'reposts', coalesce((select jsonb_agg(jsonb_build_object('post_id', r.post_id, 'user_id', r.user_id)) from public.feed_reposts r where r.post_id = fp.id), '[]'::jsonb),
      'bookmarked', exists(select 1 from public.feed_bookmarks fb where fb.post_id = fp.id and fb.user_id = v_me)
    ) as obj, fp.created_at
    from public.feed_posts fp
    join public.profiles pr on pr.id = fp.author_id
    where fp.author_id = p_target
      and fp.is_public is true
      and public.can_see_feed_post(fp.id)
      and not public.is_blocked_pair(fp.author_id)
      and fp.moderation_deleted_at is null
      and (fp.moderation_hidden_at is null or fp.author_id = v_me or public.is_app_admin())
    order by fp.created_at desc
    limit 50
  ) p;

  select coalesce(jsonb_agg(x.obj order by x.repost_at desc), '[]'::jsonb)
  into v_reposts
  from (
    select jsonb_build_object(
      'id', fp.id, 'author_id', fp.author_id, 'type', fp.type, 'category', fp.category,
      'title', fp.title, 'body', fp.body, 'photo_url', fp.photo_url,
      'bible_reference', fp.bible_reference, 'bible_verse', fp.bible_verse,
      'bible_id', fp.bible_id, 'bible_book', fp.bible_book, 'bible_chapter', fp.bible_chapter,
      'bible_verse_start', fp.bible_verse_start, 'bible_verse_end', fp.bible_verse_end,
      'is_public', fp.is_public, 'visibility_mode', fp.visibility_mode,
      'visibility_user_ids', case when v_me = any (fp.visibility_user_ids) then array[v_me] else '{}'::uuid[] end, 'excluded_user_ids', '{}'::uuid[],
      'view_count', fp.view_count, 'bookmark_count', fp.bookmark_count, 'created_at', fp.created_at,
      'profiles', jsonb_build_object('id', pr.id, 'full_name', pr.full_name, 'username', pr.username, 'avatar_url', pr.avatar_url, 'is_christian', pr.is_christian),
      'reactions', coalesce((select jsonb_agg(jsonb_build_object('post_id', fr.post_id, 'user_id', fr.user_id, 'type', fr.type)) from public.feed_reactions fr where fr.post_id = fp.id), '[]'::jsonb),
      'commentCount', (select count(*)::int from public.feed_comments fc where fc.post_id = fp.id and fc.moderation_deleted_at is null and (fc.moderation_hidden_at is null or fc.author_id = v_me or public.is_app_admin())),
      'reposts', coalesce((select jsonb_agg(jsonb_build_object('post_id', r.post_id, 'user_id', r.user_id)) from public.feed_reposts r where r.post_id = fp.id), '[]'::jsonb),
      'bookmarked', exists(select 1 from public.feed_bookmarks fb where fb.post_id = fp.id and fb.user_id = v_me)
    ) as obj, frp.created_at as repost_at
    from public.feed_reposts frp
    join public.feed_posts fp on fp.id = frp.post_id
    join public.profiles pr on pr.id = fp.author_id
    where frp.user_id = p_target
      and not public.is_blocked_pair(fp.author_id)
      and (fp.is_public is true or fp.author_id = v_me)
      and public.can_see_feed_post(fp.id)
      and fp.moderation_deleted_at is null
      and (fp.moderation_hidden_at is null or fp.author_id = v_me or public.is_app_admin())
    order by frp.created_at desc
    limit 50
  ) x;

  select coalesce(jsonb_agg(q.obj order by q.created_at desc), '[]'::jsonb)
  into v_prayers
  from (
    select jsonb_build_object(
      'id', ppr.id, 'title', ppr.title, 'description', ppr.description, 'category', ppr.category,
      'is_answered', ppr.is_answered, 'is_public', ppr.visibility <> 'private', 'created_at', ppr.created_at, 'source', 'personal'
    ) as obj, ppr.created_at
    from public.personal_prayer_requests ppr
    where ppr.owner_id = p_target
      and not public.is_blocked_pair(ppr.owner_id)
      and ppr.moderation_deleted_at is null
      and (ppr.moderation_hidden_at is null or ppr.owner_id = v_me or public.is_app_admin())
      and (
        ppr.visibility = 'public'
        or (ppr.visibility = 'siblings' and v_is_sibling)
        or (ppr.visibility = 'community' and exists (
          select 1 from public.community_members cm
          where cm.community_id = ppr.visibility_community_id and cm.user_id = v_me
        ))
        or (v_me = any (coalesce(ppr.visibility_user_ids, '{}'::uuid[])))
      )
    union all
    select jsonb_build_object(
      'id', pr.id, 'title', pr.title, 'description', pr.description, 'category', null,
      'is_answered', pr.is_answered, 'is_public', pr.is_public, 'created_at', pr.created_at, 'source', 'person'
    ), pr.created_at
    from public.prayer_requests pr
    where pr.owner_id = p_target and pr.is_public is true and not v_blocked
  ) q;

  return jsonb_build_object(
    'profile', v_profile || jsonb_build_object('birthday', v_birthday),
    'friendship', v_friendship,
    'blocked_by_me', v_blocked_by_me,
    'blocked_me', v_blocked_me,
    'notif_prefs', v_prefs,
    'connections_count', v_conn_count,
    'public_communities', coalesce(v_communities, '[]'::jsonb),
    'maps', coalesce(v_maps, '[]'::jsonb),
    'posts', coalesce(v_posts, '[]'::jsonb),
    'reposts', coalesce(v_reposts, '[]'::jsonb),
    'prayer_requests', coalesce(v_prayers, '[]'::jsonb)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_profile_bootstrap(p_with_stats boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_me uuid := (select auth.uid());
  v_profile jsonb;
  v_stats jsonb := '{}'::jsonb;
  v_people int := 0;
  v_prayers int := 0;
  v_stage int := 0;
  v_conn_count int;
  v_communities jsonb;
  v_maps jsonb;
  v_posts jsonb;
  v_reposts jsonb;
  v_prayer_list jsonb;
begin
  if v_me is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select to_jsonb(p) || coalesce(h.vals, '{}'::jsonb) into v_profile
  from public.profiles p left join public.profile_hidden_values h on h.user_id = p.id where p.id = v_me;
  if v_profile is null then
    return jsonb_build_object('profile', null);
  end if;

  if p_with_stats then
    select count(*)::int into v_people from public.oikos_people where user_id = v_me;
    select count(*)::int into v_prayers from public.prayer_logs where user_id = v_me;
    select coalesce(max(stage), 0)::int into v_stage
    from public.impact_map_progress
    where owner_id = v_me and completed_at is not null;
    v_stats := jsonb_build_object(
      'peopleCount', v_people,
      'prayerCount', v_prayers,
      'maxStage', v_stage
    );
  end if;

  select count(*)::int into v_conn_count
  from public.friendships f
  where f.status = 'accepted'
    and (f.requester_id = v_me or f.addressee_id = v_me);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'is_public', c.is_public
  ) order by c.name), '[]'::jsonb)
  into v_communities
  from public.community_members cm
  join public.communities c on c.id = cm.community_id
  where cm.user_id = v_me and c.is_public is true;

  select coalesce(jsonb_agg(
    to_jsonb(om) || jsonb_build_object(
      'personCount', (select count(*)::int from public.oikos_people op where op.map_id = om.id)
    )
    order by om.created_at
  ), '[]'::jsonb)
  into v_maps
  from public.oikos_maps om
  where om.user_id = v_me;

  -- Own posts (all), with engagement — limit 50
  select coalesce(jsonb_agg(p.obj order by p.created_at desc), '[]'::jsonb)
  into v_posts
  from (
    select jsonb_build_object(
      'id', fp.id,
      'author_id', fp.author_id,
      'type', fp.type,
      'category', fp.category,
      'title', fp.title,
      'body', fp.body,
      'photo_url', fp.photo_url,
      'bible_reference', fp.bible_reference,
      'bible_verse', fp.bible_verse,
      'bible_id', fp.bible_id,
      'bible_book', fp.bible_book,
      'bible_chapter', fp.bible_chapter,
      'bible_verse_start', fp.bible_verse_start,
      'bible_verse_end', fp.bible_verse_end,
      'is_public', fp.is_public,
      'visibility_mode', fp.visibility_mode,
      'visibility_user_ids', case when fp.author_id = v_me then fp.visibility_user_ids else '{}'::uuid[] end,
      'excluded_user_ids', case when fp.author_id = v_me then fp.excluded_user_ids else '{}'::uuid[] end,
      'view_count', fp.view_count,
      'bookmark_count', fp.bookmark_count,
      'created_at', fp.created_at,
      'profiles', jsonb_build_object(
        'id', pr.id, 'full_name', pr.full_name, 'username', pr.username,
        'avatar_url', pr.avatar_url, 'is_christian', pr.is_christian
      ),
      'reactions', coalesce((
        select jsonb_agg(jsonb_build_object('post_id', fr.post_id, 'user_id', fr.user_id, 'type', fr.type))
        from public.feed_reactions fr where fr.post_id = fp.id
      ), '[]'::jsonb),
      'commentCount', (select count(*)::int from public.feed_comments fc where fc.post_id = fp.id),
      'reposts', coalesce((
        select jsonb_agg(jsonb_build_object('post_id', r.post_id, 'user_id', r.user_id))
        from public.feed_reposts r where r.post_id = fp.id
      ), '[]'::jsonb),
      'bookmarked', exists(select 1 from public.feed_bookmarks fb where fb.post_id = fp.id and fb.user_id = v_me)
    ) as obj,
    fp.created_at
    from public.feed_posts fp
    join public.profiles pr on pr.id = fp.author_id
    where fp.author_id = v_me and fp.moderation_deleted_at is null
    order by fp.created_at desc
    limit 50
  ) p;

  select coalesce(jsonb_agg(x.obj order by x.repost_at desc), '[]'::jsonb)
  into v_reposts
  from (
    select jsonb_build_object(
      'id', fp.id,
      'author_id', fp.author_id,
      'type', fp.type,
      'category', fp.category,
      'title', fp.title,
      'body', fp.body,
      'photo_url', fp.photo_url,
      'bible_reference', fp.bible_reference,
      'bible_verse', fp.bible_verse,
      'bible_id', fp.bible_id,
      'bible_book', fp.bible_book,
      'bible_chapter', fp.bible_chapter,
      'bible_verse_start', fp.bible_verse_start,
      'bible_verse_end', fp.bible_verse_end,
      'is_public', fp.is_public,
      'visibility_mode', fp.visibility_mode,
      'visibility_user_ids', case when fp.author_id = v_me then fp.visibility_user_ids else '{}'::uuid[] end,
      'excluded_user_ids', case when fp.author_id = v_me then fp.excluded_user_ids else '{}'::uuid[] end,
      'view_count', fp.view_count,
      'bookmark_count', fp.bookmark_count,
      'created_at', fp.created_at,
      'profiles', jsonb_build_object(
        'id', pr.id, 'full_name', pr.full_name, 'username', pr.username,
        'avatar_url', pr.avatar_url, 'is_christian', pr.is_christian
      ),
      'reactions', coalesce((
        select jsonb_agg(jsonb_build_object('post_id', fr.post_id, 'user_id', fr.user_id, 'type', fr.type))
        from public.feed_reactions fr where fr.post_id = fp.id
      ), '[]'::jsonb),
      'commentCount', (select count(*)::int from public.feed_comments fc where fc.post_id = fp.id),
      'reposts', coalesce((
        select jsonb_agg(jsonb_build_object('post_id', r.post_id, 'user_id', r.user_id))
        from public.feed_reposts r where r.post_id = fp.id
      ), '[]'::jsonb),
      'bookmarked', exists(select 1 from public.feed_bookmarks fb where fb.post_id = fp.id and fb.user_id = v_me)
    ) as obj,
    frp.created_at as repost_at
    from public.feed_reposts frp
    join public.feed_posts fp on fp.id = frp.post_id and fp.moderation_deleted_at is null and (fp.moderation_hidden_at is null or fp.author_id = v_me or public.is_app_admin())
    join public.profiles pr on pr.id = fp.author_id
    where frp.user_id = v_me and public.can_see_feed_post(fp.id)
    order by frp.created_at desc
    limit 50
  ) x;

  select coalesce(jsonb_agg(q.obj order by q.created_at desc), '[]'::jsonb)
  into v_prayer_list
  from (
    select jsonb_build_object(
      'id', ppr.id, 'title', ppr.title, 'description', ppr.description,
      'category', ppr.category, 'is_answered', ppr.is_answered,
      'is_public', ppr.visibility <> 'private', 'created_at', ppr.created_at,
      'source', 'personal'
    ) as obj, ppr.created_at
    from public.personal_prayer_requests ppr where ppr.owner_id = v_me and ppr.moderation_deleted_at is null
    union all
    select jsonb_build_object(
      'id', pr.id, 'title', pr.title, 'description', pr.description,
      'category', null, 'is_answered', pr.is_answered,
      'is_public', pr.is_public, 'created_at', pr.created_at,
      'source', 'person'
    ), pr.created_at
    from public.prayer_requests pr where pr.owner_id = v_me
  ) q;

  return jsonb_build_object(
    'profile', v_profile,
    'stats', v_stats,
    'connections_count', v_conn_count,
    'public_communities', coalesce(v_communities, '[]'::jsonb),
    'maps', coalesce(v_maps, '[]'::jsonb),
    'posts', coalesce(v_posts, '[]'::jsonb),
    'reposts', coalesce(v_reposts, '[]'::jsonb),
    'prayer_requests', coalesce(v_prayer_list, '[]'::jsonb)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_world_map_users()
 RETURNS TABLE(id uuid, full_name text, username text, avatar_url text, latitude double precision, longitude double precision, is_christian boolean, gender text, city text, country text, church_name text, bio text, bio_text text, show_bio boolean, address_district text, address_full text, shown_precision text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with my_friends as (
    select case when f.requester_id = (select auth.uid()) then f.addressee_id else f.requester_id end as friend_id
    from friendships f
    where f.status = 'accepted'
      and (f.requester_id = (select auth.uid()) or f.addressee_id = (select auth.uid()))
  ),
  scoped as (
    select
      p.*,
      coalesce(
        case when p.id in (select friend_id from my_friends)
          then p.location_precision_friends
          else p.location_precision_public
        end,
        'hidden'
      ) as prec
    from public.profiles p
    where p.id <> (select auth.uid())
      and p.show_on_world_map = true
      and p.latitude is not null
      and p.longitude is not null
      and not public.is_blocked_pair(p.id)
  )
  select
    s.id, s.full_name, s.username, s.avatar_url,
    case s.prec when 'exact' then s.latitude when 'district' then round(s.latitude::numeric, 2)::float else coalesce(s.city_lat, round(s.latitude::numeric, 1)::float) end as latitude,
    case s.prec when 'exact' then s.longitude when 'district' then round(s.longitude::numeric, 2)::float else coalesce(s.city_lng, round(s.longitude::numeric, 1)::float) end as longitude,
    s.is_christian, s.gender,
    case when s.show_city is not false then s.city end as city,
    case when s.show_city is not false then s.country end as country,
    case when s.show_church is not false then s.church_name end as church_name,
    case when s.show_bio is not false then s.bio end as bio,
    case when s.show_bio is not false then s.bio_text end as bio_text,
    s.show_bio,
    case when s.prec in ('district', 'exact') then s.address_district else null end as address_district,
    case when s.prec = 'exact' then s.address_full else null end as address_full,
    s.prec as shown_precision
  from scoped s
  where s.prec <> 'hidden';
$function$;

CREATE OR REPLACE FUNCTION public.get_sibling_directory(p_sort text DEFAULT 'mutual'::text, p_query text DEFAULT NULL::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, username text, full_name text, is_christian boolean, avatar_url text, city text, created_at timestamp with time zone, mutual_count integer, mutual_people jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with me as (select (select auth.uid()) as uid),
  my_friends as (
    select case when f.requester_id = me.uid then f.addressee_id else f.requester_id end as fid
    from friendships f, me
    where f.status = 'accepted' and (f.requester_id = me.uid or f.addressee_id = me.uid)
  ),
  fof as (
    select
      case when f.requester_id in (select fid from my_friends) then f.addressee_id else f.requester_id end as candidate,
      case when f.requester_id in (select fid from my_friends) then f.requester_id else f.addressee_id end as connector
    from friendships f
    where f.status = 'accepted'
      and (f.requester_id in (select fid from my_friends) or f.addressee_id in (select fid from my_friends))
  ),
  mutual as (
    select candidate, array_agg(distinct connector) as connectors
    from fof, me
    where candidate <> me.uid
    group by candidate
  ),
  base as (
    select p.id as pid, p.created_at, p.last_active_at,
           coalesce(array_length(m.connectors, 1), 0) as cnt, m.connectors,
           lower(coalesce(nullif(trim(p.full_name), ''), p.username, '')) as sort_name
    from profiles p
    cross join me
    left join mutual m on m.candidate = p.id
    where p.id <> me.uid
      and p.id not in (select fid from my_friends)
      and not public.is_blocked_pair(p.id)
      and (
        nullif(trim(p_query), '') is null
        or p.username ilike '%' || replace(replace(trim(p_query), '%', ''), '_', '\_') || '%'
        or p.full_name ilike '%' || replace(replace(trim(p_query), '%', ''), '_', '\_') || '%'
      )
  ),
  picked as (
    select * from base
    order by
      case when p_sort = 'mutual' then cnt end desc nulls last,
      case when p_sort = 'name' then sort_name end asc,
      case when p_sort = 'new' then created_at end desc nulls last,
      last_active_at desc nulls last, created_at desc, pid
    limit least(greatest(coalesce(p_limit, 20), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select
    p.id, p.username, p.full_name, p.is_christian, p.avatar_url, case when p.show_city is not false then p.city end, p.created_at,
    pk.cnt,
    coalesce((
      select jsonb_agg(x.j)
      from (
        select jsonb_build_object('id', c.id, 'username', c.username, 'full_name', c.full_name, 'avatar_url', c.avatar_url) as j
        from profiles c
        where c.id = any(pk.connectors)
        order by (c.avatar_url is not null and c.avatar_url <> '') desc, c.last_active_at desc nulls last, c.id
        limit 30
      ) x
    ), '[]'::jsonb)
  from picked pk
  join profiles p on p.id = pk.pid
  order by
    case when p_sort = 'mutual' then pk.cnt end desc nulls last,
    case when p_sort = 'name' then pk.sort_name end asc,
    case when p_sort = 'new' then pk.created_at end desc nulls last,
    pk.last_active_at desc nulls last, pk.created_at desc, pk.pid;
$function$;

CREATE OR REPLACE FUNCTION public.get_people_you_may_know(p_limit integer DEFAULT 10)
 RETURNS TABLE(id uuid, username text, full_name text, is_christian boolean, avatar_url text, city text, mutual_count integer, mutual_people jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with me as (
    select (select auth.uid()) as uid,
           (select lower(nullif(trim(p.city), '')) from profiles p where p.id = (select auth.uid())) as city
  ),
  my_friends as (
    select case when f.requester_id = me.uid then f.addressee_id else f.requester_id end as fid
    from friendships f, me
    where f.status = 'accepted' and (f.requester_id = me.uid or f.addressee_id = me.uid)
  ),
  connected as (
    select case when f.requester_id = me.uid then f.addressee_id else f.requester_id end as cid
    from friendships f, me
    where f.status <> 'declined' and (f.requester_id = me.uid or f.addressee_id = me.uid)
  ),
  fof as (
    select
      case when f.requester_id in (select fid from my_friends) then f.addressee_id else f.requester_id end as candidate,
      case when f.requester_id in (select fid from my_friends) then f.requester_id else f.addressee_id end as connector
    from friendships f
    where f.status = 'accepted'
      and (f.requester_id in (select fid from my_friends) or f.addressee_id in (select fid from my_friends))
  ),
  mutual as (
    select candidate, count(distinct connector)::int as cnt, array_agg(distinct connector) as connectors
    from fof, me
    where candidate <> me.uid
    group by candidate
  ),
  my_comms as (
    select cm.community_id
    from community_members cm
    join communities c on c.id = cm.community_id and c.region_key is null
    where cm.user_id = (select auth.uid())
  ),
  base as (
    select
      p.id as pid, p.last_active_at, p.created_at,
      coalesce(m.cnt, 0) as cnt, m.connectors,
      (select count(*) from community_members cm
        where cm.user_id = p.id and cm.community_id in (select community_id from my_comms))::int as shared_comms,
      (select count(*) from friendships f
        where f.status = 'accepted' and (f.requester_id = p.id or f.addressee_id = p.id))::int as fcount,
      (me.city is not null and lower(nullif(trim(p.city), '')) = me.city) as same_city,
      (p.last_active_at is not null and p.last_active_at > now() - interval '14 days') as active,
      (exists (select 1 from prayer_logs pl where pl.user_id = p.id and pl.created_at > now() - interval '30 days')
        or exists (select 1 from feed_posts fp where fp.author_id = p.id and fp.created_at > now() - interval '30 days')) as contributes,
      (p.avatar_url is not null and p.avatar_url <> '') as has_avatar,
      (coalesce(nullif(trim(p.bio), ''), nullif(trim(p.bio_text), '')) is not null) as has_bio
    from profiles p
    cross join me
    left join mutual m on m.candidate = p.id
    where p.id <> me.uid
      and p.id not in (select cid from connected)
      and not public.is_blocked_pair(p.id)
  ),
  scored as (
    select b.*,
      (b.cnt * 10
       + b.shared_comms * 4
       + case when b.same_city then 3 else 0 end
       + least(b.fcount, 10) * 1.5
       + case when b.active then 4 else 0 end
       + case when b.contributes then 2 else 0 end
       + case when b.has_avatar then 1 else 0 end
       + case when b.has_bio then 1 else 0 end) as score
    from base b
    where b.cnt > 0 or b.shared_comms > 0 or b.same_city
       or b.fcount >= 2
       or (b.active and (b.has_avatar or b.has_bio or b.contributes))
  ),
  picked as (
    select * from scored
    order by score desc, last_active_at desc nulls last, created_at desc
    limit greatest(coalesce(p_limit, 10), 1)
  )
  select
    p.id, p.username, p.full_name, p.is_christian, p.avatar_url, case when p.show_city is not false then p.city end,
    pk.cnt,
    coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'username', c.username, 'full_name', c.full_name, 'avatar_url', c.avatar_url))
      from profiles c where c.id = any(pk.connectors)
    ), '[]'::jsonb)
  from picked pk
  join profiles p on p.id = pk.pid
  order by pk.score desc, pk.last_active_at desc nulls last, pk.created_at desc;
$function$;

CREATE OR REPLACE FUNCTION public.get_community_members_public(p_community_id uuid)
 RETURNS TABLE(id uuid, user_id uuid, role text, joined_at timestamp with time zone, username text, full_name text, avatar_url text, is_christian boolean, bio text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select cm.id, cm.user_id, cm.role, cm.joined_at,
         p.username, p.full_name, p.avatar_url, p.is_christian, case when p.show_bio is not false then p.bio end
  from public.community_members cm
  join public.communities c on c.id = cm.community_id
  join public.profiles p on p.id = cm.user_id
  where cm.community_id = p_community_id
    and (c.is_public = true or cm.community_id in (select get_my_community_ids()))
    and not public.is_blocked_pair(cm.user_id)
  order by cm.joined_at
$function$;

CREATE OR REPLACE FUNCTION public.get_top_prayer_today()
 RETURNS TABLE(request jsonb, interactions integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with today_counts as (
    select request_id, count(*) as cnt
    from (
      select request_id from personal_prayer_logs where created_at >= date_trunc('day', now())
      union all
      select request_id from prayer_notes where created_at >= date_trunc('day', now())
    ) x
    group by request_id
  ),
  ranked as (
    select tc.request_id, tc.cnt
    from today_counts tc
    join personal_prayer_requests r on r.id = tc.request_id
    where r.visibility = 'public' and r.is_answered = false
      and r.moderation_hidden_at is null and r.moderation_deleted_at is null
      and not public.is_blocked_pair(r.owner_id)
    order by tc.cnt desc
    limit 1
  )
  select
    jsonb_build_object(
      'id', r.id, 'title', r.title, 'description', r.description,
      'profiles', jsonb_build_object(
        'id', p.id, 'username', p.username, 'full_name', p.full_name,
        'gender', p.gender, 'is_christian', p.is_christian
      )
    ) as request,
    ranked.cnt::int as interactions
  from ranked
  join personal_prayer_requests r on r.id = ranked.request_id
  join profiles p on p.id = r.owner_id;
$function$;

CREATE OR REPLACE FUNCTION public.get_user_connections(target_id uuid)
 RETURNS TABLE(id uuid, full_name text, username text, avatar_url text, is_christian boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p.id, p.full_name, p.username, p.avatar_url, p.is_christian
  from public.friendships f
  join public.profiles p
    on p.id = case
                when f.requester_id = target_id then f.addressee_id
                else f.requester_id
              end
  where f.status = 'accepted'
    and (f.requester_id = target_id or f.addressee_id = target_id)
    and not public.is_blocked_pair(target_id) and not public.is_blocked_pair(p.id);
$function$;


-- 8) Räume: Ersteller/Leitung nicht übernehmbar, niemand anderes als Leitung eintragbar
create or replace function public.guard_call_rooms_client() returns trigger
language plpgsql set search_path to 'public' as $function$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'INSERT' then
    -- Wer den Raum anlegt, leitet ihn: niemand anderes als Leitung eintragen
    new.created_at := now();
    if new.leader_id is not null then new.leader_id := (select auth.uid()); end if;
    new.leader_ids := '{}';
    new.member_ids := '{}';
    return new;
  end if;
  new.id := old.id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.is_study := old.is_study;
  new.member_ids := old.member_ids;
  -- Private Räume (Mentoring) entstehen und bleiben nur über die Server-Funktionen privat
  if (new.visibility = 'private') is distinct from (old.visibility = 'private') then
    new.visibility := old.visibility;
  end if;
  -- Haupt-Leitung nur durch Ersteller oder bisherige Haupt-Leitung übertragbar
  if (select auth.uid()) is distinct from old.created_by and (select auth.uid()) is distinct from old.leader_id then
    new.leader_id := old.leader_id;
  end if;
  return new;
end;
$function$;
create or replace trigger trg_guard_call_rooms_client before insert or update on public.call_rooms
  for each row execute function public.guard_call_rooms_client();

-- 9) Dateien: keine Auflistung fremder Dateien mehr (die öffentlichen Bild-Adressen funktionieren weiter,
--    dafür gelten keine Policies). Lesen braucht nur, wer selbst ersetzt oder löscht.
alter policy "Avatar public read" on storage.objects to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
alter policy "oikos map backgrounds readable" on storage.objects to authenticated
  using (bucket_id = 'oikos-map-backgrounds' and (storage.foldername(name))[1] = (select auth.uid())::text);
alter policy "community avatars readable" on storage.objects to authenticated
  using (bucket_id = 'community-avatars' and exists (select 1 from public.community_members cm
    where cm.user_id = (select auth.uid()) and cm.role = 'admin' and cm.community_id::text = (storage.foldername(objects.name))[1]));
alter policy "community banners readable" on storage.objects to authenticated
  using (bucket_id = 'community-banners' and exists (select 1 from public.community_members cm
    where cm.user_id = (select auth.uid()) and cm.role = 'admin' and cm.community_id::text = (storage.foldername(objects.name))[1]));

-- Wird eine Datei noch irgendwo gezeigt?
create or replace function public.is_storage_file_in_use(p_bucket text, p_path text) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select case p_bucket
    when 'chat-photos' then exists (select 1 from messages where image_path = p_path)
    when 'chat-files' then exists (select 1 from messages where file_path = p_path)
    when 'media' then exists (select 1 from messages where media_path = p_path)
      or exists (select 1 from feed_posts where right(media_url, length(p_path) + 7) = '/media/' || p_path)
      or exists (select 1 from prayer_notes where right(media_url, length(p_path) + 7) = '/media/' || p_path)
    when 'feed-photos' then exists (select 1 from feed_posts where right(photo_url, length(p_path) + 13) = '/feed-photos/' || p_path)
      or exists (select 1 from prayer_notes where right(photo_url, length(p_path) + 13) = '/feed-photos/' || p_path)
      or exists (select 1 from world_map_activities a where right(a.avatar_url, length(p_path) + 13) = '/feed-photos/' || p_path
        or exists (select 1 from unnest(a.image_urls) u where right(u, length(p_path) + 13) = '/feed-photos/' || p_path))
    else true end;
$function$;
revoke execute on function public.is_storage_file_in_use(text, text) from public, anon;
grant execute on function public.is_storage_file_in_use(text, text) to authenticated;

-- Löschen brauchte bisher eine Lese-Regel, die es für diese Ordner nie gab: `remove()` lief ins Leere.
-- Nur Dateien, die nirgends mehr gezeigt werden (sonst fehlte beim Abbrechen einer Bearbeitung das Bild).
drop policy if exists "Eigene ungenutzte Dateien" on storage.objects;
create policy "Eigene ungenutzte Dateien" on storage.objects for select to authenticated
  using (bucket_id in ('chat-files', 'chat-photos', 'feed-photos', 'media')
    and owner_id = (select auth.uid())::text and not public.is_storage_file_in_use(bucket_id, name));

-- „Einmal ansehen“: beim Öffnen löscht das Gerät der empfangenden Person die Datei
create or replace function public.can_remove_view_once(p_path text) returns boolean
language sql stable security definer set search_path to 'public' as $function$
  select exists (select 1 from messages m
      join conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = (select auth.uid())
      where m.image_path = p_path and m.is_view_once and m.viewed_at is null and m.sender_id <> (select auth.uid()))
    and not exists (select 1 from messages m where m.image_path = p_path and not m.is_view_once);
$function$;
revoke execute on function public.can_remove_view_once(text) from public, anon;
grant execute on function public.can_remove_view_once(text) to authenticated;
drop policy if exists "Einmal-Fotos sehen beim Entfernen" on storage.objects;
create policy "Einmal-Fotos sehen beim Entfernen" on storage.objects for select to authenticated
  using (bucket_id = 'chat-photos' and public.can_remove_view_once(name));
drop policy if exists "Einmal-Fotos nach dem Ansehen entfernen" on storage.objects;
create policy "Einmal-Fotos nach dem Ansehen entfernen" on storage.objects for delete to authenticated
  using (bucket_id = 'chat-photos' and public.can_remove_view_once(name));

-- 10) Gesperrte Konten: bisher nur für Beiträge, Kommentare, eigene Gebete und Nachrichten durchgesetzt
do $do$
declare t text;
begin
  foreach t in array array['prayer_notes','prayer_requests','prayer_updates','prayer_goals','person_storyline','creeds','creed_comments',
    'bible_notes','bible_note_comments','world_map_activities','community_questions','community_challenges','community_challenge_comments',
    'community_documents','community_events','community_join_requests','call_rooms','call_room_messages','study_log_entries',
    'friendships','feed_reposts','communities'] loop
    execute format('drop policy if exists %I on public.%I', 'banned_cannot_insert', t);
    execute format('create policy %I on public.%I as restrictive for insert to authenticated with check ((select not public.is_user_banned()))', 'banned_cannot_insert', t);
  end loop;
  -- Öffentliche Texte auch nicht nachträglich umschreiben
  foreach t in array array['feed_posts','feed_comments','community_posts','personal_prayer_requests','prayer_notes','creeds','bible_notes','world_map_activities','communities'] loop
    execute format('drop policy if exists %I on public.%I', 'banned_cannot_update', t);
    execute format('create policy %I on public.%I as restrictive for update to authenticated using (true) with check ((select not public.is_user_banned()))', 'banned_cannot_update', t);
  end loop;
end $do$;

create or replace function public.create_community(p_name text, p_description text, p_invite_code text, p_is_public boolean default false)
 returns json language plpgsql security definer set search_path to 'public' as $function$
declare
  v_community communities%rowtype;
begin
  if auth.uid() is null or public.is_user_banned() then raise exception 'not_allowed' using errcode = '42501'; end if;
  insert into communities (name, description, invite_code, is_public, created_by)
  values (p_name, p_description, p_invite_code, p_is_public, auth.uid())
  returning * into v_community;
  insert into community_members (community_id, user_id, role)
  values (v_community.id, auth.uid(), 'admin');
  return row_to_json(v_community);
end;
$function$;

