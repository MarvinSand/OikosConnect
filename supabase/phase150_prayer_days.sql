-- ─────────────────────────────────────────────────────────────
-- phase150: Gebetstage & Gebetsserie auf dem Server
--
-- Bisher rechnete jeder Client die Serie selbst aus (UTC-Tag, geführter Modus zählte
-- nicht, zweites Gebet für dasselbe Anliegen schlug am Unique-Constraint fehl).
-- Jetzt: ein Eintrag je Nutzer und Tag in `prayer_days` (Zeitzone des Nutzers),
-- geschrieben nur von Triggern. Serie = reine Berechnung daraus. Ein verpasster Tag
-- pro Kalenderwoche wird automatisch überbrückt („Schutztag“).
-- `user_prayer_stats` bleibt für ältere App-Versionen gefüllt.
-- ─────────────────────────────────────────────────────────────

-- Mehrfach für dasselbe Anliegen beten ist erlaubt (UI zeigt „N Personen · M Gebete“)
alter table public.personal_prayer_logs drop constraint if exists personal_prayer_logs_request_id_user_id_key;
create index if not exists idx_ppl_request_user on public.personal_prayer_logs (request_id, user_id);
create index if not exists idx_ppl_user_created on public.personal_prayer_logs (user_id, created_at desc);
create index if not exists idx_pl_user_created on public.prayer_logs (user_id, created_at desc);

alter table public.user_prayer_stats add column if not exists tz text not null default 'Europe/Berlin';

create table if not exists public.prayer_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null,
  prayers integer not null default 0 check (prayers >= 0),
  seconds integer not null default 0 check (seconds >= 0),
  primary key (user_id, day)
);
alter table public.prayer_days enable row level security;
revoke all on public.prayer_days from anon, authenticated;
grant select on public.prayer_days to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'prayer_days' and policyname = 'Own prayer days') then
    create policy "Own prayer days" on public.prayer_days for select to authenticated using (user_id = (select auth.uid()));
  end if;
end $$;

create or replace function public._prayer_tz(p_uid uuid)
returns text language sql stable security definer set search_path to 'public' as $$
  select coalesce((select tz from user_prayer_stats where user_id = p_uid), 'Europe/Berlin');
$$;

-- Serie aus den Gebetstagen. Überbrückte Tage zählen nicht mit, unterbrechen aber nicht.
create or replace function public._prayer_streak(p_uid uuid, p_today date)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare
  d date; v_last date; v_cur int := 0; v_long int := 0; v_week date; v_bridged date[] := '{}';
  v_days int; v_total int; v_old_long int; v_old_total int;
begin
  for d in select day from prayer_days where user_id = p_uid and prayers > 0 and day <= p_today order by day loop
    if v_last is not null and d = v_last + 1 then
      v_cur := v_cur + 1;
    elsif v_last is not null and d = v_last + 2 and date_trunc('week', v_last + 1)::date is distinct from v_week then
      v_week := date_trunc('week', v_last + 1)::date;
      v_bridged := v_bridged || (v_last + 1);
      v_cur := v_cur + 1;
    else
      v_cur := 1; v_bridged := '{}'; v_week := null;
    end if;
    v_long := greatest(v_long, v_cur);
    v_last := d;
  end loop;

  if v_last is null or v_last < p_today - 2
     or (v_last = p_today - 2 and date_trunc('week', p_today - 1)::date is not distinct from v_week) then
    v_cur := 0; v_bridged := '{}'; v_week := null;
  elsif v_last = p_today - 2 then            -- gestern verpasst, Schutztag hält bis heute Abend
    v_week := date_trunc('week', p_today - 1)::date;
    v_bridged := v_bridged || (p_today - 1);
  end if;

  select count(*), coalesce(sum(prayers), 0) into v_days, v_total from prayer_days where user_id = p_uid and prayers > 0;
  select longest_streak, total_prayers into v_old_long, v_old_total from user_prayer_stats where user_id = p_uid;

  return jsonb_build_object(
    'current', v_cur, 'longest', greatest(v_long, coalesce(v_old_long, 0)),
    'prayed_today', coalesce(v_last = p_today, false),
    'at_risk', v_cur > 0 and v_last < p_today,
    'freeze_left', case when v_week is not distinct from date_trunc('week', p_today)::date then 0 else 1 end,
    'bridged', to_jsonb(v_bridged), 'last_day', v_last,
    'total_days', v_days, 'total_prayers', greatest(v_total, coalesce(v_old_total, 0)));
end $$;

-- Ein Gebet (oder Gebetszeit) auf den heutigen Tag buchen
create or replace function public._touch_prayer_day(p_uid uuid, p_prayers integer, p_seconds integer default 0, p_at timestamptz default now())
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_day date; v_today date; s jsonb;
begin
  if p_uid is null then return; end if;
  v_day := (p_at at time zone _prayer_tz(p_uid))::date;
  v_today := (now() at time zone _prayer_tz(p_uid))::date;
  insert into prayer_days (user_id, day, prayers, seconds)
  values (p_uid, v_day, greatest(coalesce(p_prayers, 0), 0), least(greatest(coalesce(p_seconds, 0), 0), 86400))
  on conflict (user_id, day) do update
    set prayers = prayer_days.prayers + excluded.prayers,
        seconds = least(prayer_days.seconds + excluded.seconds, 86400);

  s := _prayer_streak(p_uid, v_today);
  insert into user_prayer_stats (user_id, current_streak, longest_streak, last_prayer_date, total_prayers)
  values (p_uid, (s->>'current')::int, (s->>'longest')::int, (s->>'last_day')::date, (s->>'total_prayers')::int)
  on conflict (user_id) do update
    set current_streak = excluded.current_streak, longest_streak = excluded.longest_streak,
        last_prayer_date = excluded.last_prayer_date, total_prayers = excluded.total_prayers, updated_at = now();
