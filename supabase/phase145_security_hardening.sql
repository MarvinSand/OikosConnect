-- phase145: Sicherheits-Härtung nach Audit (Dez. 2026)
-- Muster: Guard-Trigger sind SECURITY INVOKER. Bei direkten Client-Schreibzugriffen ist current_user = 'authenticated';
-- läuft der Zugriff über eine SECURITY-DEFINER-RPC (Eigentümer postgres) oder die Service-Role, greift der Guard nicht.
-- Idempotent.

-- ─── 1) Communities: niemand macht sich selbst zum Admin ───
alter policy "Offener Beitritt" on public.community_members
  with check (
    user_id = (select auth.uid()) and role = 'member' and history_visible_from is null
    and exists (select 1 from public.communities c
                where c.id = community_members.community_id and c.is_public = true and c.join_mode = 'open')
  );

create or replace function public.guard_community_members_client() returns trigger
language plpgsql set search_path to 'public' as $$
declare r public.community_members := old;
begin
  if current_user <> 'authenticated' then return new; end if;
  r.role := new.role;            -- Admins ändern nur die Rolle
  return r;
end $$;
create or replace trigger trg_guard_community_members_client before update on public.community_members
  for each row execute function public.guard_community_members_client();

create or replace function public.guard_communities_client() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'INSERT' then
    new.region_key := null;
  else
    new.id := old.id; new.region_key := old.region_key; new.created_by := old.created_by; new.created_at := old.created_at;
  end if;
  return new;
end $$;
create or replace trigger trg_guard_communities_client before insert or update on public.communities
  for each row execute function public.guard_communities_client();

-- Einladungscode umgeht „Mit Anfrage“ nicht mehr
create or replace function public.join_community_by_code(p_code text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v_uid uuid := auth.uid();
  v_c communities%rowtype;
begin
  if v_uid is null then raise exception 'Nicht angemeldet'; end if;
  select * into v_c from communities where invite_code = upper(trim(p_code));
  if v_c.id is null then raise exception 'Kein gültiger Code'; end if;
  if exists (select 1 from community_members where community_id = v_c.id and user_id = v_uid) then
    raise exception 'Du bist bereits in dieser Community';
  end if;
  if v_c.is_public and v_c.join_mode = 'request' then
    raise exception 'Diese Community nimmt neue Mitglieder nur per Anfrage auf';
  end if;
  insert into community_members (community_id, user_id, role) values (v_c.id, v_uid, 'member');
  return jsonb_build_object('id', v_c.id, 'name', v_c.name);
end $$;

-- ─── 2) Freundschaften: nur die angefragte Person kann annehmen ───
alter policy "Anfrage senden" on public.friendships
  with check ((select auth.uid()) = requester_id and status = 'pending' and requester_id <> addressee_id);
alter policy "Anfrage annehmen/ablehnen" on public.friendships
  using ((select auth.uid()) = addressee_id) with check ((select auth.uid()) = addressee_id);

create or replace function public.guard_friendships_client() returns trigger
language plpgsql set search_path to 'public' as $$
declare r public.friendships := old;
begin
  if current_user <> 'authenticated' then return new; end if;
  r.status := new.status;
  return r;
end $$;
create or replace trigger trg_guard_friendships_client before update on public.friendships
  for each row execute function public.guard_friendships_client();

-- ─── 3) Chats: Mitgliedschaft und Nachrichten lassen sich nicht in fremde Unterhaltungen verschieben ───
create or replace function public.guard_conversation_members_client() returns trigger
language plpgsql set search_path to 'public' as $$
declare r public.conversation_members := old;
begin
  if current_user <> 'authenticated' then return new; end if;
  r.last_read_at := new.last_read_at;
  return r;
end $$;
create or replace trigger trg_guard_conversation_members_client before update on public.conversation_members
  for each row execute function public.guard_conversation_members_client();

