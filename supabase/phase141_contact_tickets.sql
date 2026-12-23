-- Kontakt-Tickets: Nutzer dürfen auch auf erledigte Anfragen weiterschreiben (öffnet sie
-- wieder); optional Antwort per E-Mail (email_reply). Idempotent.
alter table public.app_feedback add column if not exists email_reply boolean not null default false;

create or replace function public.can_post_feedback_message(p_feedback_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from app_feedback f
    where f.id = p_feedback_id
      and ((f.user_id = (select auth.uid()) and not public.is_app_admin())
           or (public.is_app_admin() and f.status = 'open')
           or (f.user_id = (select auth.uid()) and f.status = 'open'))
  );
$$;
revoke all on function public.can_post_feedback_message(uuid) from public, anon;
grant execute on function public.can_post_feedback_message(uuid) to authenticated;

drop policy if exists "Feedback msgs insert" on public.app_feedback_messages;
create policy "Feedback msgs insert" on public.app_feedback_messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.can_post_feedback_message(feedback_id));

-- Schreibt der Absender auf ein erledigtes Ticket, wird es wieder geöffnet.
create or replace function public.reopen_feedback_on_user_reply()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update app_feedback set status = 'open', handled_by = null, handled_at = null
  where id = new.feedback_id and user_id = new.sender_id and status = 'done';
  return new;
end;
$$;
drop trigger if exists on_feedback_user_reply_reopen on public.app_feedback_messages;
create trigger on_feedback_user_reply_reopen
  after insert on public.app_feedback_messages
  for each row execute function public.reopen_feedback_on_user_reply();
