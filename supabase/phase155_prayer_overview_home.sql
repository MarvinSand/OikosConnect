-- ─────────────────────────────────────────────────────────────
-- phase155: „Mein Gebet“, Startseite (Start in 3 Schritten, Neu dabei, Event-Foto),
-- Monatsrückblick und Feed-Seite mit Medien/Frage des Tages
-- ─────────────────────────────────────────────────────────────

create or replace function public._mini_profile(p_uid uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('id', id, 'username', username, 'full_name', full_name, 'avatar_url', avatar_url) from profiles where id = p_uid;
$$;

create or replace function public.get_my_prayer_overview(p_tz text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_tz text; v_today date; v_from date; v_at timestamptz;
  v_open jsonb; v_for jsonb; v_with jsonb; v_me jsonb; v_com jsonb; v_chains jsonb; v_month jsonb; v_days jsonb;
begin
  if v_uid is null then return null; end if;
  v_tz := _save_prayer_tz(v_uid, p_tz);
  v_today := (now() at time zone v_tz)::date;
  v_from := date_trunc('month', v_today)::date;
  v_at := v_from::timestamp at time zone v_tz;

  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'prayers', prayers, 'seconds', seconds) order by day desc), '[]'::jsonb) into v_days
  from prayer_days where user_id = v_uid and day > v_today - 62;

  -- Offene Anliegen: eigene und die für Menschen auf der Oikos-Map
  select coalesce(jsonb_agg(to_jsonb(x) - 'sort' order by x.sort desc), '[]'::jsonb) into v_open from (
    select * from (
      select r.id, 'personal' as kind, r.title, r.category, r.visibility, null::text as person_name, null::uuid as person_id, null::uuid as map_id,
        l.people as prayed_people, l.last as last_prayed_at, greatest(r.created_at, coalesce(l.last, r.created_at)) as sort
      from personal_prayer_requests r
      left join lateral (select count(distinct g.user_id) filter (where g.user_id <> v_uid) as people, max(g.created_at) as last from personal_prayer_logs g where g.request_id = r.id) l on true
      where r.owner_id = v_uid and coalesce(r.is_answered, false) = false and r.moderation_deleted_at is null
      union all
      select pr.id, 'oikos', pr.title, null, pr.visibility, op.name, op.id, op.map_id, l.people, l.last, greatest(pr.created_at, coalesce(l.last, pr.created_at))
      from prayer_requests pr join oikos_people op on op.id = pr.person_id join oikos_maps m on m.id = op.map_id and m.user_id = v_uid
      left join lateral (select count(distinct g.user_id) filter (where g.user_id <> v_uid) as people, max(g.created_at) as last from prayer_logs g where g.prayer_request_id = pr.id) l on true
      where coalesce(pr.is_answered, false) = false
    ) y order by y.sort desc limit 60) x;

  -- Für wen ich bete: Oikos-Personen und Geschwister, deren Anliegen ich mitgebetet habe
  select coalesce(jsonb_agg(to_jsonb(x) order by x.last_prayed_at desc nulls last), '[]'::jsonb) into v_for from (
    select * from (
      select 'oikos' as type, op.id, op.map_id, op.name, null::text as full_name, null::text as username, (select p.avatar_url from profiles p where p.id = op.linked_user_id) as avatar_url,
        (select count(*) from prayer_requests pr where pr.person_id = op.id and coalesce(pr.is_answered, false) = false) as open, l.last as last_prayed_at, coalesce(l.times, 0) as times
      from oikos_people op join oikos_maps m on m.id = op.map_id and m.user_id = v_uid and m.kind is distinct from 'siblings'
      left join lateral (select max(g.created_at) as last, count(*) as times from prayer_logs g join prayer_requests pr on pr.id = g.prayer_request_id where pr.person_id = op.id and g.user_id = v_uid) l on true
      where l.last is not null or exists (select 1 from prayer_requests pr where pr.person_id = op.id and coalesce(pr.is_answered, false) = false)
      union all
      select 'user', p.id, null, null, p.full_name, p.username, p.avatar_url,
        (select count(*) from personal_prayer_requests r where r.owner_id = p.id and coalesce(r.is_answered, false) = false and _can_see_prayer_as(v_uid, r.id)), g.last, g.times
      from (select r.owner_id, max(l.created_at) as last, count(*) as times from personal_prayer_logs l join personal_prayer_requests r on r.id = l.request_id
            where l.user_id = v_uid and r.owner_id <> v_uid group by r.owner_id) g join profiles p on p.id = g.owner_id
      where not _blocked_between(v_uid, p.id)
    ) y order by y.last_prayed_at desc nulls last limit 40) x;

  -- Mit wem ich bete: gleiche Anliegen, gleiche Kettentage, gleiche Live-Minute (90 Tage)
  select coalesce(jsonb_agg(_mini_profile(x.other) || jsonb_build_object('shared', x.n) order by x.n desc), '[]'::jsonb) into v_with from (
    select other, count(*) as n from (
      select l2.user_id as other, 'r' || l1.request_id as k from personal_prayer_logs l1 join personal_prayer_logs l2 on l2.request_id = l1.request_id and l2.user_id <> v_uid
        where l1.user_id = v_uid and l1.created_at > now() - interval '90 days' and l2.created_at > now() - interval '90 days'
      union
      select d2.user_id, 'c' || d1.chain_id || d1.day from prayer_chain_days d1 join prayer_chain_days d2 on d2.chain_id = d1.chain_id and d2.day = d1.day and d2.user_id <> v_uid
        where d1.user_id = v_uid and d1.day > v_today - 90
      union
      select m2.user_id, 'l' || m1.slot from live_prayer_messages m1 join live_prayer_messages m2 on m2.slot = m1.slot and m2.kind = 'amen' and m2.user_id <> v_uid
        where m1.user_id = v_uid and m1.kind = 'amen' and m1.created_at > now() - interval '90 days'
    ) s where not _blocked_between(v_uid, other) group by other order by n desc limit 14) x;

  with g as (select l.user_id, l.created_at from personal_prayer_logs l join personal_prayer_requests r on r.id = l.request_id
             where r.owner_id = v_uid and l.user_id <> v_uid and not _blocked_between(v_uid, l.user_id))
  select jsonb_build_object('total', (select count(*) from g), 'week', (select count(*) from g where created_at > now() - interval '7 days'),
    'people_count', (select count(distinct user_id) from g),
    'people', coalesce((select jsonb_agg(_mini_profile(y.user_id) order by y.last desc) from (select user_id, max(created_at) as last from g group by user_id order by 2 desc limit 6) y), '[]'::jsonb)) into v_me;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.streak desc, x.today desc, x.name), '[]'::jsonb) into v_com from (
    select c.id, c.name, c.avatar_url, _community_streak(c.id, v_today) as streak,
      (select count(distinct pd.user_id) from community_members m2 join prayer_days pd on pd.user_id = m2.user_id and pd.day = v_today and pd.prayers > 0 where m2.community_id = c.id) as today,
      (select count(*) from community_members m3 where m3.community_id = c.id) as members
    from community_members m join communities c on c.id = m.community_id
    where m.user_id = v_uid and c.region_key is null order by m.joined_at limit 20) x;

  select coalesce(jsonb_agg(x.j order by (x.j->>'mine_days')::int > 0 desc, x.at desc), '[]'::jsonb) into v_chains from (
    select _chain_json(c, v_uid) as j, c.created_at as at from prayer_chains c join community_members m on m.community_id = c.community_id and m.user_id = v_uid
    where c.ended_at is null and (c.completed_at is null or c.completed_at > now() - interval '3 days') and not _blocked_between(v_uid, c.created_by)
    order by c.created_at desc limit 6) x;

  select jsonb_build_object('prayers', coalesce(sum(d.prayers), 0), 'seconds', coalesce(sum(d.seconds), 0),
    'people', (select count(*) from (
      select r.owner_id from personal_prayer_logs l join personal_prayer_requests r on r.id = l.request_id where l.user_id = v_uid and r.owner_id <> v_uid and l.created_at >= v_at
      union select pr.person_id from prayer_logs l join prayer_requests pr on pr.id = l.prayer_request_id where l.user_id = v_uid and l.created_at >= v_at) q),
    'answered', (select count(*) from personal_prayer_requests r where r.owner_id = v_uid and r.is_answered and r.answered_at >= v_at)
              + (select count(*) from prayer_requests r where r.owner_id = v_uid and r.is_answered and r.answered_at >= v_at)) into v_month
  from prayer_days d where d.user_id = v_uid and d.day >= v_from;

  return jsonb_build_object('today', v_today, 'streak', _prayer_streak(v_uid, v_today), 'days', v_days, 'open', v_open, 'for_people', v_for, 'with_people', v_with,
    'prayed_for_me', v_me, 'communities', v_com, 'chains', v_chains, 'month', v_month,
    'live', (select count(*) from live_prayer_presence where last_seen > now() - interval '90 seconds'));