create or replace function public.guard_messages_client() returns trigger
language plpgsql set search_path to 'public' as $$
declare r public.messages := old;
begin
  if current_user <> 'authenticated' then return new; end if;
  r.text := new.text; r.bible_verse_text := new.bible_verse_text; r.is_deleted := new.is_deleted;
  r.is_pinned := new.is_pinned; r.pinned_at := new.pinned_at; r.pinned_by := new.pinned_by;
  return r;
end $$;
create or replace trigger trg_guard_messages_client before update on public.messages
  for each row execute function public.guard_messages_client();

-- ─── 4) Events: Sichtbarkeit gilt auch für Beitritt, Teilnehmerliste und Chat ───
create or replace function public.can_see_activity(p_activity_id uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from world_map_activities a
    where a.id = p_activity_id
      and (a.author_id = (select auth.uid())
        or (not public.is_blocked_pair(a.author_id) and (
             a.visibility_mode = 'public'
          or (a.visibility_mode = 'specific' and (select auth.uid()) = any(a.visibility_user_ids))
          or (a.visibility_mode = 'siblings' and exists (select 1 from friendships f where f.status = 'accepted'
                and ((f.requester_id = a.author_id and f.addressee_id = (select auth.uid()))
                  or (f.addressee_id = a.author_id and f.requester_id = (select auth.uid())))))
          or (a.visibility_mode = 'communities' and public.can_see_activity_communities(a.id))
          or exists (select 1 from activity_participants p where p.activity_id = a.id and p.user_id = (select auth.uid()))
        )))
  );
$$;
revoke execute on function public.can_see_activity(uuid) from public, anon;
grant execute on function public.can_see_activity(uuid) to authenticated, service_role;

alter policy "Participants: insert own" on public.activity_participants
  with check ((select auth.uid()) = user_id and is_admin = false and public.can_see_activity(activity_id));
alter policy "Auth read participants" on public.activity_participants
  using (user_id = (select auth.uid()) or exists (select 1 from public.world_map_activities a where a.id = activity_participants.activity_id));
alter policy "ac readable" on public.activity_communities
  using (exists (select 1 from public.world_map_activities a where a.id = activity_communities.activity_id));

create or replace function public.protect_activity_author() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if tg_op = 'UPDATE' then
    if new.author_id is distinct from old.author_id then new.author_id := old.author_id; end if;
    if current_user = 'authenticated' then new.id := old.id; new.conversation_id := old.conversation_id; end if;
  elsif current_user = 'authenticated' then
    new.conversation_id := null;  -- Chat legt nur join_activity() an
  end if;
  return new;
end $$;
create or replace trigger trg_protect_activity_insert before insert on public.world_map_activities
  for each row execute function public.protect_activity_author();

