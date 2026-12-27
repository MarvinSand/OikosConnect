-- ─────────────────────────────────────────────────────────────
-- phase154: Live-Gebet
--
-- Alle sehen dieselbe Minute: slot = floor(epoch / 60). Je Minute ein öffentliches,
-- offenes Anliegen (am längsten nicht gezeigt zuerst, höchstens alle 8 Minuten),
-- sonst ein allgemeines Thema (Texte im Client). Chat, Amen und Sprachraum sind nur
-- für Personen, die gerade dabei sind (Herzschlag in live_prayer_presence).
-- ─────────────────────────────────────────────────────────────

create table if not exists public.live_prayer_slots (
  slot       bigint primary key,
  request_id uuid references public.personal_prayer_requests(id) on delete set null,
  topic      integer not null
);
create index if not exists idx_live_slots_request on public.live_prayer_slots (request_id, slot desc) where request_id is not null;

create table if not exists public.live_prayer_presence (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  joined_at  timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  seconds    integer not null default 0,   -- noch nicht auf den Gebetstag gebucht
  total      integer not null default 0,   -- seit dem Beitreten
  invited_at timestamptz
);
create index if not exists idx_live_presence_seen on public.live_prayer_presence (last_seen desc);

create table if not exists public.live_prayer_messages (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind in ('text', 'amen')),
  body       text check (char_length(body) <= 300),
  slot       bigint not null,
  created_at timestamptz not null default now(),
  removed_at timestamptz
);
create unique index if not exists uq_live_amen on public.live_prayer_messages (user_id, slot) where kind = 'amen';
create index if not exists idx_live_messages_created on public.live_prayer_messages (created_at desc);
create index if not exists idx_live_messages_slot on public.live_prayer_messages (slot) where kind = 'amen';

alter table public.live_prayer_slots enable row level security;
alter table public.live_prayer_presence enable row level security;
alter table public.live_prayer_messages enable row level security;
revoke all on public.live_prayer_slots, public.live_prayer_presence, public.live_prayer_messages from anon, authenticated;
grant select on public.live_prayer_messages to authenticated;

create or replace function public.is_in_live_prayer()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from live_prayer_presence where user_id = auth.uid() and last_seen > now() - interval '90 seconds');
$$;

do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'live_prayer_messages' and policyname = 'Read while inside') then
    create policy "Read while inside" on public.live_prayer_messages for select to authenticated
      using ((select public.is_in_live_prayer()) and created_at > now() - interval '60 minutes');
    create policy "Hide blocked users" on public.live_prayer_messages as restrictive for select to authenticated using (not public.is_blocked_pair(user_id));
  end if;
end $$;

create or replace function public._live_slot(p_at timestamptz default clock_timestamp())
returns bigint language sql stable set search_path to 'public' as $$ select floor(extract(epoch from p_at) / 60)::bigint; $$;

create or replace function public._live_fill_slots(p_slot bigint)
returns void language plpgsql security definer set search_path to 'public' as $$
declare s bigint; v_req uuid;
begin
  for i in 0..2 loop
    s := p_slot + i;
    if exists (select 1 from live_prayer_slots where slot = s) then continue; end if;
    v_req := null;
    select r.id into v_req
    from personal_prayer_requests r
    left join lateral (select max(l.slot) as last from live_prayer_slots l where l.request_id = r.id) l on true
    where r.visibility = 'public' and coalesce(r.is_answered, false) = false
      and r.moderation_deleted_at is null and r.moderation_hidden_at is null
      and (l.last is null or l.last < s - 7) and not is_user_banned(r.owner_id)
    order by l.last nulls first, random() limit 1;
    insert into live_prayer_slots (slot, request_id, topic) values (s, v_req, (s % 24)::int) on conflict (slot) do nothing;
  end loop;
end $$;

