-- phase129: Lernbereich – mehrere Wochenschritte, Mentoring (Bewerbung, Matching,
-- Anfrage mit geteilten Notizen) und private Videoräume (Mentoring/Kennenlernen).

-- ─── 1) Mehrere Wochenschritte pro Lektion ───────────────────────────────
alter table public.discover_progress add column if not exists actions jsonb;
alter table public.discover_progress drop constraint if exists discover_progress_actions_check;
alter table public.discover_progress add constraint discover_progress_actions_check
  check (actions is null or (jsonb_typeof(actions) = 'array' and pg_column_size(actions) <= 20000));
update public.discover_progress
   set actions = jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('text', action, 'done_at', action_done_at)))
 where action is not null and actions is null;

-- ─── 2) Private Videoräume (nur für member_ids) ──────────────────────────
alter table public.call_rooms add column if not exists member_ids uuid[] not null default '{}';
alter table public.call_rooms drop constraint if exists call_rooms_visibility_check;
alter table public.call_rooms add constraint call_rooms_visibility_check
  check (visibility in ('community', 'public', 'private'));
alter table public.call_rooms drop constraint if exists call_rooms_scope_check;
alter table public.call_rooms add constraint call_rooms_scope_check
  check (visibility in ('public', 'private') or community_id is not null);

create or replace function public.can_access_call_room(p_room uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.call_rooms r where r.id = p_room
    and (r.visibility = 'public'
      or (r.visibility = 'private' and (select auth.uid()) = any (r.member_ids))
      or (r.community_id is not null and public.is_community_member(r.community_id))));
$$;

drop policy if exists "Räume lesen" on public.call_rooms;
create policy "Räume lesen" on public.call_rooms for select using (
  visibility = 'public'
  or (visibility = 'private' and (select auth.uid()) = any (member_ids))
  or (community_id is not null and public.is_community_member(community_id))
);

-- ─── 3) Mentoren-Profile (Bewerbung → Kennenlern-Call → Freigabe) ─────────
create table if not exists public.mentor_profiles (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'paused')),
  topics      text[] not null default '{}',
  bio         text check (bio is null or char_length(bio) <= 1000),
  motivation  text check (motivation is null or char_length(motivation) <= 2000),
  capacity    int not null default 3 check (capacity between 1 and 20),
  review_note text check (review_note is null or char_length(review_note) <= 1000),
  screening_room_id uuid references public.call_rooms(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.mentor_profiles enable row level security;
drop policy if exists "Mentorprofil lesen" on public.mentor_profiles;
create policy "Mentorprofil lesen" on public.mentor_profiles for select
  using (user_id = (select auth.uid()) or public.is_app_admin());
-- Schreiben nur über RPCs (security definer).

-- ─── 4) Mentoring-Beziehungen ────────────────────────────────────────────
create table if not exists public.mentorships (
  id           uuid primary key default gen_random_uuid(),
  mentee_id    uuid not null references public.profiles(id) on delete cascade,
  mentor_id    uuid not null references public.profiles(id) on delete cascade,
  status       text not null default 'requested' check (status in ('requested', 'active', 'declined', 'withdrawn', 'ended')),
  course       text check (course is null or course ~ '^[a-z_]{1,40}$'),
  topics       text[] not null default '{}',
  message      text check (message is null or char_length(message) <= 2000),
  shared_notes jsonb check (shared_notes is null or pg_column_size(shared_notes) <= 60000),
  room_id      uuid references public.call_rooms(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  decline_note text check (decline_note is null or char_length(decline_note) <= 1000),
  created_at   timestamptz not null default now(),
  decided_at   timestamptz,
  check (mentee_id <> mentor_id)
);
create index if not exists mentorships_mentee_idx on public.mentorships (mentee_id);
create index if not exists mentorships_mentor_idx on public.mentorships (mentor_id);
create unique index if not exists mentorships_open_pair_idx on public.mentorships (mentee_id, mentor_id)
  where status in ('requested', 'active');
alter table public.mentorships enable row level security;
drop policy if exists "Mentoring lesen" on public.mentorships;
create policy "Mentoring lesen" on public.mentorships for select
  using ((select auth.uid()) in (mentee_id, mentor_id) and not public.is_blocked_pair(case when mentee_id = (select auth.uid()) then mentor_id else mentee_id end));

-- ─── 5) Benachrichtigungstypen ───────────────────────────────────────────
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type = any (array[
    'oikos_entry', 'prayer_log', 'prayer_shared', 'community_invite',
    'connection_request', 'connection_accepted', 'friend_request', 'friend_accepted',
    'community_event', 'birthday', 'feed_post', 'prayer_reminder', 'sibling_requests_reminder',
    'weekly_digest', 'bible_note_comment', 'message', 'community_join_request',
    'community_join_decision', 'community_question', 'community_answer', 'study_reminder',
    'feedback_reply', 'community_link_request', 'community_link_decision',
    'mentor_request', 'mentor_decision', 'mentor_application', 'mentor_review'
  ]));

