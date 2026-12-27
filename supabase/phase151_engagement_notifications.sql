-- ─────────────────────────────────────────────────────────────
-- phase151: Benachrichtigen, wenn jemand reagiert
--
-- Likes/🙏/Amen/Reposts und Kommentare auf Beiträge, Gebete und Kommentare für
-- persönliche Anliegen („Anna hat für dich gebetet“). Alles läuft über
-- _notify_bundled(): solange die Benachrichtigung ungelesen ist, werden weitere
-- Personen in dieselbe Zeile gebündelt („Anna und 3 weitere …“) – ein Push statt vieler.
-- ─────────────────────────────────────────────────────────────

-- Basis = Live-Liste vom 27.12.2026 + neue Typen (auch für phase152/153)
alter table public.notifications drop constraint if exists notifications_type_check,
  add constraint notifications_type_check check (type = any (array[
    'oikos_entry','prayer_log','prayer_shared','community_invite','connection_request','connection_accepted',
    'friend_request','friend_accepted','community_event','birthday','feed_post','prayer_reminder',
    'sibling_requests_reminder','weekly_digest','bible_note_comment','message','community_join_request',
    'community_join_decision','community_question','community_answer','study_reminder','feedback_reply',
    'community_link_request','community_link_decision','mentor_request','mentor_decision','mentor_application',
    'mentor_review','community_challenge',
    'post_reaction','post_comment','prayer_comment','prayer_chain','live_prayer'
  ]));

create index if not exists idx_notifications_bundle on public.notifications (user_id, (data->>'bundle')) where data ? 'bundle';

-- Spiegelt die SELECT-Policies für eine beliebige Person (Trigger prüfen je Empfänger)
create or replace function public._can_see_post_as(p_uid uuid, p_post uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from feed_posts p
    where p.id = p_post and p.moderation_deleted_at is null and p.moderation_hidden_at is null
      and (p.author_id = p_uid or (not _blocked_between(p_uid, p.author_id) and case p.visibility_mode
        when 'specific_include' then p_uid = any (coalesce(p.visibility_user_ids, '{}'::uuid[]))
        when 'public' then not (p_uid = any (coalesce(p.excluded_user_ids, '{}'::uuid[])))
        when 'siblings' then not (p_uid = any (coalesce(p.excluded_user_ids, '{}'::uuid[]))) and _are_siblings(p_uid, p.author_id)
        when 'communities' then not (p_uid = any (coalesce(p.excluded_user_ids, '{}'::uuid[])))
          and exists (select 1 from feed_post_communities f join community_members cm on cm.community_id = f.community_id
                      where f.post_id = p.id and cm.user_id = p_uid)
        else false end)));
$$;

create or replace function public._can_see_prayer_as(p_uid uuid, p_request uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from personal_prayer_requests r
    where r.id = p_request and r.moderation_deleted_at is null and r.moderation_hidden_at is null
      and (r.owner_id = p_uid or (not _blocked_between(p_uid, r.owner_id) and (
        r.visibility = 'public'
        or (r.visibility = 'community' and exists (select 1 from community_members cm where cm.community_id = r.visibility_community_id and cm.user_id = p_uid))
        or (r.visibility = 'siblings' and _are_siblings(p_uid, r.owner_id)
            and (coalesce(cardinality(r.visibility_user_ids), 0) = 0 or p_uid = any (r.visibility_user_ids)))))));
$$;

-- p_quiet: So lange löst dieselbe Person für dasselbe Bündel nichts Neues aus (0 = immer)
create or replace function public._notify_bundled(
  p_user uuid, p_actor uuid, p_type text, p_bundle text,
  p_one text, p_many text, p_body text, p_data jsonb, p_quiet interval default interval '0')