create or replace function public._live_slot_json(s live_prayer_slots, p_uid uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('slot', s.slot, 'topic', s.topic, 'request', (
    select jsonb_build_object('id', r.id, 'title', r.title, 'description', r.description, 'category', r.category, 'created_at', r.created_at, 'mine', r.owner_id = p_uid,
      'prayed', (select count(distinct l.user_id) from personal_prayer_logs l where l.request_id = r.id),
      'owner', jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name, 'avatar_url', p.avatar_url))
    from personal_prayer_requests r join profiles p on p.id = r.owner_id
    where r.id = s.request_id and r.visibility = 'public' and coalesce(r.is_answered, false) = false
      and r.moderation_deleted_at is null and r.moderation_hidden_at is null and not _blocked_between(p_uid, r.owner_id)));
$$;

-- Gebetszeit auf den Tag buchen; eine volle Minute dabei zählt als Gebet
create or replace function public._live_flush(p_uid uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_sec int; v_total int; v_today date := (now() at time zone _prayer_tz(p_uid))::date;
begin
  select seconds, total into v_sec, v_total from live_prayer_presence where user_id = p_uid;
  if coalesce(v_sec, 0) = 0 then return; end if;
  update live_prayer_presence set seconds = 0 where user_id = p_uid;
  perform _touch_prayer_day(p_uid,
    case when v_total >= 60 and not exists (select 1 from prayer_days where user_id = p_uid and day = v_today and prayers > 0) then 1 else 0 end, v_sec);
end $$;

-- Dauerhafter öffentlicher Sprachraum (feste ID), angelegt vom ersten App-Admin
create or replace function public._live_voice_room()
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_id constant uuid := '1fe9b37e-0154-4000-a000-000000000154'; v_admin uuid;
begin
  if exists (select 1 from call_rooms where id = v_id) then return v_id; end if;
  select user_id into v_admin from app_admins order by created_at limit 1;
  if v_admin is null then return null; end if;
  insert into call_rooms (id, name, kind, created_by, is_study, visibility) values (v_id, 'Live-Gebet', 'audio', v_admin, false, 'public') on conflict (id) do nothing;
  return v_id;
end $$;

-- Beitreten + Herzschlag (alle ~20 s): Minute, Anliegen, wer dabei ist
create or replace function public.live_prayer_tick(p_join boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_now timestamptz := clock_timestamp(); v_slot bigint; pr live_prayer_presence; v_delta int; v_out jsonb;
begin
  if v_uid is null then return null; end if;
  if is_user_banned() then raise exception 'banned'; end if;
  v_slot := _live_slot(v_now);
  perform _live_fill_slots(v_slot);

  select * into pr from live_prayer_presence where user_id = v_uid for update;
  if pr.user_id is null then
    insert into live_prayer_presence (user_id, joined_at, last_seen) values (v_uid, v_now, v_now) on conflict (user_id) do update set last_seen = excluded.last_seen;
  elsif pr.last_seen < v_now - interval '90 seconds' then
    perform _live_flush(v_uid);
    update live_prayer_presence set joined_at = v_now, last_seen = v_now, seconds = 0, total = 0 where user_id = v_uid;
  else
    v_delta := least(greatest(round(extract(epoch from v_now - pr.last_seen))::int, 0), 60);
    update live_prayer_presence set last_seen = v_now, seconds = seconds + v_delta, total = total + v_delta where user_id = v_uid;
    if pr.seconds + v_delta >= 60 then perform _live_flush(v_uid); end if;
  end if;

  v_out := jsonb_build_object(
    'now', (extract(epoch from clock_timestamp()) * 1000)::bigint, 'slot', v_slot,
    'slots', (select jsonb_agg(_live_slot_json(s, v_uid) order by s.slot) from live_prayer_slots s where s.slot between v_slot and v_slot + 2),
    'count', (select count(*) from live_prayer_presence where last_seen > v_now - interval '90 seconds'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name, 'avatar_url', p.avatar_url) || coalesce(x.spot, '{}'::jsonb) order by x.joined_at)
      from (select l.user_id, l.joined_at,
              -- Lichter nur für auf der Weltkarte Sichtbare und nur als ungefährer Ort
              (select jsonb_build_object('lat', round(coalesce(q.city_lat, q.latitude)::numeric, 1), 'lng', round(coalesce(q.city_lng, q.longitude)::numeric, 1))
                 from profiles q where q.id = l.user_id and q.show_on_world_map = true and coalesce(q.location_precision_public, 'hidden') <> 'hidden' and coalesce(q.city_lat, q.latitude) is not null) as spot
            from live_prayer_presence l where l.last_seen > v_now - interval '90 seconds' and not _blocked_between(v_uid, l.user_id)
            order by l.joined_at limit 60) x join profiles p on p.id = x.user_id), '[]'::jsonb),
    'amens', (select count(*) from live_prayer_messages where kind = 'amen' and slot = v_slot),
    'mine', exists (select 1 from live_prayer_messages where kind = 'amen' and slot = v_slot and user_id = v_uid));
  if p_join then
    v_out := v_out || jsonb_build_object('room', _live_voice_room(), 'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'user_id', m.user_id, 'kind', m.kind, 'body', m.body, 'slot', m.slot, 'created_at', m.created_at,
          'user', jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name, 'avatar_url', p.avatar_url)) order by m.created_at)
      from (select * from live_prayer_messages where kind = 'text' and removed_at is null and created_at > v_now - interval '30 minutes'
              and not _blocked_between(v_uid, user_id) order by created_at desc limit 40) m join profiles p on p.id = m.user_id), '[]'::jsonb));
  end if;
  return v_out;