-- Chat eines Events holen/anlegen – nur eine Unterhaltung, die wirklich zu diesem Event gehört
create or replace function public._activity_conversation(p_activity_id uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare v_conv_id uuid;
begin
  select c.id into v_conv_id from world_map_activities a
    join conversations c on c.id = a.conversation_id and c.type = 'activity' and c.activity_id = a.id
    where a.id = p_activity_id;
  if v_conv_id is null then
    insert into conversations(type, activity_id) values ('activity', p_activity_id) returning id into v_conv_id;
    update world_map_activities set conversation_id = v_conv_id where id = p_activity_id;
  end if;
  return v_conv_id;
end $$;
revoke execute on function public._activity_conversation(uuid) from public, anon, authenticated;

create or replace function public.join_activity(p_activity_id uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare v_conv_id uuid;
begin
  if auth.uid() is null or not public.can_see_activity(p_activity_id) then raise exception 'Event nicht gefunden'; end if;
  insert into activity_participants(activity_id, user_id) values (p_activity_id, auth.uid())
    on conflict (activity_id, user_id) do nothing;
  v_conv_id := public._activity_conversation(p_activity_id);
  insert into conversation_members(conversation_id, user_id) values (v_conv_id, auth.uid())
    on conflict (conversation_id, user_id) do nothing;
  return v_conv_id;
end $$;

create or replace function public.join_activity_chat(p_activity_id uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare v_conv_id uuid;
begin
  if auth.uid() is null or not public.can_see_activity(p_activity_id) then raise exception 'Event nicht gefunden'; end if;
  v_conv_id := public._activity_conversation(p_activity_id);
  insert into conversation_members(conversation_id, user_id) values (v_conv_id, auth.uid())
    on conflict (conversation_id, user_id) do nothing;
  return v_conv_id;
end $$;

-- ─── 5) Profile: private Spalten sind für andere nicht mehr lesbar ───
-- Eigene Werte: get_my_profile(); fremde nur über die geprüften RPCs (get_world_map_users, get_visible_birthdays).
-- ACHTUNG: Neue Spalten auf profiles brauchen ab jetzt ein eigenes GRANT SELECT (spalte) … TO authenticated.
do $$
declare cols text;
begin
  revoke select on public.profiles from authenticated;
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'profiles'
    and column_name not in ('address_full','address_street','address_district','address_state','latitude','longitude',
                            'city_lat','city_lng','location','birthday','youversion_email','youversion_yvp_id','push_subscription');
  execute format('grant select (%s) on public.profiles to authenticated', cols);
end $$;

-- YouVersion-Verknüpfung setzt nur die Edge Function (Service-Role)
create or replace function public.guard_profiles_client() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'INSERT' then
    new.youversion_connected := false; new.youversion_yvp_id := null; new.youversion_email := null;
  else
    new.id := old.id; new.created_at := old.created_at;
    new.youversion_connected := old.youversion_connected; new.youversion_yvp_id := old.youversion_yvp_id; new.youversion_email := old.youversion_email;
  end if;
  return new;
end $$;
create or replace trigger trg_guard_profiles_client before insert or update on public.profiles
  for each row execute function public.guard_profiles_client();

-- ─── 6) Moderation und Zähler nicht vom Autor überschreibbar ───
create or replace function public.guard_moderation_client() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'INSERT' then
    new.moderation_hidden_at := null; new.moderation_hidden_by := null; new.moderation_deleted_at := null; new.moderation_deleted_by := null;
    if tg_table_name = 'feed_posts' then new.view_count := 0; new.bookmark_count := 0; end if;
    if tg_table_name = 'feed_comments' then new.like_count := 0; new.repost_count := 0; new.bookmark_count := 0; end if;
  else
    new.moderation_hidden_at := old.moderation_hidden_at; new.moderation_hidden_by := old.moderation_hidden_by;
    new.moderation_deleted_at := old.moderation_deleted_at; new.moderation_deleted_by := old.moderation_deleted_by;
    if tg_table_name = 'feed_posts' then new.view_count := old.view_count; new.bookmark_count := old.bookmark_count; end if;
    if tg_table_name = 'feed_comments' then
      new.like_count := old.like_count; new.repost_count := old.repost_count; new.bookmark_count := old.bookmark_count; new.post_id := old.post_id;
    end if;
  end if;
  return new;
end $$;
create or replace trigger trg_guard_moderation_client before insert or update on public.feed_posts
  for each row execute function public.guard_moderation_client();
create or replace trigger trg_guard_moderation_client before insert or update on public.feed_comments
  for each row execute function public.guard_moderation_client();
create or replace trigger trg_guard_moderation_client before insert or update on public.personal_prayer_requests
  for each row execute function public.guard_moderation_client();

-- Gemeinde-Fragen: beim Antworten bleiben Frage, Fragesteller und Community unverändert
create or replace function public.guard_community_questions_client() returns trigger
language plpgsql set search_path to 'public' as $$
declare r public.community_questions := old;
begin
  if current_user <> 'authenticated' then return new; end if;
  r.answer := new.answer; r.status := new.status; r.answered_at := new.answered_at; r.answered_by := auth.uid();
  return r;
end $$;
create or replace trigger trg_guard_community_questions_client before update on public.community_questions
  for each row execute function public.guard_community_questions_client();

-- ─── 7) Kommentare, Reaktionen, Notizen, Logs folgen der Sichtbarkeit des Beitrags/Gebets ───
-- (Unterabfragen laufen mit der RLS der Zieltabelle)
alter policy "Auth read comments" on public.feed_comments using (exists (select 1 from public.feed_posts p where p.id = feed_comments.post_id));
alter policy "Auth read feed reactions" on public.feed_reactions using (exists (select 1 from public.feed_posts p where p.id = feed_reactions.post_id));
alter policy "Auth read feed reposts" on public.feed_reposts using (exists (select 1 from public.feed_posts p where p.id = feed_reposts.post_id));
alter policy "Auth read feed comment likes" on public.feed_comment_likes using (exists (select 1 from public.feed_comments c where c.id = feed_comment_likes.comment_id));
alter policy "Auth read feed comment reposts" on public.feed_comment_reposts using (exists (select 1 from public.feed_comments c where c.id = feed_comment_reposts.comment_id));
alter policy "Auth users read all logs" on public.prayer_logs using (exists (select 1 from public.prayer_requests r where r.id = prayer_logs.prayer_request_id));
alter policy "Read prayer_notes" on public.prayer_notes using (
  author_id = (select auth.uid())
  or (is_public = true and (exists (select 1 from public.personal_prayer_requests p where p.id = prayer_notes.request_id)
                         or exists (select 1 from public.prayer_requests r where r.id = prayer_notes.prayer_request_id)))
  or exists (select 1 from public.personal_prayer_requests p where p.id = prayer_notes.request_id and p.owner_id = (select auth.uid()))
  or exists (select 1 from public.prayer_requests r where r.id = prayer_notes.prayer_request_id and r.owner_id = (select auth.uid()))
);
alter policy "Shared map place connections readable" on public.person_place_connections using (
  exists (select 1 from public.oikos_places pl join public.oikos_maps m on m.id = pl.map_id
          where pl.id = person_place_connections.place_id)
);