returns void language plpgsql security definer set search_path to 'public' as $$
declare n record; v_actors jsonb; v_count int; v_name text; v_who text; v_data jsonb;
begin
  if p_user is null or p_actor is null or p_user = p_actor or _blocked_between(p_user, p_actor) or is_user_banned(p_actor) then return; end if;
  if p_quiet > interval '0' and exists (
    select 1 from notifications
    where user_id = p_user and type = p_type and data->>'bundle' = p_bundle
      and created_at > now() - p_quiet and data->'actors' ? p_actor::text) then return; end if;

  v_name := coalesce(_display_name(p_actor), 'Jemand');
  v_data := coalesce(p_data, '{}'::jsonb) || jsonb_build_object('bundle', p_bundle, 'sender_id', p_actor);

  select id, data into n from notifications
  where user_id = p_user and type = p_type and data->>'bundle' = p_bundle
    and is_read is not true and created_at > now() - interval '24 hours'
  order by created_at desc limit 1 for update;

  if found then
    select jsonb_build_array(p_actor::text) || coalesce(jsonb_agg(x.v order by x.i) filter (where x.i <= 99), '[]'::jsonb)
      into v_actors from jsonb_array_elements_text(coalesce(n.data->'actors', '[]'::jsonb)) with ordinality x(v, i) where x.v <> p_actor::text;
    v_count := jsonb_array_length(v_actors);
    v_who := case when v_count = 2 then v_name || ' und ' || coalesce(_display_name((v_actors->>1)::uuid), 'jemand') else v_name || ' und ' || (v_count - 1) || ' weitere' end;
    update notifications
    set title = left(case when v_count > 1 then format(p_many, v_who) else format(p_one, v_name) end, 200),
        body = left(p_body, 240), data = n.data || v_data || jsonb_build_object('actors', v_actors), created_at = now()
    where id = n.id;
  else
    insert into notifications (user_id, type, title, body, data)
    values (p_user, p_type, left(format(p_one, v_name), 200), left(p_body, 240), v_data || jsonb_build_object('actors', jsonb_build_array(p_actor::text)));
  end if;
end $$;

create or replace function public._post_snippet(p feed_posts)
returns text language sql immutable set search_path to 'public' as $$
  select '„' || coalesce(nullif(left(regexp_replace(coalesce(nullif(btrim(p.title), ''), p.body, ''), '\s+', ' ', 'g'), 90), ''),
    case p.media_type when 'audio' then 'Sprachnachricht' when 'video' then 'Video' else 'Foto' end) || '“';
$$;

create or replace function public.notify_on_post_reaction()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare p feed_posts; v_kind text := case when tg_table_name = 'feed_reposts' then 'repost' else to_jsonb(new)->>'type' end;
begin
  select * into p from feed_posts where id = new.post_id;
  if p.id is null then return new; end if;
  perform _notify_bundled(p.author_id, new.user_id, 'post_reaction', 'post:' || p.id,
    case v_kind when 'prayer' then '%s betet mit 🙏' when 'amen' then '%s sagt Amen zu deinem Beitrag 🙌'
                when 'repost' then '%s hat deinen Beitrag repostet 🔁' else '%s gefällt dein Beitrag ❤️' end,
    '%s haben auf deinen Beitrag reagiert ❤️', _post_snippet(p),
    jsonb_build_object('post_id', p.id, 'reaction', v_kind, 'url', '/feed/post/' || p.id), interval '7 days');
  return new;
exception when others then
  raise warning 'notify_on_post_reaction: %', sqlerrm;
  return new;
end $$;

create or replace function public.notify_on_feed_comment()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare p feed_posts; v_parent uuid; v_data jsonb; v_body text;
begin
  select * into p from feed_posts where id = new.post_id;
  if p.id is null then return new; end if;
  v_body := coalesce(nullif(btrim(new.body), ''), '…');
  v_data := jsonb_build_object('post_id', p.id, 'comment_id', new.id, 'url', '/feed/post/' || p.id);
  if new.parent_id is not null then select author_id into v_parent from feed_comments where id = new.parent_id; end if;
  if v_parent is not null and _can_see_post_as(v_parent, p.id) then
    perform _notify_bundled(v_parent, new.author_id, 'post_comment', 'reply:' || new.parent_id, '%s hat dir geantwortet 💬', '%s haben dir geantwortet 💬', v_body, v_data);
  end if;
  if p.author_id is distinct from v_parent then
    perform _notify_bundled(p.author_id, new.author_id, 'post_comment', 'comment:' || p.id, '%s hat deinen Beitrag kommentiert 💬', '%s haben deinen Beitrag kommentiert 💬', v_body, v_data);
  end if;
  return new;
exception when others then
  raise warning 'notify_on_feed_comment: %', sqlerrm;
  return new;
end $$;

create or replace function public.notify_on_personal_prayer_log()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare r personal_prayer_requests;
begin
  select * into r from personal_prayer_requests where id = new.request_id;
  if r.id is null then return new; end if;
  perform _notify_bundled(r.owner_id, new.user_id, 'prayer_log', 'prayer:' || r.id, '%s hat für dich gebetet 🙏', '%s haben für dich gebetet 🙏',
    'Für dein Anliegen „' || left(coalesce(r.title, '…'), 120) || '“', jsonb_build_object('request_id', r.id, 'url', '/prayer/' || r.id), interval '20 hours');
  return new;
