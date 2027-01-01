-- phase163: Gebete wie Beiträge (Jan. 2027)
-- Herz, Repost und Merken für Gebete und ihre Kommentare, Antworten auf Kommentare als Thread.
-- Eine Tabelle für alles: action = was, genau eine der drei Spalten = worauf.

-- ─── 1) Herz, Repost, Merken ───
create table if not exists public.prayer_engagements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  action text not null check (action in ('like', 'repost', 'bookmark')),
  request_id uuid references public.personal_prayer_requests(id) on delete cascade,
  prayer_request_id uuid references public.prayer_requests(id) on delete cascade,
  note_id uuid references public.prayer_notes(id) on delete cascade,
  collection_id uuid references public.feed_bookmark_collections(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint prayer_engagements_one_target check (num_nonnulls(request_id, prayer_request_id, note_id) = 1),
  constraint prayer_engagements_collection check (collection_id is null or action = 'bookmark'),
  constraint prayer_engagements_personal_key unique (request_id, action, user_id),
  constraint prayer_engagements_oikos_key unique (prayer_request_id, action, user_id),
  constraint prayer_engagements_note_key unique (note_id, action, user_id)
);
create index if not exists prayer_engagements_user_idx on public.prayer_engagements (user_id, action, created_at desc);
create index if not exists prayer_engagements_collection_idx on public.prayer_engagements (collection_id) where collection_id is not null;

alter table public.prayer_engagements enable row level security;
revoke all on public.prayer_engagements from anon, authenticated;
grant select, insert, update, delete on public.prayer_engagements to authenticated;

-- Ob jemand das Gebet oder den Kommentar sieht, entscheidet die RLS des Ziels (Unterabfrage).
-- Gemerktes sieht nur die Person selbst.
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'prayer_engagements') then
    create policy "Read prayer engagements" on public.prayer_engagements for select to authenticated
      using (user_id = (select auth.uid()) or (action <> 'bookmark' and (
        exists (select 1 from public.personal_prayer_requests r where r.id = prayer_engagements.request_id)
        or exists (select 1 from public.prayer_requests r where r.id = prayer_engagements.prayer_request_id)
        or exists (select 1 from public.prayer_notes n where n.id = prayer_engagements.note_id))));
    create policy "Insert own prayer engagements" on public.prayer_engagements for insert to authenticated
      with check (user_id = (select auth.uid())
        and (exists (select 1 from public.personal_prayer_requests r where r.id = prayer_engagements.request_id)
          or exists (select 1 from public.prayer_requests r where r.id = prayer_engagements.prayer_request_id)
          or exists (select 1 from public.prayer_notes n where n.id = prayer_engagements.note_id))
        and (collection_id is null or exists (select 1 from public.feed_bookmark_collections c where c.id = prayer_engagements.collection_id)));
    create policy "Update own prayer engagements" on public.prayer_engagements for update to authenticated
      using (user_id = (select auth.uid()))
      with check (user_id = (select auth.uid())
        and (exists (select 1 from public.personal_prayer_requests r where r.id = prayer_engagements.request_id)
          or exists (select 1 from public.prayer_requests r where r.id = prayer_engagements.prayer_request_id)
          or exists (select 1 from public.prayer_notes n where n.id = prayer_engagements.note_id))
        and (collection_id is null or exists (select 1 from public.feed_bookmark_collections c where c.id = prayer_engagements.collection_id)));
    create policy "Delete own prayer engagements" on public.prayer_engagements for delete to authenticated
      using (user_id = (select auth.uid()));
    create policy "Hide blocked users" on public.prayer_engagements as restrictive for select to authenticated
      using (not public.is_blocked_pair(user_id));
    create policy banned_cannot_insert on public.prayer_engagements as restrictive for insert to authenticated
      with check ((select not public.is_user_banned()));
    create policy banned_cannot_update on public.prayer_engagements as restrictive for update to authenticated
      using (true) with check ((select not public.is_user_banned()));
  end if;
end $$;