end $$;

create or replace function public.leave_live_prayer()
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform _live_flush(auth.uid());
  update live_prayer_presence set last_seen = now() - interval '1 day' where user_id = auth.uid();
end $$;

-- 'amen' (höchstens einmal je Minute, zählt als Gebet) oder 'text'
create or replace function public.send_live_prayer(p_kind text, p_body text default null, p_slot bigint default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_slot bigint := _live_slot(); m live_prayer_messages; v_req uuid; v_body text := btrim(coalesce(p_body, ''));
begin
  if v_uid is null or not is_in_live_prayer() then raise exception 'not_in_live'; end if;
  if is_user_banned() then raise exception 'banned'; end if;
  if p_kind = 'amen' then
    if p_slot = v_slot - 1 then v_slot := p_slot; end if;   -- kurz vor dem Wechsel getippt
    insert into live_prayer_messages (user_id, kind, slot) values (v_uid, 'amen', v_slot) on conflict do nothing returning * into m;
    if m.id is null then return jsonb_build_object('new', false); end if;
    select r.id into v_req from live_prayer_slots s join personal_prayer_requests r on r.id = s.request_id
    where s.slot = v_slot and r.owner_id <> v_uid and r.visibility = 'public' and r.moderation_deleted_at is null and r.moderation_hidden_at is null and not _blocked_between(v_uid, r.owner_id);
    if v_req is not null and not exists (select 1 from personal_prayer_logs where request_id = v_req and user_id = v_uid and created_at > now() - interval '20 hours') then
      insert into personal_prayer_logs (request_id, user_id) values (v_req, v_uid);   -- Trigger: Gebetstag + „hat für dich gebetet“
    else
      perform _touch_prayer_day(v_uid, 1);
    end if;
    return jsonb_build_object('new', true, 'id', m.id);
  elsif p_kind = 'text' then
    if char_length(v_body) not between 1 and 300 then raise exception 'invalid_text'; end if;
    if (select count(*) from live_prayer_messages where user_id = v_uid and kind = 'text' and created_at > now() - interval '15 seconds') >= 5 then raise exception 'rate_limited'; end if;
    insert into live_prayer_messages (user_id, kind, body, slot) values (v_uid, 'text', v_body, v_slot) returning * into m;
    return jsonb_build_object('id', m.id, 'user_id', v_uid, 'kind', 'text', 'body', m.body, 'slot', m.slot, 'created_at', m.created_at);
  end if;
  raise exception 'invalid_kind';
end $$;

-- Eigene Nachricht zurücknehmen, Moderatoren jede (Text wird geleert, Realtime meldet die Änderung)
create or replace function public.remove_live_message(p_id uuid)
returns void language sql security definer set search_path to 'public' as $$
  update live_prayer_messages set removed_at = now(), body = '' where id = p_id and kind = 'text' and (user_id = auth.uid() or is_app_admin());
$$;

-- Geschwister einladen: höchstens alle 3 Stunden je Person, je Empfänger höchstens eine Einladung in 6 Stunden
create or replace function public.invite_to_live_prayer()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_n int;
begin
  if v_uid is null or not is_in_live_prayer() then raise exception 'not_in_live'; end if;
  if is_user_banned() then raise exception 'banned'; end if;
  if exists (select 1 from live_prayer_presence where user_id = v_uid and invited_at > now() - interval '3 hours') then raise exception 'rate_limited'; end if;
  update live_prayer_presence set invited_at = now() where user_id = v_uid;
  insert into notifications (user_id, type, title, body, data)
  select f.other, 'live_prayer', left(coalesce(_display_name(v_uid), 'Jemand') || ' betet gerade live 🔴', 200), 'Komm dazu und bete ein paar Minuten mit.',
    jsonb_build_object('sender_id', v_uid, 'url', '/live')
  from (select case when requester_id = v_uid then addressee_id else requester_id end as other from friendships where status = 'accepted' and v_uid in (requester_id, addressee_id)) f
  where not _blocked_between(v_uid, f.other)
    and not exists (select 1 from notifications n where n.user_id = f.other and n.type = 'live_prayer' and n.created_at > now() - interval '6 hours')
    and not exists (select 1 from live_prayer_presence l where l.user_id = f.other and l.last_seen > now() - interval '90 seconds');
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Für die Startseite (ohne beizutreten)
create or replace function public.get_live_prayer_status()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'count', (select count(*) from live_prayer_presence where last_seen > now() - interval '90 seconds'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name, 'avatar_url', p.avatar_url))
      from (select user_id from live_prayer_presence where last_seen > now() - interval '90 seconds' and not _blocked_between(auth.uid(), user_id) order by joined_at limit 4) x join profiles p on p.id = x.user_id), '[]'::jsonb),
    'open', (select count(*) from personal_prayer_requests where visibility = 'public' and coalesce(is_answered, false) = false and moderation_deleted_at is null and moderation_hidden_at is null))
  where auth.uid() is not null;