exception when others then
  raise warning 'notify_on_personal_prayer_log: %', sqlerrm;
  return new;
end $$;

-- Oikos-Gebete: gleicher Text wie bisher, jetzt gebündelt und mit Link für den Push
create or replace function public.notify_on_prayer_log()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v record;
begin
  select om.user_id as owner_id, om.id as map_id, op.id as person_id, op.name as person_name, pr.title into v
  from prayer_requests pr join oikos_people op on op.id = pr.person_id join oikos_maps om on om.id = op.map_id
  where pr.id = new.prayer_request_id;
  if v.owner_id is null then return new; end if;
  perform _notify_bundled(v.owner_id, new.user_id, 'prayer_log', 'oikos:' || new.prayer_request_id, '%s hat gebetet 🙏', '%s haben gebetet 🙏',
    'Für ' || coalesce(v.person_name, 'eine Person') || ': „' || coalesce(v.title, '…') || '“',
    jsonb_build_object('map_id', v.map_id, 'person_id', v.person_id, 'map_owner_id', v.owner_id, 'url', '/map/' || v.map_id || '?openPerson=' || v.person_id), interval '20 hours');
  return new;
exception when others then
  raise warning 'notify_on_prayer_log: %', sqlerrm;
  return new;
end $$;

create or replace function public.notify_on_prayer_note()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_owner uuid; v_title text; v_url text; v_parent uuid; v_body text; v_data jsonb;
begin
  if new.request_id is not null then
    select owner_id, title into v_owner, v_title from personal_prayer_requests where id = new.request_id;
    v_url := '/prayer/' || new.request_id;
  else
    select om.user_id, pr.title, '/map/' || om.id || '?openPerson=' || op.id into v_owner, v_title, v_url
    from prayer_requests pr join oikos_people op on op.id = pr.person_id join oikos_maps om on om.id = op.map_id where pr.id = new.prayer_request_id;
  end if;
  if v_owner is null then return new; end if;
  v_body := coalesce(nullif(btrim(new.text), ''), case when new.media_type = 'audio' then '🎙️ Sprachnachricht' when new.photo_url is not null then '📷 Foto' else 'Zu: ' || coalesce(v_title, '…') end);
  v_data := jsonb_strip_nulls(jsonb_build_object('request_id', new.request_id, 'note_id', new.id, 'url', v_url));
  -- Antwort: nur, wenn die Person sie auch sehen darf (öffentliche Notiz an sichtbarem Anliegen)
  if new.reply_to_id is not null and new.is_public and new.request_id is not null then
    select author_id into v_parent from prayer_notes where id = new.reply_to_id;
    if v_parent is distinct from v_owner and _can_see_prayer_as(v_parent, new.request_id) then
      perform _notify_bundled(v_parent, new.author_id, 'prayer_comment', 'note-reply:' || new.reply_to_id, '%s hat dir geantwortet 💬', '%s haben dir geantwortet 💬', v_body, v_data);
    end if;
  end if;
  perform _notify_bundled(v_owner, new.author_id, 'prayer_comment', 'note:' || coalesce(new.request_id, new.prayer_request_id),
    case when new.request_id is not null then '%s hat zu deinem Anliegen geschrieben 💬' else '%s hat zu einem Anliegen geschrieben 💬' end,
    case when new.request_id is not null then '%s haben zu deinem Anliegen geschrieben 💬' else '%s haben zu einem Anliegen geschrieben 💬' end, v_body, v_data);
  return new;
exception when others then
  raise warning 'notify_on_prayer_note: %', sqlerrm;
  return new;
end $$;

revoke execute on function public._can_see_post_as(uuid, uuid), public._can_see_prayer_as(uuid, uuid), public._post_snippet(feed_posts),
  public._notify_bundled(uuid, uuid, text, text, text, text, text, jsonb, interval), public.notify_on_post_reaction(), public.notify_on_feed_comment(),
  public.notify_on_personal_prayer_log(), public.notify_on_prayer_note() from public, anon, authenticated;

create or replace trigger trg_notify_post_reaction after insert on public.feed_reactions for each row execute function public.notify_on_post_reaction();
create or replace trigger trg_notify_post_repost after insert on public.feed_reposts for each row execute function public.notify_on_post_reaction();
create or replace trigger trg_notify_feed_comment after insert on public.feed_comments for each row execute function public.notify_on_feed_comment();
create or replace trigger trg_notify_personal_prayer after insert on public.personal_prayer_logs for each row execute function public.notify_on_personal_prayer_log();
create or replace trigger trg_notify_prayer_note after insert on public.prayer_notes for each row execute function public.notify_on_prayer_note();