-- ─── 2) Antworten als Thread ───
-- Wie bei Beiträgen: Mit dem Kommentar verschwinden auch die Antworten darauf.
alter table public.prayer_notes drop constraint if exists prayer_notes_reply_to_id_fkey,
  add constraint prayer_notes_reply_to_id_fkey foreign key (reply_to_id) references public.prayer_notes(id) on delete cascade;
create index if not exists prayer_notes_reply_to_idx on public.prayer_notes (reply_to_id) where reply_to_id is not null;

create or replace function public.is_own_prayer_note(p_note uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from prayer_notes where id = p_note and author_id = (select auth.uid()));
$$;
revoke execute on function public.is_own_prayer_note(uuid) from public, anon;
grant execute on function public.is_own_prayer_note(uuid) to authenticated;

-- Antworten gehören zum selben Gebet und nur unter Kommentare, die man sieht. Unter einem Kommentar
-- „nur für den Ersteller“ bleibt auch die Antwort in diesem Kreis. Ziel und Autor ändern sich nie.
create or replace function public.prayer_note_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_parent prayer_notes; v_me uuid := (select auth.uid()); v_owner uuid;
begin
  if tg_op = 'UPDATE' then
    new.author_id := old.author_id; new.request_id := old.request_id;
    new.prayer_request_id := old.prayer_request_id; new.reply_to_id := old.reply_to_id;
  end if;
  if new.reply_to_id is null then return new; end if;
  select * into v_parent from prayer_notes where id = new.reply_to_id;
  if v_parent.id is null or v_parent.request_id is distinct from new.request_id
     or v_parent.prayer_request_id is distinct from new.prayer_request_id then
    raise exception 'reply_target' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and v_me is not null then
    if is_blocked_pair(v_parent.author_id) then raise exception 'reply_target' using errcode = '42501'; end if;
    if v_parent.is_public is not true and v_parent.author_id <> v_me then
      select coalesce((select owner_id from personal_prayer_requests where id = new.request_id),
                      (select owner_id from prayer_requests where id = new.prayer_request_id)) into v_owner;
      if v_owner is distinct from v_me and not is_own_prayer_note(v_parent.reply_to_id) then
        raise exception 'reply_target' using errcode = '42501';
      end if;
    end if;
  end if;
  if v_parent.is_public is not true then new.is_public := false; end if;
  return new;
end $$;
revoke execute on function public.prayer_note_guard() from public, anon, authenticated;
create or replace trigger prayer_note_guard before insert or update on public.prayer_notes
  for each row execute function public.prayer_note_guard();

-- Zusätzlich lesbar: Antworten auf den eigenen Kommentar, solange das Gebet sichtbar ist
alter policy "Read prayer_notes" on public.prayer_notes using (
  author_id = (select auth.uid())
  or ((is_public = true or public.is_own_prayer_note(reply_to_id))
      and (exists (select 1 from public.personal_prayer_requests p where p.id = prayer_notes.request_id)
        or exists (select 1 from public.prayer_requests r where r.id = prayer_notes.prayer_request_id)))
  or exists (select 1 from public.personal_prayer_requests p where p.id = prayer_notes.request_id and p.owner_id = (select auth.uid()))
  or exists (select 1 from public.prayer_requests r where r.id = prayer_notes.prayer_request_id and r.owner_id = (select auth.uid())));