-- ─── 8) Benachrichtigungen verraten keine privaten Inhalte ───
create or replace function public._are_siblings(a uuid, b uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from friendships f where f.status = 'accepted'
    and ((f.requester_id = a and f.addressee_id = b) or (f.addressee_id = a and f.requester_id = b)));
$$;
create or replace function public._blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from user_blocks x where (x.blocker_id = a and x.blocked_id = b) or (x.blocker_id = b and x.blocked_id = a));
$$;
revoke execute on function public._are_siblings(uuid, uuid) from public, anon, authenticated;
revoke execute on function public._blocked_between(uuid, uuid) from public, anon, authenticated;

create or replace function public.notify_on_feed_post() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v_author_name text;
begin
  select full_name into v_author_name from profiles where id = new.author_id;
  insert into notifications (user_id, type, title, body, data)
  select np.user_id, 'feed_post',
    coalesce(v_author_name, 'Jemand') || ' hat etwas im Feed geteilt 📝',
    left(coalesce(new.title, new.body), 140),
    jsonb_build_object('post_id', new.id, 'author_id', new.author_id)
  from notification_preferences np
  where np.target_user_id = new.author_id and np.notify_feed_posts = true and np.user_id <> new.author_id
    and not (np.user_id = any(coalesce(new.excluded_user_ids, array[]::uuid[])))
    and not public._blocked_between(np.user_id, new.author_id)
    and case new.visibility_mode
          when 'public' then true
          when 'siblings' then public._are_siblings(np.user_id, new.author_id)
          when 'specific_include' then np.user_id = any(coalesce(new.visibility_user_ids, array[]::uuid[]))
          else false   -- 'communities': siehe notify_on_feed_post_community (Zuordnung entsteht erst nach dem Beitrag)
        end;
  return new;
exception when others then
  return new;
end $$;

