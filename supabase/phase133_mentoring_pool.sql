-- Mentoring als Anfragenpool:
-- Mentee schickt eine Anfrage ohne Mentor (status 'open') → freigegebene Mentoren sehen
-- den Pool und übernehmen jemanden ('offered') → Mentee nimmt an ('active', Chat) oder
-- lehnt ab (zurück in den Pool, dieser Mentor sieht die Anfrage nicht mehr).
-- (Datei heißt phase133, weil main phase132 schon belegt.) Alte Direktanfragen ('requested', request_mentor/decide_mentorship) bleiben gültig.

alter table public.mentorships alter column mentor_id drop not null;
alter table public.mentorships add column if not exists declined_mentor_ids uuid[] not null default '{}';
alter table public.mentorships add column if not exists offered_at timestamptz;

alter table public.mentorships drop constraint if exists mentorships_status_check;
alter table public.mentorships add constraint mentorships_status_check
  check (status in ('open', 'offered', 'requested', 'active', 'declined', 'withdrawn', 'ended'));
alter table public.mentorships drop constraint if exists mentorships_check;
alter table public.mentorships add constraint mentorships_check
  check (mentor_id is null or mentee_id <> mentor_id);
alter table public.mentorships drop constraint if exists mentorships_mentor_required;
alter table public.mentorships add constraint mentorships_mentor_required
  check (mentor_id is not null or status in ('open', 'withdrawn'));

create index if not exists mentorships_pool_idx on public.mentorships (created_at desc) where status = 'open';

-- Lesen: Mentee und (zugeordneter) Mentor
drop policy if exists "Mentoring lesen" on public.mentorships;
create policy "Mentoring lesen" on public.mentorships for select
  using (
    mentee_id = (select auth.uid())
    or (mentor_id = (select auth.uid()) and not public.is_blocked_pair(mentee_id))
  );

