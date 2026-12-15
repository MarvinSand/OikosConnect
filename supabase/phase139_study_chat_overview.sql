-- phase139: Bibelstudium bekommt Gruppenchat (dauerhaft), Dokument-Nachrichten,
-- Challenges und ein Meeting-Protokoll (Bibelstellen + Notizen früherer Treffen).

-- ── 1. Chat je Bibelstudium ────────────────────────────────────────────────
alter table public.conversations add column if not exists call_room_id uuid references public.call_rooms(id) on delete cascade;
create unique index if not exists conversations_call_room_idx on public.conversations(call_room_id) where call_room_id is not null;
alter table public.conversations drop constraint if exists conversations_type_check,
  add constraint conversations_type_check check (type = any (array['direct','community','discipleship','activity','moderation','study']::text[]));

create or replace function public.can_access_study_conversation(p_conv uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from conversations c where c.id = p_conv and c.type = 'study'
                 and c.call_room_id is not null and public.can_access_call_room(c.call_room_id));
$$;

create or replace function public.can_self_join_conversation(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  SELECT EXISTS (SELECT 1 FROM public.conversation_members m
                 WHERE m.conversation_id = p_conversation_id AND m.user_id = (select auth.uid()))
      OR EXISTS (SELECT 1 FROM public.conversations c
                 JOIN public.community_members cm ON cm.community_id = c.community_id
                 WHERE c.id = p_conversation_id AND c.type = 'community'
                   AND cm.user_id = (select auth.uid()))
      OR public.can_access_study_conversation(p_conversation_id);
$$;

drop policy if exists "Study conversations readable" on public.conversations;
create policy "Study conversations readable" on public.conversations for select to authenticated
  using (type = 'study' and call_room_id is not null and public.can_access_call_room(call_room_id));
drop policy if exists "Study chat read" on public.messages;
create policy "Study chat read" on public.messages for select to authenticated
  using (public.can_access_study_conversation(conversation_id));
drop policy if exists "Study chat insert" on public.messages;
create policy "Study chat insert" on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.can_access_study_conversation(conversation_id));