end $$;

-- Rückblick auf einen Monat (Zahlen nur über mich selbst)
create or replace function public.get_prayer_month_review(p_month date, p_tz text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_tz text; v_from date := date_trunc('month', p_month)::date; v_to date; v_a timestamptz; v_b timestamptz; v_run int; v_out jsonb;
begin
  if v_uid is null then return null; end if;
  v_tz := _save_prayer_tz(v_uid, p_tz);
  v_to := (v_from + interval '1 month')::date;
  v_a := v_from::timestamp at time zone v_tz; v_b := v_to::timestamp at time zone v_tz;

  select coalesce(max(n), 0) into v_run from (select count(*) as n from (
    select day - (row_number() over (order by day))::int as grp from prayer_days where user_id = v_uid and prayers > 0 and day >= v_from and day < v_to) z group by grp) y;

  select jsonb_build_object('month', v_from, 'days_in_month', v_to - v_from,
    'prayers', coalesce(sum(prayers), 0), 'seconds', coalesce(sum(seconds), 0), 'days', count(*) filter (where prayers > 0), 'longest', v_run,
    'daily', coalesce(jsonb_agg(jsonb_build_object('day', day, 'prayers', prayers) order by day) filter (where prayers > 0), '[]'::jsonb)) into v_out
  from prayer_days where user_id = v_uid and day >= v_from and day < v_to;

  v_out := v_out || jsonb_build_object(
    'people', (with q as (
        select 'u' || r.owner_id as k, max(coalesce(nullif(p.full_name, ''), p.username)) as name, max(p.avatar_url) as avatar_url, count(*) as times
        from personal_prayer_logs l join personal_prayer_requests r on r.id = l.request_id join profiles p on p.id = r.owner_id
        where l.user_id = v_uid and r.owner_id <> v_uid and l.created_at >= v_a and l.created_at < v_b and not _blocked_between(v_uid, r.owner_id) group by r.owner_id
        union all
        select 'o' || op.id, max(op.name), null, count(*) from prayer_logs l join prayer_requests pr on pr.id = l.prayer_request_id join oikos_people op on op.id = pr.person_id
        where l.user_id = v_uid and l.created_at >= v_a and l.created_at < v_b group by op.id)
      select jsonb_build_object('count', count(*), 'top', coalesce((select jsonb_agg(to_jsonb(t) - 'k' order by t.times desc) from (select * from q order by times desc limit 3) t), '[]'::jsonb)) from q),
    'answered', (with q as (
        select r.title, null::text as person_name, r.answered_at from personal_prayer_requests r where r.owner_id = v_uid and r.is_answered and r.answered_at >= v_a and r.answered_at < v_b
        union all
        select pr.title, op.name, pr.answered_at from prayer_requests pr join oikos_people op on op.id = pr.person_id where pr.owner_id = v_uid and pr.is_answered and pr.answered_at >= v_a and pr.answered_at < v_b)
      select jsonb_build_object('count', count(*), 'items', coalesce((select jsonb_agg(jsonb_build_object('title', t.title, 'person_name', t.person_name)) from (select * from q order by answered_at desc limit 4) t), '[]'::jsonb)) from q),
    'prayed_for_me', (select jsonb_build_object('count', count(*), 'people_count', count(distinct l.user_id)) from personal_prayer_logs l join personal_prayer_requests r on r.id = l.request_id
      where r.owner_id = v_uid and l.user_id <> v_uid and l.created_at >= v_a and l.created_at < v_b),
    'new_siblings', (with q as (select case when f.requester_id = v_uid then f.addressee_id else f.requester_id end as other, f.created_at from friendships f
        where f.status = 'accepted' and v_uid in (f.requester_id, f.addressee_id) and f.created_at >= v_a and f.created_at < v_b)
      select jsonb_build_object('count', count(*), 'people', coalesce((select jsonb_agg(_mini_profile(t.other)) from (select * from q where not _blocked_between(v_uid, other) order by created_at desc limit 5) t), '[]'::jsonb)) from q),
    'chain_days', (select count(*) from prayer_chain_days d where d.user_id = v_uid and d.day >= v_from and d.day < v_to),
    'live_amens', (select count(*) from live_prayer_messages m where m.user_id = v_uid and m.kind = 'amen' and m.created_at >= v_a and m.created_at < v_b));
  return v_out;
end $$;

-- Start in 3 Schritten
create or replace function public.get_start_steps()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'siblings', (select count(*) from friendships f where (f.status = 'accepted' and auth.uid() in (f.requester_id, f.addressee_id)) or (f.status = 'pending' and f.requester_id = auth.uid())),
    'communities', (select count(*) from community_members m join communities c on c.id = m.community_id where m.user_id = auth.uid() and c.region_key is null),
    'prayed', exists (select 1 from prayer_days d where d.user_id = auth.uid() and d.prayers > 0),
    'created_at', (select created_at from profiles where id = auth.uid()))
  where auth.uid() is not null;