-- ─── 6) RPCs ─────────────────────────────────────────────────────────────
create or replace function public._display_name(p_uid uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(full_name, ''), username, 'Jemand') from public.profiles where id = p_uid;
$$;

-- Als Mentor bewerben bzw. Profil aktualisieren. Abgelehnte Bewerbung → wieder „pending“.
create or replace function public.apply_as_mentor(p_topics text[], p_bio text, p_motivation text, p_capacity int)
returns text language plpgsql security definer set search_path = public as $$
declare v_uid uuid := (select auth.uid()); v_old text; v_status text;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  select status into v_old from public.mentor_profiles where user_id = v_uid;
  v_status := case when v_old in ('approved', 'paused', 'pending') then v_old else 'pending' end;
  insert into public.mentor_profiles (user_id, status, topics, bio, motivation, capacity, updated_at)
  values (v_uid, v_status, coalesce(p_topics, '{}'), left(p_bio, 1000), left(p_motivation, 2000), greatest(1, least(coalesce(p_capacity, 3), 20)), now())
  on conflict (user_id) do update set status = v_status, topics = excluded.topics, bio = excluded.bio,
    motivation = excluded.motivation, capacity = excluded.capacity, updated_at = now();
  if v_old is null or v_old = 'declined' then
    insert into public.notifications (user_id, type, title, body, data)
    select a.user_id, 'mentor_application', 'Neue Mentor-Bewerbung',
           public._display_name(v_uid) || ' möchte Mentor werden.', jsonb_build_object('url', '/?tab=lernen&mentoring=admin')
      from public.app_admins a where a.user_id <> v_uid;
  end if;
  return v_status;
end $$;

create or replace function public.set_mentor_paused(p_paused boolean)
returns text language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  update public.mentor_profiles set status = case when p_paused then 'paused' else 'approved' end, updated_at = now()
   where user_id = (select auth.uid()) and status in ('approved', 'paused')
  returning status into v_status;
  return v_status;
end $$;

-- Passende Mentoren: freigegeben, freie Plätze, nicht blockiert; Themen-Überschneidung zuerst.
create or replace function public.suggest_mentors(p_topics text[], p_limit int default 5)
returns table (user_id uuid, full_name text, username text, avatar_url text, bio text, topics text[], matches int, free_slots int)
language sql stable security definer set search_path = public as $$
  select m.user_id, p.full_name, p.username, p.avatar_url, m.bio, m.topics,
         coalesce(cardinality(array(select unnest(m.topics) intersect select unnest(coalesce(p_topics, '{}')))), 0) as matches,
         m.capacity - (select count(*)::int from public.mentorships s where s.mentor_id = m.user_id and s.status = 'active') as free_slots
    from public.mentor_profiles m
    join public.profiles p on p.id = m.user_id
   where m.status = 'approved'
     and m.user_id <> (select auth.uid())
     and not public.is_blocked_pair(m.user_id)
     and m.capacity > (select count(*) from public.mentorships s where s.mentor_id = m.user_id and s.status = 'active')
   order by matches desc, free_slots desc, random()
   limit greatest(1, least(coalesce(p_limit, 5), 10));
$$;