-- Chat holen/anlegen + selbst beitreten (für ungelesen-Zähler)
create or replace function public.get_or_create_study_chat(p_room uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.can_access_call_room(p_room) then raise exception 'no access'; end if;
  select id into v_id from conversations where call_room_id = p_room;
  if v_id is null then
    insert into conversations (type, call_room_id) values ('study', p_room) on conflict do nothing returning id into v_id;
    if v_id is null then select id into v_id from conversations where call_room_id = p_room; end if;
  end if;
  if not exists (select 1 from conversation_members where conversation_id = v_id and user_id = v_uid) then
    insert into conversation_members (conversation_id, user_id) values (v_id, v_uid);
  end if;
  return v_id;
end $$;
revoke all on function public.get_or_create_study_chat(uuid) from public, anon;
grant execute on function public.get_or_create_study_chat(uuid) to authenticated;

-- ── 2. Dokumente im Chat ───────────────────────────────────────────────────
alter table public.messages add column if not exists file_path text;
alter table public.messages add column if not exists file_name text;
alter table public.messages add column if not exists file_size integer;
alter table public.messages drop constraint if exists messages_type_check,
  add constraint messages_type_check check (type = any (array['text','prayer_request','bible_verse','join_request','photo','audio','video','file']::text[]));

insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-files', 'chat-files', true, 20971520) on conflict (id) do nothing;
drop policy if exists "chat-files upload" on storage.objects;
create policy "chat-files upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-files' and (storage.foldername(name))[2] = (select auth.uid())::text);
drop policy if exists "chat-files delete" on storage.objects;
create policy "chat-files delete" on storage.objects for delete to authenticated
  using (bucket_id = 'chat-files' and owner_id = (select auth.uid())::text);

-- ── 3. Challenges auch für Bibelstudien ────────────────────────────────────
alter table public.community_challenges alter column community_id drop not null;
alter table public.community_challenges add column if not exists call_room_id uuid references public.call_rooms(id) on delete cascade;
create index if not exists community_challenges_room_idx on public.community_challenges(call_room_id) where call_room_id is not null;
alter table public.community_challenges drop constraint if exists community_challenges_scope_check,
  add constraint community_challenges_scope_check check (community_id is not null or call_room_id is not null);

create or replace function public.is_study_manager(p_room uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from call_rooms r where r.id = p_room
    and (r.created_by = (select auth.uid()) or r.leader_id = (select auth.uid()) or (select auth.uid()) = any (r.leader_ids)));
$$;

create or replace function public.can_see_challenge(p_challenge uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from community_challenges c
                 where c.id = p_challenge
                   and ((c.community_id is not null and exists (select 1 from community_members m where m.community_id = c.community_id and m.user_id = (select auth.uid())))
                     or (c.call_room_id is not null and public.can_access_call_room(c.call_room_id))));
$$;

drop policy if exists "Study challenges read" on public.community_challenges;
create policy "Study challenges read" on public.community_challenges for select to authenticated
  using (call_room_id is not null and public.can_access_call_room(call_room_id));
drop policy if exists "Study challenges insert" on public.community_challenges;
create policy "Study challenges insert" on public.community_challenges for insert to authenticated
  with check (call_room_id is not null and created_by = (select auth.uid()) and public.can_access_call_room(call_room_id)
              and (owner_id = (select auth.uid()) or public.is_study_manager(call_room_id)));
drop policy if exists "Study challenges update" on public.community_challenges;
create policy "Study challenges update" on public.community_challenges for update to authenticated
  using (call_room_id is not null and (owner_id = (select auth.uid()) or created_by = (select auth.uid()) or public.is_study_manager(call_room_id)))
  with check (call_room_id is not null and public.can_access_call_room(call_room_id));
drop policy if exists "Study challenges delete" on public.community_challenges;
create policy "Study challenges delete" on public.community_challenges for delete to authenticated
  using (call_room_id is not null and (owner_id = (select auth.uid()) or created_by = (select auth.uid()) or public.is_study_manager(call_room_id)));
drop policy if exists "Study challenge comments delete" on public.community_challenge_comments;
create policy "Study challenge comments delete" on public.community_challenge_comments for delete to authenticated
  using (exists (select 1 from community_challenges c where c.id = challenge_id and c.call_room_id is not null and public.is_study_manager(c.call_room_id)));

create or replace function public.challenge_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_uid uuid := (select auth.uid()); v_mgr boolean;
begin
  if v_uid is null then return new; end if;
  v_mgr := new.created_by = v_uid
        or (old.community_id is not null and public.is_community_admin_of(new.community_id))
        or (old.call_room_id is not null and public.is_study_manager(old.call_room_id));
  new.community_id := old.community_id; new.call_room_id := old.call_room_id;
  new.created_by := old.created_by; new.created_at := old.created_at;
  if old.owner_id <> v_uid then
    new.status := old.status; new.notes := old.notes; new.done_at := old.done_at;
  end if;
  if not v_mgr then
    new.title := old.title; new.description := old.description; new.due_date := old.due_date; new.owner_id := old.owner_id;
  elsif new.owner_id <> old.owner_id and new.community_id is not null
        and not exists (select 1 from community_members m where m.community_id = new.community_id and m.user_id = new.owner_id) then
    raise exception 'Person ist kein Mitglied';
  end if;
  if new.status = 'done' and old.status <> 'done' then new.done_at := now();
  elsif new.status = 'open' then new.done_at := null; end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.notify_challenge_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_c community_challenges%rowtype; v_name text;
begin
  select * into v_c from community_challenges where id = new.challenge_id;
  if v_c.id is null or v_c.owner_id = new.author_id then return new; end if;
  select coalesce(nullif(full_name, ''), username, 'Jemand') into v_name from profiles where id = new.author_id;
  insert into notifications (user_id, type, title, body, data)
  values (v_c.owner_id, 'community_challenge', v_name || ' hat deine Challenge kommentiert',
          left(new.body, 140),
          jsonb_build_object('community_id', v_c.community_id, 'call_room_id', v_c.call_room_id, 'challenge_id', v_c.id,
            'url', case when v_c.community_id is not null
                        then '/community/' || v_c.community_id || '?tab=challenges&challenge=' || v_c.id
                        else '/study/' || v_c.call_room_id || '?tab=challenges&challenge=' || v_c.id end));
  return new;
end $$;

create or replace function public.notify_challenge_assigned()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if new.owner_id = new.created_by then return new; end if;
  select coalesce(nullif(full_name, ''), username, 'Jemand') into v_name from profiles where id = new.created_by;
  insert into notifications (user_id, type, title, body, data)
  values (new.owner_id, 'community_challenge', v_name || ' hat dir eine Challenge zugewiesen', left(new.title, 140),
          jsonb_build_object('community_id', new.community_id, 'call_room_id', new.call_room_id, 'challenge_id', new.id,
            'url', case when new.community_id is not null
                        then '/community/' || new.community_id || '?tab=challenges&challenge=' || new.id
                        else '/study/' || new.call_room_id || '?tab=challenges&challenge=' || new.id end));
  return new;
end $$;

-- ── 4. Meeting-Protokoll: Bibelstellen + Notizen früherer Treffen ──────────
create table if not exists public.study_log_entries (
  id uuid primary key default gen_random_uuid(),
  call_room_id uuid not null references public.call_rooms(id) on delete cascade,
  kind text not null check (kind in ('passage', 'note')),
  session_date date not null default current_date,
  passage jsonb,
  body text check (body is null or char_length(body) <= 4000),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists study_log_room_idx on public.study_log_entries(call_room_id, session_date desc);
create index if not exists study_log_created_by_idx on public.study_log_entries(created_by);
alter table public.study_log_entries enable row level security;
drop policy if exists "Study log read" on public.study_log_entries;
create policy "Study log read" on public.study_log_entries for select to authenticated
  using (public.can_access_call_room(call_room_id));
drop policy if exists "Study log insert" on public.study_log_entries;
create policy "Study log insert" on public.study_log_entries for insert to authenticated
  with check (created_by = (select auth.uid()) and public.is_study_manager(call_room_id));
drop policy if exists "Study log update" on public.study_log_entries;
create policy "Study log update" on public.study_log_entries for update to authenticated
  using (public.is_study_manager(call_room_id)) with check (public.is_study_manager(call_room_id));
drop policy if exists "Study log delete" on public.study_log_entries;
create policy "Study log delete" on public.study_log_entries for delete to authenticated
  using (public.is_study_manager(call_room_id));

-- ── 5. Studien-Chats nicht in der normalen Chat-Liste ──────────────────────
create or replace function public.get_my_conversations()
returns table(id uuid, type text, community_id uuid, activity_id uuid, last_read_at timestamptz, last_message jsonb, other_user jsonb, community jsonb, activity jsonb, unread boolean)
language sql stable security definer set search_path to 'public' as $function$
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
    order by m.created_at desc limit 1
  ) lm on true
  left join lateral (
    select jsonb_build_object(
      'id', p.id, 'username', p.username, 'full_name', p.full_name,
      'is_christian', p.is_christian, 'gender', p.gender, 'avatar_url', p.avatar_url
    ) as other_user
    from conversation_members ocm join profiles p on p.id = ocm.user_id
    where ocm.conversation_id = b.id and ocm.user_id <> auth.uid() limit 1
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
