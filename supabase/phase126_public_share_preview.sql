-- Phase 126: Öffentliche Vorschau für geteilte Events und Gemeinden (auch ohne Login).
-- Nur Felder, die ohnehin auf der Weltkarte öffentlich sind. Keine Teilnehmer-/Mitgliedernamen,
-- kein Autor. Events nur bei Sichtbarkeit „öffentlich“ und nicht abgelaufen; Gemeinden nur öffentliche.
create or replace function public.get_public_event_preview(p_id uuid)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', a.id, 'title', a.title, 'description', a.description,
    'emoji', a.activity_emoji, 'avatar_url', a.avatar_url,
    'image_urls', coalesce(to_jsonb(a.image_urls), '[]'::jsonb),
    'location_name', a.location_name,
    'starts_at', a.starts_at, 'ends_at', a.ends_at,
    'recurrence_freq', a.recurrence_freq, 'recurrence_interval', a.recurrence_interval,
    'recurrence_weekdays', a.recurrence_weekdays, 'recurrence_end_date', a.recurrence_end_date,
    'recurrence_dates', a.recurrence_dates,
    'participant_count', (select count(*) from public.activity_participants p where p.activity_id = a.id))
  from public.world_map_activities a
  where a.id = p_id
    and a.is_public is not false
    and coalesce(a.visibility_mode, 'public') = 'public'
    and (a.expires_at is null or a.expires_at > now());
$$;

create or replace function public.get_public_gemeinde_preview(p_id uuid)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', c.id, 'name', c.name, 'description', c.description, 'avatar_url', c.avatar_url,
    'address', c.address, 'meeting_info', c.meeting_info,
    'member_count', (select count(*) from public.community_members m where m.community_id = c.id))
  from public.communities c
  where c.id = p_id and c.community_type = 'gemeinde' and c.is_public = true;
$$;

revoke all on function public.get_public_event_preview(uuid) from public;
revoke all on function public.get_public_gemeinde_preview(uuid) from public;
grant execute on function public.get_public_event_preview(uuid) to anon, authenticated;
grant execute on function public.get_public_gemeinde_preview(uuid) to anon, authenticated;
