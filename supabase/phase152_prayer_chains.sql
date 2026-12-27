-- ─────────────────────────────────────────────────────────────
-- phase152: Gemeinsame Gebetskette
--
-- Eine Community betet N Tage am Stück für ein Thema. Jeder Tag, an dem mindestens
-- eine Person „mitgebetet“ hat, ist ein Kettenglied. Fehlt ein Tag, beginnt die Kette neu.
-- Lesen per RLS (nur Mitglieder), Schreiben nur über RPCs.
-- ─────────────────────────────────────────────────────────────

create table if not exists public.prayer_chains (
  id           uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id) on delete cascade,
  title        text not null check (char_length(btrim(title)) between 2 and 80),
  description  text check (char_length(description) <= 400),
  emoji        text not null default '🙏' check (char_length(emoji) <= 16),
  goal_days    integer not null default 7 check (goal_days between 3 and 40),
  tz           text not null default 'Europe/Berlin',
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  completed_at timestamptz,
  ended_at     timestamptz
);
create table if not exists public.prayer_chain_days (
  chain_id   uuid not null references public.prayer_chains(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  day        date not null,
  created_at timestamptz not null default now(),
  primary key (chain_id, day, user_id)
);
create index if not exists idx_prayer_chains_community on public.prayer_chains (community_id, created_at desc);
create index if not exists idx_prayer_chains_created_by on public.prayer_chains (created_by);
create index if not exists idx_prayer_chain_days_user on public.prayer_chain_days (user_id, day desc);

alter table public.prayer_chains enable row level security;
alter table public.prayer_chain_days enable row level security;
revoke all on public.prayer_chains, public.prayer_chain_days from anon, authenticated;
grant select on public.prayer_chains, public.prayer_chain_days to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'prayer_chains' and policyname = 'Members read chains') then
    create policy "Members read chains" on public.prayer_chains for select to authenticated using (public.is_community_member(community_id));
    create policy "Hide blocked users" on public.prayer_chains as restrictive for select to authenticated using (created_by is null or not public.is_blocked_pair(created_by));
    create policy "Members read chain days" on public.prayer_chain_days for select to authenticated
      using (exists (select 1 from public.prayer_chains c where c.id = chain_id));
    create policy "Hide blocked users" on public.prayer_chain_days as restrictive for select to authenticated using (not public.is_blocked_pair(user_id));
  end if;
end $$;

create or replace function public._chain_run(p_chain uuid, p_today date)
returns integer language sql stable security definer set search_path to 'public' as $$
  with d as (select distinct day from prayer_chain_days where chain_id = p_chain and day <= p_today),
       r as (select day, row_number() over (order by day desc) as rn from d)
  select case when (select max(day) from d) >= p_today - 1
    then (select count(*)::int from r where day = (select max(day) from d) - (rn - 1)::int) else 0 end;
$$;

-- Eine Kette aus Sicht einer Person (Aufrufer prüft den Zugriff)
create or replace function public._chain_json(c prayer_chains, p_uid uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  with t as (select (now() at time zone c.tz)::date as today),
  seen as (select d.* from prayer_chain_days d where d.chain_id = c.id and not _blocked_between(p_uid, d.user_id)),
  ppl as (select s.user_id, max(s.created_at) as at, count(*) as days from seen s group by s.user_id)
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'description', c.description, 'emoji', c.emoji, 'goal_days', c.goal_days,
    'created_by', c.created_by, 'created_at', c.created_at, 'completed_at', c.completed_at, 'ended_at', c.ended_at,
    'run', case when c.completed_at is not null then greatest(c.goal_days, _chain_run(c.id, t.today)) else _chain_run(c.id, t.today) end,
    'today_people', (select count(*) from prayer_chain_days d where d.chain_id = c.id and d.day = t.today),
    'mine_today', exists (select 1 from prayer_chain_days d where d.chain_id = c.id and d.day = t.today and d.user_id = p_uid),
    'mine_days', (select count(*) from prayer_chain_days d where d.chain_id = c.id and d.user_id = p_uid),
    'participants_count', (select count(distinct d.user_id) from prayer_chain_days d where d.chain_id = c.id),
    'participants', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name, 'avatar_url', p.avatar_url, 'days', x.days) order by x.at desc)
      from (select * from ppl order by at desc limit 12) x join profiles p on p.id = x.user_id), '[]'::jsonb),
    'can_manage', c.created_by is not distinct from p_uid or exists (select 1 from community_members m where m.community_id = c.community_id and m.user_id = p_uid and m.role = 'admin'),
    'community', (select jsonb_build_object('id', k.id, 'name', k.name, 'avatar_url', k.avatar_url) from communities k where k.id = c.community_id))
  from t;
$$;

