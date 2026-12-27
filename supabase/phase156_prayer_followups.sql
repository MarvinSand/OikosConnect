-- Phase 156: Nacharbeiten zu phase150–155 (idempotent)
--  1. answered_at wird beim Abhaken von selbst gesetzt (Monatsrückblick, Übersicht, Statistik)
--  2. Gemeldete Live-Gebet-Nachrichten: Verfasser, Text und Entfernen für die Moderation
--  3. Beiträge auf Profilen: Medien, mehrere Bibelstellen und Frage des Tages mitliefern

-- 1. ─────────────────────────────────────────────────────────
create or replace function public.stamp_prayer_answered()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if new.is_answered and not coalesce(old.is_answered, false) then
    new.answered_at := now();
  elsif not coalesce(new.is_answered, false) then
    new.answered_at := null;
  end if;
  return new;
end $$;
revoke execute on function public.stamp_prayer_answered() from public, anon, authenticated;

create or replace trigger trg_stamp_prayer_answered before update of is_answered on public.personal_prayer_requests
  for each row execute function public.stamp_prayer_answered();
create or replace trigger trg_stamp_prayer_answered before update of is_answered on public.prayer_requests
  for each row execute function public.stamp_prayer_answered();

-- 2. + 3. Basis ist jeweils die live geltende Fassung (zuletzt phase147): nur ergänzen, nichts ersetzen
do $$
declare
  f regprocedure; src text; neu text;
  extra constant text := '''photo_url'', fp.photo_url, ''media_url'', fp.media_url, ''media_type'', fp.media_type, ''media_duration'', fp.media_duration, ''bible_verses'', fp.bible_verses, '
    || '''question_id'', fp.question_id, ''question_day'', fp.question_day, '
    || '''question'', (select jsonb_build_object(''id'', dq.id, ''emoji'', dq.emoji, ''de'', dq.de, ''en'', dq.en) from public.daily_questions dq where dq.id = fp.question_id),';
begin
  foreach f in array array['public.get_my_profile_bootstrap(boolean)'::regprocedure, 'public.get_other_user_profile_bootstrap(uuid)'::regprocedure] loop
    src := pg_get_functiondef(f);
    if src like '%fp.question_day%' then continue; end if;
    neu := replace(src, '''photo_url'', fp.photo_url,', extra);
    if neu = src then raise exception 'photo_url nicht gefunden in %', f; end if;
    execute neu;
  end loop;

  src := pg_get_functiondef('public.trg_fill_content_report_meta()'::regprocedure);
  if src not like '%live_prayer_message%' then
    neu := replace(src, 'when ''user'' then new.target_author_id := new.content_id;',
      'when ''live_prayer_message'' then select user_id into new.target_author_id from live_prayer_messages where id = new.content_id;' || chr(10) || '    when ''user'' then new.target_author_id := new.content_id;');
    if neu = src then raise exception 'Zweig user nicht gefunden'; end if;
    execute neu;
  end if;

  -- „Ausblenden“ und „Löschen“ in der Moderation nehmen eine Live-Nachricht zurück
  foreach f in array array['public.moderation_hide_content(text,uuid,text)'::regprocedure, 'public.moderation_soft_delete_content(text,uuid,text)'::regprocedure] loop
    src := pg_get_functiondef(f);
    if src like '%live_prayer_message%' then continue; end if;
    neu := regexp_replace(src, '\n  ELSE\s+RAISE EXCEPTION ''unsupported content type''', '
  ELSIF p_content_type = ''live_prayer_message'' THEN
    IF NOT public.is_app_admin() THEN RAISE EXCEPTION ''forbidden'' USING ERRCODE = ''42501''; END IF;
    UPDATE public.live_prayer_messages SET removed_at = now(), body = '''' WHERE id = p_content_id RETURNING user_id INTO v_author;
  ELSE
    RAISE EXCEPTION ''unsupported content type''');
    if neu = src then raise exception 'ELSE-Zweig nicht gefunden in %', f; end if;
    execute neu;
  end loop;
end $$;

-- Text einer gemeldeten Live-Nachricht (sonst nur lesbar, solange man im Raum ist)
create or replace function public.get_reported_live_message(p_id uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object('id', m.id, 'body', m.body, 'author_id', m.user_id, 'created_at', m.created_at, 'moderation_deleted_at', m.removed_at)
  from live_prayer_messages m
  where m.id = p_id and is_app_admin() and exists (select 1 from content_reports r where r.content_type = 'live_prayer_message' and r.content_id = m.id);
$$;
revoke execute on function public.get_reported_live_message(uuid) from public, anon;
grant execute on function public.get_reported_live_message(uuid) to authenticated;

-- Aufräumen nach 7 Tagen: offene Meldungen erst, wenn sie bearbeitet sind
create or replace function public.clear_old_live_messages()
returns void language sql security definer set search_path to 'public' as $$
  update live_prayer_messages m set body = '', removed_at = coalesce(removed_at, now())
  where kind = 'text' and body <> '' and created_at < now() - interval '7 days'
    and not exists (select 1 from content_reports r where r.content_type = 'live_prayer_message' and r.content_id = m.id and r.status = 'open');
$$;
revoke execute on function public.clear_old_live_messages() from public, anon, authenticated;