$$;

-- „Neu dabei“: neue Geschwister, mit denen ich noch nichts zu tun hatte
create or replace function public.get_newcomers(p_limit integer default 8)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select coalesce(jsonb_agg(_mini_profile(x.id) || jsonb_build_object('created_at', x.created_at, 'city', x.city, 'can_message', not coalesce(x.dm_siblings_only, false)) order by x.created_at desc), '[]'::jsonb)
  from (
    select p.id, p.created_at, case when p.show_city is not false then p.city end as city, p.dm_siblings_only
    from profiles p
    where auth.uid() is not null and p.id <> auth.uid() and p.created_at > now() - interval '21 days' and nullif(btrim(p.full_name), '') is not null
      and not _blocked_between(auth.uid(), p.id) and not is_user_banned(p.id)
      and not exists (select 1 from friendships f where (f.requester_id = p.id and f.addressee_id = auth.uid()) or (f.addressee_id = p.id and f.requester_id = auth.uid()))
      and not exists (select 1 from conversation_members a join conversation_members b on b.conversation_id = a.conversation_id and b.user_id = p.id
                      join conversations c on c.id = a.conversation_id where a.user_id = auth.uid() and c.type = 'direct')
    order by (p.avatar_url is not null) desc, p.created_at desc limit least(greatest(p_limit, 1), 20)) x;
