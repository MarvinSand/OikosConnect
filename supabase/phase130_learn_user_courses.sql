-- phase130: Eigene Bibelstudien im Lernbereich (Baukasten), Sichtbarkeit wie bei Gebeten,
-- Teilen per Link (/lernen/<id>) inkl. öffentlicher Vorschau.

create table if not exists public.learn_courses (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  emoji text not null default '📘' check (char_length(emoji) <= 16),
  subtitle text check (subtitle is null or char_length(subtitle) <= 400),
  audience text check (audience is null or char_length(audience) <= 80),
  lessons jsonb not null default '[]'::jsonb
    check (jsonb_typeof(lessons) = 'array' and pg_column_size(lessons) <= 400000),
  visibility text not null default 'private'
    check (visibility in ('private', 'public', 'siblings', 'specific', 'community')),
  community_id uuid references public.communities(id) on delete set null,
  shared_user_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists learn_courses_author_idx on public.learn_courses (author_id);
create index if not exists learn_courses_community_idx on public.learn_courses (community_id);
create index if not exists learn_courses_visibility_idx on public.learn_courses (visibility, updated_at desc);

alter table public.learn_courses enable row level security;

create or replace function public.can_view_learn_course(p_author uuid, p_visibility text, p_community uuid, p_shared uuid[])
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when (select auth.uid()) is null then p_visibility = 'public'
    when p_author = (select auth.uid()) then true
    when public.is_blocked_pair(p_author) then false
    when p_visibility = 'public' then true
    when p_visibility = 'siblings' then p_author in (select public._friend_ids((select auth.uid())))
    when p_visibility = 'specific' then (select auth.uid()) = any(p_shared)
    when p_visibility = 'community' then p_community is not null and exists (
      select 1 from public.community_members m where m.community_id = p_community and m.user_id = (select auth.uid()))
    else false end;
$$;
revoke all on function public.can_view_learn_course(uuid, text, uuid, uuid[]) from public, anon;
grant execute on function public.can_view_learn_course(uuid, text, uuid, uuid[]) to authenticated;

drop policy if exists "Read learn courses" on public.learn_courses;
create policy "Read learn courses" on public.learn_courses for select to authenticated
  using (public.can_view_learn_course(author_id, visibility, community_id, shared_user_ids));
drop policy if exists "Insert own learn courses" on public.learn_courses;
create policy "Insert own learn courses" on public.learn_courses for insert to authenticated
  with check (author_id = (select auth.uid())
    and (visibility <> 'community' or (community_id is not null and public.is_community_member(community_id))));
drop policy if exists "Update own learn courses" on public.learn_courses;
create policy "Update own learn courses" on public.learn_courses for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid())
    and (visibility <> 'community' or (community_id is not null and public.is_community_member(community_id))));
drop policy if exists "Delete own learn courses" on public.learn_courses;
create policy "Delete own learn courses" on public.learn_courses for delete to authenticated
  using (author_id = (select auth.uid()));

-- Fortschritt eigener Kurse: path = 'u-<uuid>'
alter table public.discover_progress drop constraint if exists discover_progress_path_check;
alter table public.discover_progress add constraint discover_progress_path_check check (path ~ '^[a-z0-9_-]{1,40}$');

-- Listen (RLS greift, SECURITY INVOKER): scope 'mine' | 'discover' | 'community' | 'shared'
create or replace function public.list_learn_courses(p_scope text, p_query text default null, p_limit int default 30, p_offset int default 0, p_ids uuid[] default null)
returns table (id uuid, author_id uuid, author_name text, author_avatar text, title text, emoji text, subtitle text, audience text,
               visibility text, community_id uuid, community_name text, lesson_count int, updated_at timestamptz)
language sql stable security invoker set search_path = public as $$
  select c.id, c.author_id, coalesce(nullif(p.full_name, ''), p.username), p.avatar_url, c.title, c.emoji, c.subtitle, c.audience,
         c.visibility, c.community_id, cm.name, jsonb_array_length(c.lessons), c.updated_at
  from public.learn_courses c
  left join public.profiles p on p.id = c.author_id
  left join public.communities cm on cm.id = c.community_id
  where (p_ids is null or c.id = any(p_ids))
    and case coalesce(p_scope, 'discover')
      when 'mine' then c.author_id = (select auth.uid())
      when 'ids' then true
      when 'community' then c.author_id <> (select auth.uid()) and c.visibility = 'community'
      when 'shared' then c.author_id <> (select auth.uid()) and c.visibility in ('siblings', 'specific')
      else c.author_id <> (select auth.uid()) and c.visibility <> 'private' end
    and (p_query is null or p_query = '' or c.title ilike '%' || p_query || '%' or c.subtitle ilike '%' || p_query || '%')
  order by c.updated_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
$$;
revoke all on function public.list_learn_courses(text, text, int, int, uuid[]) from public, anon;
grant execute on function public.list_learn_courses(text, text, int, int, uuid[]) to authenticated;

-- Öffentliche Vorschau für geteilte Links (auch ohne Login): nur öffentliche Kurse, nur Überblick
create or replace function public.get_public_learn_preview(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'emoji', c.emoji, 'subtitle', c.subtitle, 'audience', c.audience,
    'author_name', coalesce(nullif(p.full_name, ''), p.username), 'author_avatar', p.avatar_url,
    'lessons', coalesce((select jsonb_agg(jsonb_build_object('title', l->>'title', 'teaser', l->>'teaser')) from jsonb_array_elements(c.lessons) l), '[]'::jsonb))
  from public.learn_courses c left join public.profiles p on p.id = c.author_id
  where c.id = p_id and c.visibility = 'public';
$$;
grant execute on function public.get_public_learn_preview(uuid) to anon, authenticated;
