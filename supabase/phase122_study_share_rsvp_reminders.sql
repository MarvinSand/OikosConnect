-- phase122: Bibelstudium teilen, zusagen („Ich bin dabei“) und erinnern. Idempotent.
-- 1) Zusagen pro Termin  2) Erinnerungs-Einstellung pro Nutzer
-- 3) Push-Erinnerung per pg_cron (Benachrichtigung -> bestehender Push-Trigger)
-- 4) Bibelstudium als Highlight in „Aktuelles“

set local lock_timeout = '8s'; -- lieber abbrechen als die App blockieren

-- ─── 1. Zusagen ───────────────────────────────────────────────
create table if not exists public.call_room_rsvps (
  room_id uuid not null references public.call_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  occurrence_start timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (room_id, user_id, occurrence_start)
);
create index if not exists call_room_rsvps_user_idx on public.call_room_rsvps (user_id);
create index if not exists call_room_rsvps_start_idx on public.call_room_rsvps (occurrence_start);
alter table public.call_room_rsvps enable row level security;

drop policy if exists "Zusagen lesen" on public.call_room_rsvps;
create policy "Zusagen lesen" on public.call_room_rsvps for select to authenticated
  using (public.can_access_call_room(room_id));
drop policy if exists "Zusage geben" on public.call_room_rsvps;
create policy "Zusage geben" on public.call_room_rsvps for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_access_call_room(room_id));
drop policy if exists "Zusage zurueckziehen" on public.call_room_rsvps;
create policy "Zusage zurueckziehen" on public.call_room_rsvps for delete to authenticated
  using (user_id = (select auth.uid()));

-- Welche Erinnerungen wurden schon verschickt (keine Doppel-Pushes)
create table if not exists public.call_room_reminders_sent (
  room_id uuid not null,
  user_id uuid not null,
  occurrence_start timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (room_id, user_id, occurrence_start)
);
alter table public.call_room_reminders_sent enable row level security; -- keine Policy: nur Server
revoke all on public.call_room_reminders_sent from anon, authenticated;
revoke all on public.call_room_rsvps from anon, authenticated;
grant select, insert, delete on public.call_room_rsvps to authenticated;

-- ─── 2. Einstellung: Minuten vor Beginn (0 = keine Erinnerung) ─
alter table public.profiles
  add column if not exists study_reminder_minutes smallint not null default 10;
-- Seit phase145 gelten Spaltenrechte auf profiles: neue Spalten einzeln freigeben
grant select (study_reminder_minutes) on public.profiles to authenticated;
alter table public.profiles drop constraint if exists profiles_study_reminder_minutes_check;
alter table public.profiles add constraint profiles_study_reminder_minutes_check
  check (study_reminder_minutes in (0, 5, 10, 15, 30, 60));

-- ─── 3. Benachrichtigungstyp + Erinnerungsjob ─────────────────
-- 'study_reminder' steht bereits in notifications_type_check. Die Liste hier bewusst NICHT neu setzen:
-- sie enthielt sonst die später ergänzten Typen (Challenges, Untergruppen, Mentoring …) nicht mehr.
create or replace function public.send_study_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare v_n integer := 0;
begin
  with due as (
    select r.room_id, r.user_id, r.occurrence_start, cr.name, p.study_reminder_minutes as lead
    from public.call_room_rsvps r
    join public.call_rooms cr on cr.id = r.room_id
    join public.profiles p on p.id = r.user_id
    where r.occurrence_start > now() - interval '2 minutes'
      and r.occurrence_start <= now() + interval '60 minutes'
      and p.study_reminder_minutes > 0
      -- nur wer die Studie noch sehen darf (gleiche Regel wie can_access_call_room, aber für r.user_id)
      and (cr.visibility = 'public'
        or (cr.visibility = 'private' and r.user_id = any (cr.member_ids))
        or (cr.community_id is not null and exists (
          select 1 from public.community_members m where m.community_id = cr.community_id and m.user_id = r.user_id)))
      and r.occurrence_start <= now() + (p.study_reminder_minutes * interval '1 minute')
      and not exists (
        select 1 from public.call_room_reminders_sent s
        where s.room_id = r.room_id and s.user_id = r.user_id and s.occurrence_start = r.occurrence_start)
  ), ins as (
    insert into public.call_room_reminders_sent (room_id, user_id, occurrence_start)
    select room_id, user_id, occurrence_start from due
    on conflict do nothing
    returning room_id, user_id, occurrence_start
  ), notif as (
    insert into public.notifications (user_id, type, title, body, data)
    select d.user_id, 'study_reminder',
      'Bibelstudium beginnt gleich 📖',
      d.name || ' startet in ' || greatest(1, ceil(extract(epoch from (d.occurrence_start - now())) / 60)::int) || ' Min.',
      jsonb_build_object('url', '/study/' || d.room_id, 'room_id', d.room_id, 'starts_at', d.occurrence_start)
    from due d join ins i on i.room_id = d.room_id and i.user_id = d.user_id and i.occurrence_start = d.occurrence_start
    returning 1
  )
  select count(*) into v_n from notif;
  -- Aufräumen: alte Zusagen/Erinnerungen
  delete from public.call_room_rsvps where occurrence_start < now() - interval '3 days';
  delete from public.call_room_reminders_sent where occurrence_start < now() - interval '3 days';
  return v_n;
end;
$$;
revoke all on function public.send_study_reminders() from public, anon, authenticated;

-- gleicher Name = vorhandener Job wird ersetzt
select cron.schedule('oikos-study-reminders', '* * * * *', $job$ select public.send_study_reminders(); $job$);