-- ─── 3) Zahlen für die Karten: zusätzlich Herz, Repost, eigenes Merken ───
create or replace function public.get_prayer_engagement(p_oikos_ids uuid[], p_personal_ids uuid[])
 returns jsonb language sql stable set search_path to 'public' as $function$
  select jsonb_build_object(
    'oikosLogs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'prayer_request_id', l.prayer_request_id, 'user_id', l.user_id, 'created_at', l.created_at,
        'profiles', case when p.id is null then null else jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name, 'is_christian', p.is_christian, 'avatar_url', p.avatar_url) end
      ) order by l.created_at desc)
      from public.prayer_logs l left join public.profiles p on p.id = l.user_id
      where l.prayer_request_id = any(coalesce(p_oikos_ids, '{}'::uuid[]))
    ), '[]'::jsonb),
    'personalLogs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'request_id', l.request_id, 'user_id', l.user_id, 'created_at', l.created_at,
        'profiles', case when p.id is null then null else jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name, 'is_christian', p.is_christian, 'avatar_url', p.avatar_url) end
      ) order by l.created_at desc)
      from public.personal_prayer_logs l left join public.profiles p on p.id = l.user_id
      where l.request_id = any(coalesce(p_personal_ids, '{}'::uuid[]))
    ), '[]'::jsonb),
    'oikosNotes', coalesce((
      select jsonb_agg(to_jsonb(n) || jsonb_build_object(
        'profiles', case when p.id is null then null else jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name, 'is_christian', p.is_christian, 'avatar_url', p.avatar_url) end
      ) order by n.created_at desc)
      from public.prayer_notes n left join public.profiles p on p.id = n.author_id
      where n.prayer_request_id = any(coalesce(p_oikos_ids, '{}'::uuid[]))
    ), '[]'::jsonb),
    'personalNotes', coalesce((
      select jsonb_agg(to_jsonb(n) || jsonb_build_object(
        'profiles', case when p.id is null then null else jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name, 'is_christian', p.is_christian, 'avatar_url', p.avatar_url) end
      ) order by n.created_at desc)
      from public.prayer_notes n left join public.profiles p on p.id = n.author_id
      where n.request_id = any(coalesce(p_personal_ids, '{}'::uuid[]))
    ), '[]'::jsonb),
    'engagements', coalesce((
      select jsonb_agg(jsonb_build_object('action', e.action, 'user_id', e.user_id, 'request_id', e.request_id, 'prayer_request_id', e.prayer_request_id))
      from public.prayer_engagements e
      where e.request_id = any(coalesce(p_personal_ids, '{}'::uuid[])) or e.prayer_request_id = any(coalesce(p_oikos_ids, '{}'::uuid[]))
    ), '[]'::jsonb)
  )
$function$;

-- ─── 4) Benachrichtigungen ───
-- Wie _can_see_prayer_as, für Oikos-Gebete (gleiche Regeln wie die RLS von prayer_requests)
create or replace function public._can_see_oikos_prayer_as(p_uid uuid, p_request uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from prayer_requests r
    where r.id = p_request and (r.owner_id = p_uid or (not _blocked_between(p_uid, r.owner_id) and (
      r.is_public
      or (r.visibility = 'siblings' and _are_siblings(p_uid, r.owner_id))
      or (r.visibility = 'community' and exists (select 1 from community_members cm where cm.user_id = p_uid and cm.community_id = any (coalesce(r.visibility_community_ids, '{}'::uuid[]))))
      or (r.visibility = 'specific_include' and p_uid = any (coalesce(r.visibility_user_ids, '{}'::uuid[])))))));
$$;

create or replace function public.notify_on_prayer_engagement()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_owner uuid; v_title text; v_id uuid := coalesce(new.request_id, new.prayer_request_id);
begin
  if v_id is null or new.action not in ('like', 'repost') then return new; end if;
  if new.request_id is not null then select owner_id, title into v_owner, v_title from personal_prayer_requests where id = v_id;
  else select owner_id, title into v_owner, v_title from prayer_requests where id = v_id; end if;
  perform _notify_bundled(v_owner, new.user_id, 'post_reaction', 'prayer:' || v_id,
    case new.action when 'repost' then '%s hat dein Gebet repostet 🔁' else '%s gefällt dein Gebet ❤️' end,
    '%s haben auf dein Gebet reagiert ❤️', '„' || left(coalesce(v_title, '…'), 90) || '“',
    jsonb_build_object('reaction', case new.action when 'repost' then 'repost' else 'heart' end, 'url', '/prayer/' || v_id), interval '7 days');
  return new;
exception when others then
  raise warning 'notify_on_prayer_engagement: %', sqlerrm;
  return new;
end $$;