create or replace function public.get_prayer_chains(p_community uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select case when not is_community_member(p_community) then '[]'::jsonb else coalesce((
    select jsonb_agg(_chain_json(c, auth.uid()) order by (c.completed_at is not null), c.created_at desc)
    from prayer_chains c
    where c.community_id = p_community and c.ended_at is null and (c.completed_at is null or c.completed_at > now() - interval '7 days')
      and (c.created_by is null or not is_blocked_pair(c.created_by))), '[]'::jsonb) end;
$$;

create or replace function public.create_prayer_chain(p_community uuid, p_title text, p_description text default null, p_emoji text default '🙏', p_goal integer default 7, p_tz text default 'Europe/Berlin')
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); c prayer_chains; v_com communities; v_name text;
begin
  if v_uid is null or not is_community_member(p_community) then raise exception 'not_a_member'; end if;
  if is_user_banned() then raise exception 'banned'; end if;
  if (select count(*) from prayer_chains where community_id = p_community and completed_at is null and ended_at is null) >= 3 then raise exception 'too_many_chains'; end if;
  if (select count(*) from prayer_chains where created_by = v_uid and created_at > now() - interval '24 hours') >= 5 then raise exception 'rate_limited'; end if;
  begin perform now() at time zone p_tz; exception when others then p_tz := 'Europe/Berlin'; end;
  insert into prayer_chains (community_id, title, description, emoji, goal_days, tz, created_by)
  values (p_community, btrim(p_title), nullif(btrim(p_description), ''), coalesce(nullif(btrim(p_emoji), ''), '🙏'), p_goal, coalesce(p_tz, 'Europe/Berlin'), v_uid)
  returning * into c;

  -- Mitglieder informieren (nicht in den großen, automatischen Regions-Gruppen)
  select * into v_com from communities where id = p_community;
  if v_com.region_key is null then
    v_name := coalesce(_display_name(v_uid), 'Jemand');
    begin
      insert into notifications (user_id, type, title, body, data)
      select m.user_id, 'prayer_chain', left('Neue Gebetskette in ' || v_com.name || ' 🔗', 200),
        left(v_name || ': ' || c.emoji || ' ' || c.title || ' – ' || c.goal_days || ' Tage am Stück. Bete mit!', 240),
        jsonb_build_object('chain_id', c.id, 'community_id', p_community, 'sender_id', v_uid, 'url', '/community/' || p_community || '?chain=' || c.id)
      from community_members m
      where m.community_id = p_community and m.user_id <> v_uid and not _blocked_between(v_uid, m.user_id);
    exception when others then raise warning 'create_prayer_chain notify: %', sqlerrm;
    end;
  end if;
  return _chain_json(c, v_uid);
end $$;

create or replace function public.pray_in_chain(p_chain uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); c prayer_chains; v_today date; v_new int; v_done boolean := false;
begin
  select * into c from prayer_chains where id = p_chain for update;
  if v_uid is null or c.id is null or not is_community_member(c.community_id) then raise exception 'not_a_member'; end if;
  if is_user_banned() then raise exception 'banned'; end if;
  if c.ended_at is not null then raise exception 'chain_ended'; end if;
  v_today := (now() at time zone c.tz)::date;
  insert into prayer_chain_days (chain_id, user_id, day) values (c.id, v_uid, v_today) on conflict do nothing;
  get diagnostics v_new = row_count;
  if v_new > 0 then perform _touch_prayer_day(v_uid, 1); end if;

  if c.completed_at is null and _chain_run(c.id, v_today) >= c.goal_days then
    update prayer_chains set completed_at = now() where id = c.id returning * into c;
    v_done := true;
    begin
      insert into notifications (user_id, type, title, body, data)
      select distinct d.user_id, 'prayer_chain', 'Geschafft: ' || c.goal_days || ' Tage am Stück gebetet 🎉', left(c.emoji || ' ' || c.title, 240),
        jsonb_build_object('chain_id', c.id, 'community_id', c.community_id, 'url', '/community/' || c.community_id || '?chain=' || c.id)
      from prayer_chain_days d join community_members m on m.community_id = c.community_id and m.user_id = d.user_id
      where d.chain_id = c.id and d.user_id <> v_uid;
    exception when others then raise warning 'pray_in_chain notify: %', sqlerrm;
    end;
  end if;
  return _chain_json(c, v_uid) || jsonb_build_object('just_completed', v_done, 'was_new', v_new > 0);
end $$;

create or replace function public.end_prayer_chain(p_chain uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  update prayer_chains set ended_at = now()
  where id = p_chain and ended_at is null and (created_by = auth.uid() or is_community_admin(community_id));
  if not found then raise exception 'not_allowed'; end if;
end $$;

-- Abends erinnern, wenn eine laufende Kette heute noch offen ist (nur wer zuletzt mitgebetet hat)
create or replace function public.remind_prayer_chains()
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  insert into notifications (user_id, type, title, body, data)
  select distinct d.user_id, 'prayer_chain', 'Eure Gebetskette braucht dich heute 🔗',
    left(c.emoji || ' ' || c.title || ': Tag ' || (x.run + 1) || ' von ' || c.goal_days || ' ist noch offen.', 240),
    jsonb_build_object('chain_id', c.id, 'community_id', c.community_id, 'url', '/community/' || c.community_id || '?chain=' || c.id)
  from prayer_chains c
  cross join lateral (select (now() at time zone c.tz)::date as today) t
  cross join lateral (select _chain_run(c.id, t.today) as run) x
  join prayer_chain_days d on d.chain_id = c.id and d.day >= t.today - 3
  join community_members m on m.community_id = c.community_id and m.user_id = d.user_id
  where c.completed_at is null and c.ended_at is null and x.run >= 1
    and not exists (select 1 from prayer_chain_days h where h.chain_id = c.id and h.day = t.today);
end $$;

revoke execute on function public._chain_run(uuid, date), public._chain_json(prayer_chains, uuid), public.remind_prayer_chains() from public, anon, authenticated;
revoke execute on function public.get_prayer_chains(uuid), public.create_prayer_chain(uuid, text, text, text, integer, text), public.pray_in_chain(uuid), public.end_prayer_chain(uuid) from public, anon;
grant execute on function public.get_prayer_chains(uuid), public.create_prayer_chain(uuid, text, text, text, integer, text), public.pray_in_chain(uuid), public.end_prayer_chain(uuid) to authenticated;

select cron.schedule('oikos-prayer-chains', '0 17 * * *', 'select public.remind_prayer_chains()');