create or replace function public.notify_on_feed_post_community() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v_p feed_posts%rowtype; v_author_name text;
begin
  select * into v_p from feed_posts where id = new.post_id;
  if v_p.id is null or v_p.visibility_mode <> 'communities' or v_p.created_at < now() - interval '10 minutes' then return new; end if;
  select full_name into v_author_name from profiles where id = v_p.author_id;
  insert into notifications (user_id, type, title, body, data)
  select np.user_id, 'feed_post',
    coalesce(v_author_name, 'Jemand') || ' hat etwas im Feed geteilt 📝',
    left(coalesce(v_p.title, v_p.body), 140),
    jsonb_build_object('post_id', v_p.id, 'author_id', v_p.author_id)
  from notification_preferences np
  join community_members cm on cm.user_id = np.user_id and cm.community_id = new.community_id
  where np.target_user_id = v_p.author_id and np.notify_feed_posts = true and np.user_id <> v_p.author_id
    and not (np.user_id = any(coalesce(v_p.excluded_user_ids, array[]::uuid[])))
    and not public._blocked_between(np.user_id, v_p.author_id)
    and not exists (select 1 from notifications n where n.user_id = np.user_id and n.type = 'feed_post' and n.data->>'post_id' = v_p.id::text);
  return new;
exception when others then
  return new;
end $$;
create or replace trigger on_feed_post_community_insert after insert on public.feed_post_communities
  for each row execute function public.notify_on_feed_post_community();

create or replace function public.notify_on_prayer_request() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v_map_owner_id uuid; v_map_id uuid; v_person_name text; v_owner_name text; v_adder_name text;
begin
  select om.user_id, om.id, op.name into v_map_owner_id, v_map_id, v_person_name
  from oikos_people op join oikos_maps om on om.id = op.map_id where op.id = new.person_id;
  if v_map_owner_id is null then return new; end if;
  select full_name into v_adder_name from profiles where id = new.owner_id;
  select full_name into v_owner_name from profiles where id = v_map_owner_id;

  if v_map_owner_id <> new.owner_id then
    insert into notifications (user_id, type, title, body, data)
    values (v_map_owner_id, 'prayer_shared',
      coalesce(v_adder_name, 'Jemand') || ' hat ein Anliegen hinzugefügt 🙏',
      'Für ' || coalesce(v_person_name, 'eine Person') || ': „' || coalesce(new.title, '…') || '"',
      jsonb_build_object('map_id', v_map_id, 'person_id', new.person_id, 'map_owner_id', v_map_owner_id));
  end if;

  insert into notifications (user_id, type, title, body, data)
  select np.user_id, 'prayer_shared',
    coalesce(v_owner_name, 'Jemand') || ' hat ein neues Anliegen 🙏',
    -- Name der Person nur, wenn die Karte für den Empfänger sichtbar ist
    'Für ' || case when public.is_map_visible_to(v_map_id, np.user_id) then coalesce(v_person_name, 'eine Person') else 'eine Person' end
      || ': „' || coalesce(new.title, '…') || '"',
    jsonb_build_object('map_id', v_map_id, 'person_id', new.person_id, 'map_owner_id', v_map_owner_id)
  from notification_preferences np
  where np.target_user_id = v_map_owner_id and np.notify_prayer_requests = true
    and np.user_id <> v_map_owner_id and np.user_id <> new.owner_id
    and not public._blocked_between(np.user_id, new.owner_id)
    and case new.visibility
          when 'public' then true
          when 'siblings' then public._are_siblings(np.user_id, new.owner_id)
          when 'specific_include' then np.user_id = any(coalesce(new.visibility_user_ids, array[]::uuid[]))
          when 'community' then exists (select 1 from community_members cm where cm.user_id = np.user_id
                                        and cm.community_id = any(coalesce(new.visibility_community_ids, array[]::uuid[])))
          else false
        end;
  return new;
exception when others then
  return new;
end $$;

create or replace function public.notify_on_oikos_entry() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v_map_owner_id uuid; v_kind text; v_owner_name text;
begin
  select om.user_id, om.kind into v_map_owner_id, v_kind from oikos_maps om where om.id = new.map_id;
  if v_map_owner_id is null or v_kind = 'siblings' then return new; end if;
  select full_name into v_owner_name from profiles where id = v_map_owner_id;
  insert into notifications (user_id, type, title, body, data)
  select np.user_id, 'oikos_entry',
    coalesce(v_owner_name, 'Jemand') || ' hat jemanden hinzugefügt 🗺',
    '„' || new.name || '" wurde zur OIKOS-Map hinzugefügt',
    jsonb_build_object('map_id', new.map_id, 'person_id', new.id, 'map_owner_id', v_map_owner_id)
  from notification_preferences np
  where np.target_user_id = v_map_owner_id and np.notify_oikos_entries = true and np.user_id <> v_map_owner_id
    and public.is_map_visible_to(new.map_id, np.user_id)
    and not public._blocked_between(np.user_id, v_map_owner_id);
  return new;
