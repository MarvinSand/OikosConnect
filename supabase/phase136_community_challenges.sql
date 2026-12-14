-- phase136: Challenges in Communities (zuweisen, abhaken, Notizen, Kommentare + Benachrichtigung)

create table if not exists public.community_challenges (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,   -- Zugewiesene Person
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  description text check (description is null or char_length(description) <= 2000),
  due_date date,
  status text not null default 'open' check (status in ('open','done')),
  done_at timestamptz,
  notes text check (notes is null or char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists community_challenges_community_idx on public.community_challenges(community_id, status);
create index if not exists community_challenges_owner_idx on public.community_challenges(owner_id);
create index if not exists community_challenges_created_by_idx on public.community_challenges(created_by);

create table if not exists public.community_challenge_comments (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.community_challenges(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists community_challenge_comments_challenge_idx on public.community_challenge_comments(challenge_id, created_at);
create index if not exists community_challenge_comments_author_idx on public.community_challenge_comments(author_id);

alter table public.community_challenges enable row level security;
alter table public.community_challenge_comments enable row level security;

create or replace function public.is_community_member_of(p_community uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from community_members where community_id = p_community and user_id = (select auth.uid()));
$$;

create or replace function public.can_see_challenge(p_challenge uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from community_challenges c join community_members m on m.community_id = c.community_id
                 where c.id = p_challenge and m.user_id = (select auth.uid()));
$$;

create policy "Challenges members read" on public.community_challenges for select to authenticated
  using (public.is_community_member_of(community_id));

-- Anlegen: Mitglied für sich selbst; Admins auch für andere Mitglieder
create policy "Challenges members insert" on public.community_challenges for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and public.is_community_member_of(community_id)
    and exists (select 1 from community_members m where m.community_id = community_challenges.community_id and m.user_id = owner_id)
    and (owner_id = (select auth.uid()) or public.is_community_admin_of(community_id))
  );

-- Ändern: Zugewiesene (Status/Notizen), Ersteller und Admins (Inhalt); Feldschutz im Trigger
create policy "Challenges update" on public.community_challenges for update to authenticated
  using (owner_id = (select auth.uid()) or created_by = (select auth.uid()) or public.is_community_admin_of(community_id))
  with check (public.is_community_member_of(community_id));

create policy "Challenges delete" on public.community_challenges for delete to authenticated
  using (created_by = (select auth.uid()) or owner_id = (select auth.uid()) or public.is_community_admin_of(community_id));

create policy "Challenge comments read" on public.community_challenge_comments for select to authenticated
  using (public.can_see_challenge(challenge_id));
create policy "Challenge comments insert" on public.community_challenge_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and public.can_see_challenge(challenge_id));
create policy "Challenge comments delete" on public.community_challenge_comments for delete to authenticated
  using (author_id = (select auth.uid()) or exists (
    select 1 from community_challenges c where c.id = challenge_id and public.is_community_admin_of(c.community_id)));

-- Feldschutz: nur die zugewiesene Person ändert Status/Notizen, nur Ersteller/Admin den Rest
create or replace function public.challenge_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_uid uuid := (select auth.uid()); v_mgr boolean;
begin
  if v_uid is null then return new; end if;
  v_mgr := new.created_by = v_uid or public.is_community_admin_of(new.community_id);
  new.community_id := old.community_id; new.created_by := old.created_by; new.created_at := old.created_at;
  if old.owner_id <> v_uid then
    new.status := old.status; new.notes := old.notes; new.done_at := old.done_at;
  end if;
  if not v_mgr then
    new.title := old.title; new.description := old.description; new.due_date := old.due_date; new.owner_id := old.owner_id;
  elsif new.owner_id <> old.owner_id and not exists (select 1 from community_members m where m.community_id = new.community_id and m.user_id = new.owner_id) then
    raise exception 'Person ist kein Mitglied';
  end if;
  if new.status = 'done' and old.status <> 'done' then new.done_at := now();
  elsif new.status = 'open' then new.done_at := null; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger challenge_guard before update on public.community_challenges
  for each row execute function public.challenge_guard();

-- Benachrichtigungstyp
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
    'community_link_request', 'community_link_decision',
    'mentor_request', 'mentor_decision', 'mentor_application', 'mentor_review',
    'community_challenge'
  ]::text[]));

-- Neuer Kommentar -> Besitzer bekommt Benachrichtigung (und Push über den bestehenden Trigger)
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
          jsonb_build_object('community_id', v_c.community_id, 'challenge_id', v_c.id,
                             'url', '/community/' || v_c.community_id || '?tab=challenges&challenge=' || v_c.id));
  return new;
end $$;
create trigger challenge_comment_notify after insert on public.community_challenge_comments
  for each row execute function public.notify_challenge_comment();

-- Zuweisung durch andere -> Benachrichtigung
create or replace function public.notify_challenge_assigned()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  if new.owner_id = new.created_by then return new; end if;
  select coalesce(nullif(full_name, ''), username, 'Jemand') into v_name from profiles where id = new.created_by;
  insert into notifications (user_id, type, title, body, data)
  values (new.owner_id, 'community_challenge', v_name || ' hat dir eine Challenge zugewiesen', left(new.title, 140),
          jsonb_build_object('community_id', new.community_id, 'challenge_id', new.id,
                             'url', '/community/' || new.community_id || '?tab=challenges&challenge=' || new.id));
  return new;
end $$;
create trigger challenge_assigned_notify after insert on public.community_challenges
  for each row execute function public.notify_challenge_assigned();