-- ─── 4. Highlight „Bibelstudium“ in Aktuelles ─────────────────
alter table public.home_highlights
  add column if not exists room_id uuid references public.call_rooms(id) on delete cascade;
create index if not exists home_highlights_room_idx on public.home_highlights (room_id);
alter table public.home_highlights drop constraint if exists home_highlights_kind_check;
alter table public.home_highlights add constraint home_highlights_kind_check
  check (kind in ('update', 'event', 'prayer', 'post', 'community_post', 'study'));
alter table public.home_highlights drop constraint if exists home_highlights_ref_check;
alter table public.home_highlights add constraint home_highlights_ref_check check (
  (kind = 'update' and nullif(trim(title), '') is not null)
  or (kind = 'event' and activity_id is not null)
  or (kind = 'prayer' and prayer_id is not null)
  or (kind = 'post' and post_id is not null)
  or (kind = 'community_post' and community_post_id is not null)
  or (kind = 'study' and room_id is not null)
);

create or replace function public.get_home_highlights()
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(jsonb_agg(x.j order by x.is_important desc, x.created_at desc), '[]'::jsonb)
  from (
    select h.is_important, h.created_at,
      case h.kind
        when 'update' then jsonb_build_object(
          'id', h.id, 'kind', 'update', 'title', h.title, 'body', h.body,
          'is_important', h.is_important, 'created_at', h.created_at)
        when 'event' then jsonb_build_object(
          'id', h.id, 'kind', 'event', 'note', h.body, 'is_important', h.is_important,
          'created_at', h.created_at, 'activity_id', a.id, 'title', a.title,
          'emoji', a.activity_emoji, 'location_name', a.location_name,
          'starts_at', a.starts_at, 'ends_at', a.ends_at, 'description', a.description,
          'recurrence_freq', a.recurrence_freq, 'recurrence_interval', a.recurrence_interval,
          'recurrence_weekdays', a.recurrence_weekdays, 'recurrence_end_date', a.recurrence_end_date,
          'recurrence_dates', a.recurrence_dates, 'avatar_url', a.avatar_url)
        when 'prayer' then jsonb_build_object(
          'id', h.id, 'kind', 'prayer', 'note', h.body, 'is_important', h.is_important,
          'created_at', h.created_at, 'prayer_id', p.id, 'title', p.title,
          'description', p.description,
          'author_name', coalesce(nullif(pr.full_name, ''), pr.username))
        when 'post' then jsonb_build_object(
          'id', h.id, 'kind', 'post', 'note', h.body, 'is_important', h.is_important,
          'created_at', h.created_at, 'post_id', fp.id, 'title', fp.title,
          'description', fp.body, 'photo_url', fp.photo_url,
          'author_name', coalesce(nullif(fpr.full_name, ''), fpr.username))
        when 'study' then jsonb_build_object(
          'id', h.id, 'kind', 'study', 'note', h.body, 'is_important', h.is_important,
          'created_at', h.created_at, 'room_id', cr.id, 'title', cr.name,
          'description', cr.description, 'starts_at', cr.starts_at, 'ends_at', cr.ends_at,
          'recurrence_freq', cr.recurrence_freq, 'recurrence_interval', cr.recurrence_interval,
          'recurrence_weekdays', cr.recurrence_weekdays, 'recurrence_end_date', cr.recurrence_end_date,
          'recurrence_dates', cr.recurrence_dates, 'schedule_weekday', cr.schedule_weekday,
          'schedule_time', cr.schedule_time, 'schedule_tz', cr.schedule_tz)
        when 'community_post' then jsonb_build_object(
          'id', h.id, 'kind', 'community_post', 'note', h.body, 'is_important', h.is_important,
          'created_at', h.created_at, 'community_post_id', cp.id, 'community_id', cc.id,
          'community_name', cc.name, 'title', cp.title, 'description', cp.content,
          'author_name', coalesce(nullif(cpr.full_name, ''), cpr.username))
      end as j
    from public.home_highlights h
    left join public.world_map_activities a
      on h.kind = 'event' and a.id = h.activity_id
         and a.is_public is true
         and (a.expires_at is null or a.expires_at > now())
         and not public.is_blocked_pair(a.author_id)
    left join public.personal_prayer_requests p
      on h.kind = 'prayer' and p.id = h.prayer_id
         and p.visibility = 'public'
         and p.moderation_hidden_at is null and p.moderation_deleted_at is null
         and not public.is_blocked_pair(p.owner_id)
    left join public.profiles pr on pr.id = p.owner_id
    left join public.feed_posts fp
      on h.kind = 'post' and fp.id = h.post_id
         and fp.is_public is true
         and fp.moderation_hidden_at is null and fp.moderation_deleted_at is null
         and not public.is_blocked_pair(fp.author_id)
    left join public.profiles fpr on fpr.id = fp.author_id
    left join public.community_posts cp
      on h.kind = 'community_post' and cp.id = h.community_post_id
         and cp.moderation_hidden_at is null and cp.moderation_deleted_at is null
         and not public.is_blocked_pair(cp.author_id)
    left join public.call_rooms cr
      on h.kind = 'study' and cr.id = h.room_id
         and cr.is_study is true and cr.visibility = 'public'
         and not public.is_blocked_pair(cr.created_by)
    left join public.communities cc on cc.id = cp.community_id and cc.is_public is true
    left join public.profiles cpr on cpr.id = cp.author_id
    where (h.expires_at is null or h.expires_at > now())
      and (h.kind = 'update' or a.id is not null or p.id is not null
           or fp.id is not null or cr.id is not null or (cp.id is not null and cc.id is not null))
  ) x
  where x.j is not null;
$$;

revoke all on function public.get_home_highlights() from public, anon;
grant execute on function public.get_home_highlights() to authenticated;