end $$;

-- ─── 9) Dokumente: Dateipfad muss zum Dokument gehören (sonst Zugriff auf fremde Dateien über office-wopi) ───
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'community_documents_path_scope') then
    alter table public.community_documents add constraint community_documents_path_scope check (
      storage_path is null or (
        starts_with(storage_path, coalesce(community_id, call_room_id)::text || '/' || id::text || '/')
        and position('..' in storage_path) = 0));
  end if;
end $$;

-- ─── 10) Gebetsziele: nur bei sichtbaren Zielen mitmachen ───
create or replace function public.contribute_to_prayer_goal(p_goal_id uuid, p_minutes integer default 0) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v_type text; v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select g.goal_type into v_type from prayer_goals g where g.id = p_goal_id and (
    g.created_by = v_uid or g.visibility = 'public'
    or (g.visibility = 'community' and exists (select 1 from community_members cm where cm.community_id = g.community_id and cm.user_id = v_uid))
    or (g.visibility = 'siblings' and public._are_siblings(g.created_by, v_uid))
    or (g.visibility = 'specific' and v_uid = any(g.visibility_user_ids)));
  if v_type is null then raise exception 'goal not found'; end if;
  if v_type = 'people' then
    if not exists (select 1 from prayer_goal_contributions where goal_id = p_goal_id and user_id = v_uid) then
      insert into prayer_goal_contributions (goal_id, user_id, minutes) values (p_goal_id, v_uid, 0);
    end if;
  else
    insert into prayer_goal_contributions (goal_id, user_id, minutes)
    values (p_goal_id, v_uid, least(1440, greatest(0, coalesce(p_minutes, 0))));
  end if;
  update prayer_goals g set
    participant_count = (select count(distinct user_id) from prayer_goal_contributions where goal_id = p_goal_id),
    current_value = case
      when g.goal_type = 'people' then (select count(distinct user_id) from prayer_goal_contributions where goal_id = p_goal_id)
      when g.goal_type = 'days' then (select count(distinct (created_at at time zone 'UTC')::date) from prayer_goal_contributions where goal_id = p_goal_id)
      else round((select coalesce(sum(minutes), 0) from prayer_goal_contributions where goal_id = p_goal_id) / 60.0, 1)
    end,
    updated_at = now()
  where g.id = p_goal_id;
end $$;

-- ─── 11) Storage: Upload nur in den eigenen Ordner, nur Bilder, Größenlimit ───
alter policy "feed-photos upload" on storage.objects
  with check (bucket_id = 'feed-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
alter policy "chat-photos upload" on storage.objects
  with check (bucket_id = 'chat-photos' and (storage.foldername(name))[2] = (select auth.uid())::text);
update storage.buckets set file_size_limit = 10485760,
  allowed_mime_types = array['image/webp','image/jpeg','image/png','image/gif','image/heic','image/heif','image/avif']
where id in ('avatars','feed-photos','chat-photos','community-avatars','community-banners','oikos-map-backgrounds','feedback-images');

-- ─── 12) Ausgeloggte dürfen nur die öffentlichen Vorschau-Funktionen aufrufen ───
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.prorettype <> 'trigger'::regtype
      and has_function_privilege('anon', p.oid, 'execute')
      and p.proname not in ('get_public_event_preview','get_public_gemeinde_preview','get_public_learn_preview','is_username_available')
  loop
    execute format('grant execute on function %s to authenticated, service_role', f);
    execute format('revoke execute on function %s from public, anon', f);
  end loop;
end $$;

alter function public.safe_uuid(text) set search_path to 'public';
alter function public.touch_community_document() set search_path to 'public';
alter function public.creeds_resolve_root() set search_path to 'public';