create or replace function public.notify_on_prayer_note()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_owner uuid; v_title text; v_parent uuid; v_body text; v_data jsonb; v_id uuid := coalesce(new.request_id, new.prayer_request_id);
begin
  if new.request_id is not null then
    select owner_id, title into v_owner, v_title from personal_prayer_requests where id = new.request_id;
  else
    select om.user_id, pr.title into v_owner, v_title
    from prayer_requests pr join oikos_people op on op.id = pr.person_id join oikos_maps om on om.id = op.map_id where pr.id = new.prayer_request_id;
  end if;
  if v_owner is null then return new; end if;
  v_body := coalesce(nullif(btrim(new.text), ''), case when new.media_type = 'audio' then '🎙️ Sprachnachricht' when new.photo_url is not null then '📷 Foto' else 'Zu: ' || coalesce(v_title, '…') end);
  v_data := jsonb_strip_nulls(jsonb_build_object('request_id', new.request_id, 'note_id', new.id, 'url', '/prayer/' || v_id));
  -- Antworten sieht die angesprochene Person immer, solange sie das Gebet sieht
  if new.reply_to_id is not null then
    select author_id into v_parent from prayer_notes where id = new.reply_to_id;
    if v_parent is distinct from v_owner
       and (_can_see_prayer_as(v_parent, new.request_id) or _can_see_oikos_prayer_as(v_parent, new.prayer_request_id)) then
      perform _notify_bundled(v_parent, new.author_id, 'prayer_comment', 'note-reply:' || new.reply_to_id, '%s hat dir geantwortet 💬', '%s haben dir geantwortet 💬', v_body, v_data);
    end if;
  end if;
  perform _notify_bundled(v_owner, new.author_id, 'prayer_comment', 'note:' || v_id,
    case when new.request_id is not null then '%s hat zu deinem Anliegen geschrieben 💬' else '%s hat zu einem Anliegen geschrieben 💬' end,
    case when new.request_id is not null then '%s haben zu deinem Anliegen geschrieben 💬' else '%s haben zu einem Anliegen geschrieben 💬' end, v_body, v_data);
  return new;
exception when others then
  raise warning 'notify_on_prayer_note: %', sqlerrm;
  return new;
end $$;

revoke execute on function public._can_see_oikos_prayer_as(uuid, uuid), public.notify_on_prayer_engagement(), public.notify_on_prayer_note()
  from public, anon, authenticated;
create or replace trigger trg_notify_prayer_engagement after insert on public.prayer_engagements
  for each row execute function public.notify_on_prayer_engagement();

-- ─── 5) Gemeldete Kommentare zu Gebeten: Autor ergänzen ───
create or replace function public.trg_fill_content_report_meta()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  new.target_author_id := null; new.community_id := null; new.status := 'open'; new.created_at := now();
  new.resolved_by := null; new.resolved_at := null; new.resolution_note := null; new.action_taken := null;
  case new.content_type
    when 'feed_post' then select author_id into new.target_author_id from feed_posts where id = new.content_id;
    when 'feed_comment' then select author_id into new.target_author_id from feed_comments where id = new.content_id;
    when 'personal_prayer_request', 'prayer_request' then
      select owner_id into new.target_author_id from personal_prayer_requests where id = new.content_id;
      if new.target_author_id is null then select owner_id into new.target_author_id from prayer_requests where id = new.content_id; end if;
    when 'prayer_note' then select author_id into new.target_author_id from prayer_notes where id = new.content_id;
    when 'community_post' then select author_id, community_id into new.target_author_id, new.community_id from community_posts where id = new.content_id;
    when 'community_event' then select created_by, community_id into new.target_author_id, new.community_id from community_events where id = new.content_id;
    when 'message' then select sender_id into new.target_author_id from messages where id = new.content_id;
    when 'creed' then select user_id into new.target_author_id from creeds where id = new.content_id;
    when 'creed_comment' then select author_id into new.target_author_id from creed_comments where id = new.content_id;
    when 'bible_note_comment' then select author_id into new.target_author_id from bible_note_comments where id = new.content_id;
    when 'live_prayer_message' then select user_id into new.target_author_id from live_prayer_messages where id = new.content_id;
    when 'user' then new.target_author_id := new.content_id;
    else null;
  end case;
  return new;
end;
$$;
