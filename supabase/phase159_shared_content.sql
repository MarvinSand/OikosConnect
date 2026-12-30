-- phase159: Geteilte Inhalte im Feed (Dez. 2026)
-- Ein Beitrag kann auf ein Gebetsanliegen oder einen anderen Beitrag verweisen. Gespeichert wird nur
-- der Verweis, nie der Text: Ob jemand das Original sieht, entscheidet weiter allein dessen RLS.
-- Ist das Original gelöscht oder nicht (mehr) sichtbar, bleibt shared_kind stehen und die App zeigt
-- „nicht mehr verfügbar“.

alter table public.feed_posts
  add column if not exists shared_kind text,
  add column if not exists shared_prayer_id uuid references public.personal_prayer_requests(id) on delete set null,
  add column if not exists shared_oikos_prayer_id uuid references public.prayer_requests(id) on delete set null,
  add column if not exists shared_post_id uuid references public.feed_posts(id) on delete set null;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'feed_posts_shared_check') then
    alter table public.feed_posts add constraint feed_posts_shared_check check (
      (shared_kind is null and num_nonnulls(shared_prayer_id, shared_oikos_prayer_id, shared_post_id) = 0)
      or (shared_kind = 'prayer' and num_nonnulls(shared_oikos_prayer_id, shared_post_id) = 0)
      or (shared_kind = 'oikos_prayer' and num_nonnulls(shared_prayer_id, shared_post_id) = 0)
      or (shared_kind = 'post' and num_nonnulls(shared_prayer_id, shared_oikos_prayer_id) = 0));
  end if;
end $$;

create index if not exists feed_posts_shared_prayer_idx on public.feed_posts (shared_prayer_id) where shared_prayer_id is not null;
create index if not exists feed_posts_shared_oikos_prayer_idx on public.feed_posts (shared_oikos_prayer_id) where shared_oikos_prayer_id is not null;
create index if not exists feed_posts_shared_post_idx on public.feed_posts (shared_post_id) where shared_post_id is not null;

-- Original für die eingebettete Karte. SECURITY INVOKER: die RLS der Tabellen entscheidet, sonst null.
create or replace function public._shared_content(p_kind text, p_id uuid)
returns jsonb language sql stable set search_path to 'public' as $$
  select case p_kind
    when 'prayer' then (
      select jsonb_build_object('kind', 'prayer', 'id', r.id, 'title', r.title, 'description', left(r.description, 600), 'category', r.category,
        'visibility', r.visibility, 'is_answered', r.is_answered, 'created_at', r.created_at,
        'prayer_count', (select count(*) from personal_prayer_logs l where l.request_id = r.id),
        'author', (select jsonb_build_object('id', p.id, 'full_name', p.full_name, 'username', p.username, 'avatar_url', p.avatar_url) from profiles p where p.id = r.owner_id))
      from personal_prayer_requests r where r.id = p_id)
    when 'oikos_prayer' then (
      select jsonb_build_object('kind', 'oikos_prayer', 'id', r.id, 'title', r.title, 'description', left(r.description, 600),
        'visibility', case when r.is_public then 'public' else r.visibility end, 'is_answered', r.is_answered, 'created_at', r.created_at,
        'prayer_count', (select count(*) from prayer_logs l where l.prayer_request_id = r.id),
        'author', (select jsonb_build_object('id', p.id, 'full_name', p.full_name, 'username', p.username, 'avatar_url', p.avatar_url) from profiles p where p.id = r.owner_id))
      from prayer_requests r where r.id = p_id)
    when 'post' then (
      select jsonb_build_object('kind', 'post', 'id', f.id, 'title', f.title, 'body', left(f.body, 600), 'category', f.category, 'photo_url', f.photo_url,
        'media_type', f.media_type, 'bible_reference', f.bible_reference, 'created_at', f.created_at,
        'author', (select jsonb_build_object('id', p.id, 'full_name', p.full_name, 'username', p.username, 'avatar_url', p.avatar_url) from profiles p where p.id = f.author_id))
      from feed_posts f where f.id = p_id)
  end;
$$;

-- Nachladen für Listen, die den geteilten Inhalt nicht mitbringen (Profil, Gemerkt, Beitragsseite).
-- Liefert nur Beiträge, die etwas teilen: { "<post-id>": { "kind": …, "shared": …|null } }
create or replace function public.get_shared_content(p_posts uuid[])
returns jsonb language sql stable set search_path to 'public' as $$
  select coalesce(jsonb_object_agg(f.id, jsonb_build_object('kind', f.shared_kind,
           'shared', public._shared_content(f.shared_kind, coalesce(f.shared_prayer_id, f.shared_oikos_prayer_id, f.shared_post_id)))), '{}'::jsonb)
  from feed_posts f where f.id = any (p_posts[1:100]) and f.shared_kind is not null;
$$;

revoke execute on function public._shared_content(text, uuid), public.get_shared_content(uuid[]) from public, anon;
grant execute on function public._shared_content(text, uuid), public.get_shared_content(uuid[]) to authenticated;

-- Feed-Seite: geteilten Inhalt gleich mitliefern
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
      'shared_kind', p.shared_kind,
      'shared', CASE WHEN p.shared_kind IS NOT NULL THEN public._shared_content(p.shared_kind, coalesce(p.shared_prayer_id, p.shared_oikos_prayer_id, p.shared_post_id)) END,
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