$$;

-- Event, bei dem ich war und das gerade vorbei ist („Teile ein Foto“)
create or replace function public.get_event_photo_prompt()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select to_jsonb(x) from (
    select 'activity' as kind, a.id, a.title, a.activity_emoji as emoji, coalesce(a.ends_at, a.starts_at + interval '2 hours') as ended_at from world_map_activities a
    where a.recurrence_freq is null and (a.author_id = auth.uid() or exists (select 1 from activity_participants p where p.activity_id = a.id and p.user_id = auth.uid()))
    union all
    select 'community', e.id, e.title, '📅', coalesce(e.ends_at, e.starts_at + interval '2 hours') from community_events e
    where e.recurrence_freq is null and e.moderation_deleted_at is null and exists (select 1 from event_participants p where p.event_id = e.id and p.user_id = auth.uid() and p.status = 'going')
  ) x where auth.uid() is not null and x.ended_at between now() - interval '40 hours' and now() order by x.ended_at desc limit 1;
$$;

-- Alles für die Startseite in einem Aufruf. SECURITY INVOKER, weil get_daily_question() auf die RLS von feed_posts baut.
create or replace function public.get_home_engagement(p_tz text default null)
returns jsonb language plpgsql set search_path to 'public' as $$
declare v_streak jsonb := get_my_streak(p_tz); v_today date; v_prev date; v_prayers int;
begin
  if v_streak is null then return null; end if;
  v_today := (v_streak->>'today')::date;
  if extract(day from v_today) <= 7 then
    v_prev := (date_trunc('month', v_today) - interval '1 month')::date;
    select sum(prayers) into v_prayers from prayer_days where user_id = auth.uid() and day >= v_prev and day < date_trunc('month', v_today)::date;
  end if;
  return jsonb_build_object('streak', v_streak, 'live', get_live_prayer_status(), 'question', get_daily_question(), 'start', get_start_steps(),
    'newcomers', get_newcomers(8), 'event', get_event_photo_prompt(),
    'review', case when coalesce(v_prayers, 0) > 0 then jsonb_build_object('month', v_prev, 'prayers', v_prayers) end);
