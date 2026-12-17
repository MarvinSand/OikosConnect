-- Phase 140: Gebets-Kommentare mit Bearbeiten, Bildern, Audio/Video, Bibelstellen, Gebets-Verweis
alter table public.prayer_notes
  add column if not exists edited_at timestamptz,
  add column if not exists bible_verses jsonb,
  add column if not exists photo_url text,
  add column if not exists media_url text,
  add column if not exists media_type text,
  add column if not exists media_duration int,
  add column if not exists prayer_ref jsonb;

create policy "Update own prayer_notes" on public.prayer_notes for update
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));

create or replace function public.get_prayer_engagement(p_oikos_ids uuid[], p_personal_ids uuid[])
 returns jsonb language sql stable set search_path to 'public' as $function$
  select jsonb_build_object(
    'oikosLogs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'prayer_request_id', l.prayer_request_id, 'user_id', l.user_id, 'created_at', l.created_at,
        'profiles', case when p.id is null then null else jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name, 'is_christian', p.is_christian, 'avatar_url', p.avatar_url) end
      ) order by l.created_at desc)
      from public.prayer_logs l left join public.profiles p on p.id = l.user_id
      where l.prayer_request_id = any(coalesce(p_oikos_ids, '{}'::uuid[]))
    ), '[]'::jsonb),
    'personalLogs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id, 'request_id', l.request_id, 'user_id', l.user_id, 'created_at', l.created_at,
        'profiles', case when p.id is null then null else jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name, 'is_christian', p.is_christian, 'avatar_url', p.avatar_url) end
      ) order by l.created_at desc)
      from public.personal_prayer_logs l left join public.profiles p on p.id = l.user_id
      where l.request_id = any(coalesce(p_personal_ids, '{}'::uuid[]))
    ), '[]'::jsonb),
    'oikosNotes', coalesce((
      select jsonb_agg(to_jsonb(n) || jsonb_build_object(
        'profiles', case when p.id is null then null else jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name, 'is_christian', p.is_christian, 'avatar_url', p.avatar_url) end
      ) order by n.created_at desc)
      from public.prayer_notes n left join public.profiles p on p.id = n.author_id
      where n.prayer_request_id = any(coalesce(p_oikos_ids, '{}'::uuid[]))
    ), '[]'::jsonb),
    'personalNotes', coalesce((
      select jsonb_agg(to_jsonb(n) || jsonb_build_object(
        'profiles', case when p.id is null then null else jsonb_build_object('id', p.id, 'username', p.username, 'full_name', p.full_name, 'is_christian', p.is_christian, 'avatar_url', p.avatar_url) end
      ) order by n.created_at desc)
      from public.prayer_notes n left join public.profiles p on p.id = n.author_id
      where n.request_id = any(coalesce(p_personal_ids, '{}'::uuid[]))
    ), '[]'::jsonb)
  )
$function$;