-- Anfrage in den Pool stellen (pro Kurs/Thema höchstens eine offene)
create or replace function public.request_mentor_pool(p_course text, p_topics text[], p_message text, p_notes jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := (select auth.uid()); v_id uuid;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if exists (select 1 from public.mentorships
              where mentee_id = v_uid and status in ('open', 'offered')
                and coalesce(course, '') = coalesce(p_course, '')) then
    raise exception 'already_requested' using errcode = 'P0001';
  end if;
  insert into public.mentorships (mentee_id, mentor_id, status, course, topics, message, shared_notes)
  values (v_uid, null, 'open', p_course, coalesce(p_topics, '{}'), left(p_message, 2000), p_notes)
  returning id into v_id;
  -- Passende freie Mentoren benachrichtigen (Themen-Überschneidung, max. 30)
  insert into public.notifications (user_id, type, title, body, data)
  select m.user_id, 'mentor_request', 'Neue Anfrage im Mentoring-Pool',
         public._display_name(v_uid) || ' sucht einen Mentor.',
         jsonb_build_object('url', '/?tab=lernen&mentoring=pool')
    from public.mentor_profiles m
   where m.status = 'approved' and m.user_id <> v_uid
     and (cardinality(coalesce(p_topics, '{}')) = 0 or m.topics && p_topics)
     and m.capacity > (select count(*) from public.mentorships s where s.mentor_id = m.user_id and s.status = 'active')
     and not exists (select 1 from public.user_blocks b
                      where (b.blocker_id = v_uid and b.blocked_id = m.user_id) or (b.blocker_id = m.user_id and b.blocked_id = v_uid))
   limit 30;
  return v_id;
end $$;

-- Pool für Mentoren: offene Anfragen (ohne Notizen – die sieht erst der übernehmende Mentor)
create or replace function public.mentor_request_pool()
returns table (id uuid, mentee_id uuid, full_name text, username text, avatar_url text, course text, course_title text,
               topics text[], message text, has_notes boolean, matches int, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := (select auth.uid()); v_topics text[];
begin
  select m.topics into v_topics from public.mentor_profiles m where m.user_id = v_uid and m.status = 'approved';
  if not found then return; end if;
  return query
  select s.id, s.mentee_id, p.full_name, p.username, p.avatar_url, s.course, s.shared_notes->>'title',
         s.topics, s.message, s.shared_notes is not null,
         coalesce(cardinality(array(select unnest(s.topics) intersect select unnest(v_topics))), 0),
         s.created_at
    from public.mentorships s
    join public.profiles p on p.id = s.mentee_id
   where s.status = 'open'
     and s.mentee_id <> v_uid
     and not (v_uid = any (s.declined_mentor_ids))
     and not public.is_blocked_pair(s.mentee_id)
   order by 11 desc, s.created_at asc
   limit 100;
end $$;

-- Mentor übernimmt eine Anfrage → Mentee bekommt eine Nachricht und entscheidet
create or replace function public.claim_mentee(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := (select auth.uid()); r public.mentorships; v_cap int; v_active int;
begin
  select capacity into v_cap from public.mentor_profiles where user_id = v_uid and status = 'approved';
  if v_cap is null then raise exception 'mentor_unavailable' using errcode = 'P0001'; end if;
  select count(*) into v_active from public.mentorships where mentor_id = v_uid and status in ('active', 'offered');
  if v_active >= v_cap then raise exception 'no_capacity' using errcode = 'P0001'; end if;
  select * into r from public.mentorships where id = p_id for update;
  if r.id is null or r.status <> 'open' then raise exception 'not_open' using errcode = 'P0001'; end if;
  if r.mentee_id = v_uid then raise exception 'self' using errcode = 'P0001'; end if;
  if v_uid = any (r.declined_mentor_ids) or public.is_blocked_pair(r.mentee_id) then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  update public.mentorships set mentor_id = v_uid, status = 'offered', offered_at = now() where id = p_id;
  insert into public.notifications (user_id, type, title, body, data)
  values (r.mentee_id, 'mentor_decision', 'Ein Mentor möchte dich begleiten 🙌',
          public._display_name(v_uid) || ' möchte dich als Mentor begleiten. Schau dir das Profil an und entscheide.',
          jsonb_build_object('url', '/?tab=lernen&mentoring=' || p_id));
end $$;

-- Mentee nimmt den Mentor an (Chat startet) oder lehnt ab (zurück in den Pool)
create or replace function public.respond_mentor_offer(p_id uuid, p_accept boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := (select auth.uid()); r public.mentorships; v_conv uuid;
begin
  select * into r from public.mentorships where id = p_id for update;
  if r.id is null or r.mentee_id <> v_uid then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if r.status <> 'offered' or r.mentor_id is null then raise exception 'not_open' using errcode = 'P0001'; end if;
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
    insert into public.notifications (user_id, type, title, body, data)
    values (r.mentor_id, 'mentor_decision', 'Mentoring gestartet 🎉',
            public._display_name(v_uid) || ' hat dich als Mentor angenommen. Schreib gleich!',
            jsonb_build_object('url', '/chat/' || v_conv));
  else
    update public.mentorships
       set status = 'open', mentor_id = null, offered_at = null,
           declined_mentor_ids = array_append(declined_mentor_ids, r.mentor_id)
     where id = p_id;
    insert into public.notifications (user_id, type, title, body, data)
    values (r.mentor_id, 'mentor_decision', 'Mentoring-Anfrage',
            public._display_name(v_uid) || ' hat sich für eine andere Begleitung entschieden. Danke für deine Bereitschaft!',
            jsonb_build_object('url', '/?tab=lernen&mentoring=pool'));
  end if;
  return v_conv;
end $$;

-- Beenden/Zurückziehen, jetzt auch für Pool-Anfragen und Angebote
create or replace function public.end_mentorship(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := (select auth.uid()); r public.mentorships;
begin
  select * into r from public.mentorships where id = p_id for update;
  if r.id is null then return; end if;
  if r.status = 'offered' and r.mentor_id = v_uid then
    -- Mentor zieht sein Angebot zurück → wieder in den Pool
    update public.mentorships set status = 'open', mentor_id = null, offered_at = null,
           declined_mentor_ids = array_append(declined_mentor_ids, v_uid) where id = p_id;
  elsif r.status in ('open', 'offered', 'requested') and r.mentee_id = v_uid then
    update public.mentorships set status = 'withdrawn', decided_at = now() where id = p_id;
  elsif r.status = 'requested' and r.mentor_id = v_uid then
    update public.mentorships set status = 'withdrawn', decided_at = now() where id = p_id;
  elsif r.status = 'active' and v_uid in (r.mentee_id, r.mentor_id) then
    update public.mentorships set status = 'ended', decided_at = now() where id = p_id;
  end if;
end $$;

revoke all on function public.request_mentor_pool(text, text[], text, jsonb) from public, anon;
grant execute on function public.request_mentor_pool(text, text[], text, jsonb) to authenticated;
revoke all on function public.mentor_request_pool() from public, anon;
grant execute on function public.mentor_request_pool() to authenticated;
revoke all on function public.claim_mentee(uuid) from public, anon;
grant execute on function public.claim_mentee(uuid) to authenticated;
revoke all on function public.respond_mentor_offer(uuid, boolean) from public, anon;
grant execute on function public.respond_mentor_offer(uuid, boolean) to authenticated;

-- Kurzprofil eines freigegebenen Mentors (Bio, Themen) – für die Entscheidung des Mentees
create or replace function public.mentor_public_profile(p_user uuid)
returns table (user_id uuid, bio text, topics text[])
language sql stable security definer set search_path = public as $$
  select m.user_id, m.bio, m.topics from public.mentor_profiles m
   where m.user_id = p_user and m.status in ('approved', 'paused') and not public.is_blocked_pair(p_user);
$$;
revoke all on function public.mentor_public_profile(uuid) from public, anon;
grant execute on function public.mentor_public_profile(uuid) to authenticated;