$$;

-- Chattexte nach 7 Tagen leeren
create or replace function public.clear_old_live_messages()
returns void language sql security definer set search_path to 'public' as $$
  update live_prayer_messages set body = '', removed_at = coalesce(removed_at, now()) where kind = 'text' and body <> '' and created_at < now() - interval '7 days';
$$;

create or replace function public.get_my_streak(p_tz text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_today date;
begin
  if v_uid is null then return null; end if;
  v_today := (now() at time zone _save_prayer_tz(v_uid, p_tz))::date;
  return _prayer_streak(v_uid, v_today) || jsonb_build_object('today', v_today,
    'live', (select count(*) from live_prayer_presence where last_seen > now() - interval '90 seconds'));
end $$;

revoke execute on function public._live_slot(timestamptz), public._live_fill_slots(bigint), public._live_slot_json(live_prayer_slots, uuid), public._live_flush(uuid),
  public._live_voice_room(), public.clear_old_live_messages() from public, anon, authenticated;
revoke execute on function public.is_in_live_prayer(), public.live_prayer_tick(boolean), public.leave_live_prayer(), public.send_live_prayer(text, text, bigint),
  public.remove_live_message(uuid), public.invite_to_live_prayer(), public.get_live_prayer_status() from public, anon;
grant execute on function public.is_in_live_prayer(), public.live_prayer_tick(boolean), public.leave_live_prayer(), public.send_live_prayer(text, text, bigint),
  public.remove_live_message(uuid), public.invite_to_live_prayer(), public.get_live_prayer_status() to authenticated;

select cron.schedule('oikos-live-prayer-cleanup', '20 3 * * *', 'select public.clear_old_live_messages()');

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'live_prayer_messages') then
    alter publication supabase_realtime add table public.live_prayer_messages;
  end if;
end $$;