end $$;

-- Feed-Seite: Sprachnachrichten/Videos, mehrere Bibelstellen und Frage des Tages fehlten
create or replace function public.get_feed_page(p_category text default null, p_offset integer default 0, p_limit integer default 20)
returns jsonb language sql stable set search_path to 'public' as $$
  WITH page AS (
    SELECT fp.*
    FROM feed_posts fp
    WHERE (p_category IS NULL OR fp.category = p_category)
      AND fp.moderation_deleted_at IS NULL
      AND (fp.moderation_hidden_at IS NULL OR fp.author_id = (SELECT auth.uid()) OR public.is_app_admin())
    ORDER BY fp.created_at DESC
    LIMIT least(greatest(p_limit, 1), 50) OFFSET greatest(p_offset, 0)
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', p.id, 'author_id', p.author_id, 'type', p.type, 'category', p.category,
      'title', p.title, 'body', p.body, 'photo_url', p.photo_url,
      'media_url', p.media_url, 'media_type', p.media_type, 'media_duration', p.media_duration,
      'bible_reference', p.bible_reference, 'bible_verse', p.bible_verse, 'bible_verses', p.bible_verses,
      'bible_id', p.bible_id, 'bible_book', p.bible_book, 'bible_chapter', p.bible_chapter,
      'bible_verse_start', p.bible_verse_start, 'bible_verse_end', p.bible_verse_end,
      'is_public', p.is_public, 'visibility_mode', p.visibility_mode,
      'visibility_user_ids', p.visibility_user_ids, 'excluded_user_ids', p.excluded_user_ids,
      'view_count', p.view_count, 'bookmark_count', p.bookmark_count,
      'created_at', p.created_at, 'updated_at', p.updated_at,
      'moderation_hidden_at', p.moderation_hidden_at,
      'question_id', p.question_id, 'question_day', p.question_day,
      'question', (SELECT jsonb_build_object('id', q.id, 'emoji', q.emoji, 'de', q.de, 'en', q.en) FROM daily_questions q WHERE q.id = p.question_id),
      'profiles', (SELECT jsonb_build_object('id', pr.id, 'full_name', pr.full_name, 'username', pr.username,
                                             'avatar_url', pr.avatar_url, 'is_christian', pr.is_christian)
                   FROM profiles pr WHERE pr.id = p.author_id),
      'reactions', COALESCE((SELECT jsonb_agg(jsonb_build_object('post_id', r.post_id, 'user_id', r.user_id, 'type', r.type))
                             FROM feed_reactions r WHERE r.post_id = p.id), '[]'::jsonb),
      'commentCount', (SELECT count(*) FROM feed_comments c WHERE c.post_id = p.id
                        AND c.moderation_deleted_at IS NULL
                        AND (c.moderation_hidden_at IS NULL OR c.author_id = (SELECT auth.uid()) OR public.is_app_admin())),
      'reposts', COALESCE((SELECT jsonb_agg(jsonb_build_object('post_id', rp.post_id, 'user_id', rp.user_id))
                           FROM feed_reposts rp WHERE rp.post_id = p.id), '[]'::jsonb),
      'bookmarked', EXISTS (SELECT 1 FROM feed_bookmarks b WHERE b.post_id = p.id AND b.user_id = (SELECT auth.uid()))
    ) ORDER BY p.created_at DESC
  ), '[]'::jsonb)
  FROM page p;
$$;

revoke execute on function public._mini_profile(uuid) from public, anon, authenticated;
revoke execute on function public.get_my_prayer_overview(text), public.get_prayer_month_review(date, text), public.get_start_steps(), public.get_newcomers(integer),
  public.get_event_photo_prompt(), public.get_home_engagement(text) from public, anon;
grant execute on function public.get_my_prayer_overview(text), public.get_prayer_month_review(date, text), public.get_start_steps(), public.get_newcomers(integer),
  public.get_event_photo_prompt(), public.get_home_engagement(text) to authenticated;