-- Notizen mit einem Mentor teilen und um Begleitung bitten. p_mentor null → bester Treffer.
create or replace function public.request_mentor(p_mentor uuid, p_course text, p_topics text[], p_message text, p_notes jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := (select auth.uid()); v_mentor uuid := p_mentor; v_id uuid;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if v_mentor is null then
    select s.user_id into v_mentor from public.suggest_mentors(p_topics, 1) s;
    if v_mentor is null then raise exception 'no_mentor_available' using errcode = 'P0001'; end if;
  end if;
  if v_mentor = v_uid then raise exception 'self' using errcode = 'P0001'; end if;
  if public.is_blocked_pair(v_mentor) then raise exception 'user_blocked' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.mentor_profiles where user_id = v_mentor and status = 'approved') then
    raise exception 'mentor_unavailable' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.mentorships where mentee_id = v_uid and mentor_id = v_mentor and status in ('requested', 'active')) then
    raise exception 'already_requested' using errcode = 'P0001';
  end if;
  insert into public.mentorships (mentee_id, mentor_id, course, topics, message, shared_notes)
  values (v_uid, v_mentor, p_course, coalesce(p_topics, '{}'), left(p_message, 2000), p_notes)
  returning id into v_id;
  insert into public.notifications (user_id, type, title, body, data)
  values (v_mentor, 'mentor_request', 'Neue Mentoring-Anfrage',
          public._display_name(v_uid) || ' wünscht sich dich als Mentor und hat Notizen geteilt.',
          jsonb_build_object('url', '/?tab=lernen&mentoring=' || v_id));
  return v_id;
end $$;