end $$;

create or replace function public.on_prayer_logged()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  perform _touch_prayer_day(new.user_id, 1);
  return new;
exception when others then
  raise warning 'on_prayer_logged: %', sqlerrm;
  return new;
end $$;

-- Geführter Modus: Zeit immer, Gebete nur für freie Themen (Anliegen zählen schon über ihre Logs)
create or replace function public.on_prayer_session()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_logs int;
begin
  select (select count(*) from personal_prayer_logs where user_id = new.user_id and created_at >= new.started_at - interval '5 seconds')
       + (select count(*) from prayer_logs where user_id = new.user_id and created_at >= new.started_at - interval '5 seconds') into v_logs;
  perform _touch_prayer_day(new.user_id, least(greatest(coalesce(new.prayers_count, 0) - v_logs, 0), 100), least(coalesce(new.duration_seconds, 0), 14400));
  return new;
exception when others then
  raise warning 'on_prayer_session: %', sqlerrm;
  return new;
end $$;

-- Ältere App-Versionen schreiben ihre selbst gerechnete Serie: ignorieren
create or replace function public.guard_prayer_stats_client()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'UPDATE' then return old; end if;
  new.current_streak := 0; new.longest_streak := 0; new.total_prayers := 0; new.last_prayer_date := null;
  new.tz := 'Europe/Berlin';
  return new;
end $$;

create or replace trigger prayer_day_from_personal after insert on public.personal_prayer_logs for each row execute function public.on_prayer_logged();
create or replace trigger prayer_day_from_oikos after insert on public.prayer_logs for each row execute function public.on_prayer_logged();
create or replace trigger prayer_day_from_session after insert on public.prayer_sessions for each row execute function public.on_prayer_session();
create or replace trigger guard_prayer_stats_client before insert or update on public.user_prayer_stats for each row execute function public.guard_prayer_stats_client();

-- Zeitzone des Geräts merken (ungültige Angaben werden ignoriert)
create or replace function public._save_prayer_tz(p_uid uuid, p_tz text)
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_old text := _prayer_tz(p_uid);
begin
  if p_tz is null or p_tz = v_old or length(p_tz) > 60 then return v_old; end if;
  begin
    perform now() at time zone p_tz;
  exception when others then return v_old;
  end;
  insert into user_prayer_stats (user_id, tz) values (p_uid, p_tz)
  on conflict (user_id) do update set tz = excluded.tz;
  return p_tz;
end $$;

create or replace function public.get_my_streak(p_tz text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_today date;
begin
  if v_uid is null then return null; end if;
  v_today := (now() at time zone _save_prayer_tz(v_uid, p_tz))::date;
  return _prayer_streak(v_uid, v_today) || jsonb_build_object('today', v_today, 'live', 0);
end $$;

-- Tage in Folge, an denen jemand aus der Community gebetet hat (seit dem Beitritt)
create or replace function public._community_streak(p_community uuid, p_today date)
returns integer language sql stable security definer set search_path to 'public' as $$
  with d as (
    select distinct pd.day
    from community_members cm join prayer_days pd on pd.user_id = cm.user_id
    where cm.community_id = p_community and pd.prayers > 0
      and pd.day between p_today - 400 and p_today and pd.day >= coalesce(cm.joined_at::date, '-infinity'::date)
  ), r as (select day, row_number() over (order by day desc) as rn from d)
  select case when (select max(day) from d) >= p_today - 1
    then (select count(*)::int from r where day = (select max(day) from d) - (rn - 1)::int) else 0 end;
$$;

revoke execute on function public._prayer_tz(uuid), public._prayer_streak(uuid, date), public._touch_prayer_day(uuid, integer, integer, timestamptz),
  public._save_prayer_tz(uuid, text), public._community_streak(uuid, date), public.on_prayer_logged(), public.on_prayer_session(), public.guard_prayer_stats_client()
  from public, anon, authenticated;
revoke execute on function public.get_my_streak(text) from public, anon;
grant execute on function public.get_my_streak(text) to authenticated;

-- Nachtrag aus den vorhandenen Gebeten (einmalig, nur wenn noch leer)
insert into public.prayer_days (user_id, day, prayers, seconds)
select user_id, day, sum(p)::int, least(sum(s), 86400)::int from (
  select user_id, (created_at at time zone 'Europe/Berlin')::date as day, 1 as p, 0 as s from public.personal_prayer_logs
  union all select user_id, (created_at at time zone 'Europe/Berlin')::date, 1, 0 from public.prayer_logs
  union all select ps.user_id, (ps.created_at at time zone 'Europe/Berlin')::date,
    greatest(coalesce(ps.prayers_count, 0)
      - (select count(*) from public.personal_prayer_logs l where l.user_id = ps.user_id and l.created_at between ps.started_at - interval '5 seconds' and ps.created_at + interval '5 seconds')
      - (select count(*) from public.prayer_logs l where l.user_id = ps.user_id and l.created_at between ps.started_at - interval '5 seconds' and ps.created_at + interval '5 seconds'), 0),
    coalesce(ps.duration_seconds, 0) from public.prayer_sessions ps
) x
where user_id in (select id from auth.users) and not exists (select 1 from public.prayer_days)
group by user_id, day;
