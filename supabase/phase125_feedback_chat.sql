-- Feedback-Chat: Moderatoren antworten auf Feedback, solange es offen ist; Nutzer
-- antworten zurück. Antworten von Moderatoren erscheinen beim Nutzer in der Glocke.
create table if not exists public.app_feedback_messages (
  id uuid primary key default gen_random_uuid(),
  feedback_id uuid not null references public.app_feedback(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists app_feedback_messages_fb_idx on public.app_feedback_messages (feedback_id, created_at);
create index if not exists app_feedback_messages_sender_idx on public.app_feedback_messages (sender_id);
alter table public.app_feedback_messages enable row level security;

-- Prüfung in SECURITY-DEFINER-Funktion (keine Rekursion über RLS)
create or replace function public.can_access_feedback(p_feedback_id uuid, p_require_open boolean default false)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from app_feedback f
    where f.id = p_feedback_id
      and (f.user_id = (select auth.uid()) or public.is_app_admin())
      and (not p_require_open or f.status = 'open')
  );
$$;
revoke all on function public.can_access_feedback(uuid, boolean) from public, anon;
grant execute on function public.can_access_feedback(uuid, boolean) to authenticated;

drop policy if exists "Feedback msgs read" on public.app_feedback_messages;
create policy "Feedback msgs read" on public.app_feedback_messages for select to authenticated
  using (public.can_access_feedback(feedback_id));
drop policy if exists "Feedback msgs insert" on public.app_feedback_messages;
create policy "Feedback msgs insert" on public.app_feedback_messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.can_access_feedback(feedback_id, true));
drop policy if exists "Feedback msgs admin delete" on public.app_feedback_messages;
create policy "Feedback msgs admin delete" on public.app_feedback_messages for delete to authenticated
  using (public.is_app_admin());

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
    'community_question', 'community_answer', 'study_reminder', 'feedback_reply'
  ]::text[]));

-- Antwort eines Moderators → Glocke beim Feedback-Absender
create or replace function public.notify_on_feedback_reply()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  select user_id into v_owner from app_feedback where id = new.feedback_id;
  if v_owner is null or v_owner = new.sender_id then return new; end if;
  insert into notifications (user_id, type, title, body, data)
  values (v_owner, 'feedback_reply', 'Antwort auf dein Feedback 💬', left(new.body, 140),
          jsonb_build_object('feedback_id', new.feedback_id, 'url', '/?feedback=open'));
  return new;
exception when others then
  return new;
end;
$$;
drop trigger if exists on_feedback_reply_insert on public.app_feedback_messages;
create trigger on_feedback_reply_insert
  after insert on public.app_feedback_messages
  for each row execute function public.notify_on_feedback_reply();