-- Mentor nimmt an oder lehnt ab. Annehmen öffnet direkt einen Chat (auch ohne Freundschaft).
create or replace function public.decide_mentorship(p_id uuid, p_accept boolean, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := (select auth.uid()); r public.mentorships; v_conv uuid;
begin
  select * into r from public.mentorships where id = p_id for update;
  if r.id is null or r.mentor_id <> v_uid then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if r.status <> 'requested' then raise exception 'not_open' using errcode = 'P0001'; end if;
  if p_accept then
    select cm1.conversation_id into v_conv
      from public.conversation_members cm1
      join public.conversation_members cm2 on cm2.conversation_id = cm1.conversation_id
      join public.conversations c on c.id = cm1.conversation_id
     where cm1.user_id = r.mentor_id and cm2.user_id = r.mentee_id and c.type = 'direct' limit 1;
    if v_conv is null then
      insert into public.conversations (type) values ('direct') returning id into v_conv;
      insert into public.conversation_members (conversation_id, user_id) values (v_conv, r.mentor_id), (v_conv, r.mentee_id);
    end if;
    update public.mentorships set status = 'active', decided_at = now(), conversation_id = v_conv where id = p_id;
  else
    update public.mentorships set status = 'declined', decided_at = now(), decline_note = left(p_note, 1000) where id = p_id;
  end if;
  insert into public.notifications (user_id, type, title, body, data)
  values (r.mentee_id, 'mentor_decision',
          case when p_accept then 'Mentoring angenommen 🎉' else 'Mentoring-Anfrage' end,
          case when p_accept then public._display_name(v_uid) || ' begleitet dich ab jetzt als Mentor. Schreib ihm/ihr gleich!'
               else public._display_name(v_uid) || ' hat gerade keine Kapazität. Du kannst einen anderen Mentor anfragen.' end,
          jsonb_build_object('url', case when p_accept then '/chat/' || v_conv else '/?tab=lernen&mentoring=1' end));
  return v_conv;
end $$;

-- Beenden (aktiv) bzw. zurückziehen (offene Anfrage) – beide Seiten.
create or replace function public.end_mentorship(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.mentorships
     set status = case when status = 'requested' then 'withdrawn' else 'ended' end, decided_at = now()
   where id = p_id and status in ('requested', 'active') and (select auth.uid()) in (mentee_id, mentor_id);
end $$;

-- Privater Videoraum für eine aktive Mentoring-Beziehung.
create or replace function public.mentorship_call_room(p_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := (select auth.uid()); r public.mentorships; v_room uuid;
begin
  select * into r from public.mentorships where id = p_id;
  if r.id is null or v_uid not in (r.mentee_id, r.mentor_id) or r.status <> 'active' then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if r.room_id is not null and exists (select 1 from public.call_rooms where id = r.room_id) then return r.room_id; end if;
  insert into public.call_rooms (name, kind, created_by, visibility, member_ids)
  values ('Mentoring', 'video', v_uid, 'private', array[r.mentor_id, r.mentee_id])
  returning id into v_room;
  update public.mentorships set room_id = v_room where id = p_id;
  return v_room;
end $$;

-- Leitung (App-Admins): Bewerbungen ansehen, Kennenlern-Call, Entscheidung.
create or replace function public.admin_mentor_applications()
returns table (user_id uuid, full_name text, username text, avatar_url text, status text, topics text[], bio text,
               motivation text, capacity int, review_note text, screening_room_id uuid, created_at timestamptz, active_count int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  return query
  select m.user_id, p.full_name, p.username, p.avatar_url, m.status, m.topics, m.bio, m.motivation, m.capacity,
         m.review_note, m.screening_room_id, m.created_at,
         (select count(*)::int from public.mentorships s where s.mentor_id = m.user_id and s.status = 'active')
    from public.mentor_profiles m join public.profiles p on p.id = m.user_id
   order by (m.status = 'pending') desc, m.created_at desc;
end $$;

create or replace function public.admin_mentor_screening_room(p_user uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_room uuid;
begin
  if not public.is_app_admin() then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  select screening_room_id into v_room from public.mentor_profiles where user_id = p_user;
  if v_room is not null and exists (select 1 from public.call_rooms where id = v_room) then return v_room; end if;
  insert into public.call_rooms (name, kind, created_by, visibility, member_ids)
  values ('Mentor-Kennenlernen', 'video', (select auth.uid()), 'private',
          array(select distinct u from unnest(array[p_user] || array(select a.user_id from public.app_admins a)) u))
  returning id into v_room;
  update public.mentor_profiles set screening_room_id = v_room where user_id = p_user;
  insert into public.notifications (user_id, type, title, body, data)
  values (p_user, 'mentor_review', 'Kennenlerngespräch',
          'Die Leitung lädt dich zum Video-Kennenlernen für deine Mentor-Bewerbung ein.',
          jsonb_build_object('url', '/call/' || v_room));
  return v_room;
end $$;

create or replace function public.admin_review_mentor(p_user uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if p_status not in ('approved', 'declined', 'pending', 'paused') then raise exception 'bad_status'; end if;
  update public.mentor_profiles
     set status = p_status, review_note = left(p_note, 1000), reviewed_by = (select auth.uid()), reviewed_at = now(), updated_at = now()
   where user_id = p_user;
  if p_status in ('approved', 'declined') then
    insert into public.notifications (user_id, type, title, body, data)
    values (p_user, 'mentor_review',
            case when p_status = 'approved' then 'Du bist jetzt Mentor 🎉' else 'Deine Mentor-Bewerbung' end,
            case when p_status = 'approved' then 'Deine Bewerbung wurde angenommen. Anfragen siehst du im Lernbereich.'
                 else coalesce(nullif(p_note, ''), 'Deine Bewerbung wurde aktuell nicht angenommen.') end,
            jsonb_build_object('url', '/?tab=lernen&mentoring=1'));
  end if;
end $$;

revoke all on function public.apply_as_mentor(text[], text, text, int) from public, anon;
grant execute on function public.apply_as_mentor(text[], text, text, int) to authenticated;
revoke all on function public.set_mentor_paused(boolean) from public, anon;
grant execute on function public.set_mentor_paused(boolean) to authenticated;
revoke all on function public.suggest_mentors(text[], int) from public, anon;
grant execute on function public.suggest_mentors(text[], int) to authenticated;
revoke all on function public.request_mentor(uuid, text, text[], text, jsonb) from public, anon;
grant execute on function public.request_mentor(uuid, text, text[], text, jsonb) to authenticated;
revoke all on function public.decide_mentorship(uuid, boolean, text) from public, anon;
grant execute on function public.decide_mentorship(uuid, boolean, text) to authenticated;
revoke all on function public.end_mentorship(uuid) from public, anon;
grant execute on function public.end_mentorship(uuid) to authenticated;
revoke all on function public.mentorship_call_room(uuid) from public, anon;
grant execute on function public.mentorship_call_room(uuid) to authenticated;
revoke all on function public.admin_mentor_applications() from public, anon;
grant execute on function public.admin_mentor_applications() to authenticated;
revoke all on function public.admin_mentor_screening_room(uuid) from public, anon;
grant execute on function public.admin_mentor_screening_room(uuid) to authenticated;
revoke all on function public.admin_review_mentor(uuid, text, text) from public, anon;
grant execute on function public.admin_review_mentor(uuid, text, text) to authenticated;
