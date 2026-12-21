-- ============================================================
-- Phase 143: Push-Rundruf durch Moderatoren (App-Admins)
-- ============================================================
-- Moderatoren senden eine Nachricht als Push an alle Geräte (iOS/Android).
-- Verlauf in push_broadcasts. Der Versand läuft über die Edge Function
-- `send-push` (Body { broadcast_id }). Nutzer können die Art „announcement“
-- in den Push-Einstellungen abschalten (profiles.push_disabled_types).
-- Idempotent.

create table if not exists public.push_broadcasts (
  id         uuid primary key default gen_random_uuid(),
  created_by uuid references public.profiles(id) on delete set null,
  title      text not null check (char_length(title) between 1 and 80),
  body       text check (char_length(body) <= 300),
  url        text,
  recipients int,
  sent       int,
  created_at timestamptz not null default now()
);

alter table public.push_broadcasts enable row level security;

drop policy if exists "App admins read push broadcasts" on public.push_broadcasts;
create policy "App admins read push broadcasts" on public.push_broadcasts
  for select using (public.is_app_admin());

create or replace function public.admin_send_push(p_title text, p_body text default null, p_url text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_secret text;
begin
  if not public.is_app_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if coalesce(btrim(p_title), '') = '' then
    raise exception 'title_required';
  end if;
  -- Nur app-interne Pfade als Ziel (kein fremder Link per Push)
  if p_url is not null and p_url !~ '^/' then
    p_url := null;
  end if;

  insert into public.push_broadcasts (created_by, title, body, url)
  values ((select auth.uid()), left(btrim(p_title), 80), nullif(left(btrim(coalesce(p_body, '')), 300), ''), p_url)
  returning id into v_id;

  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
  if v_secret is null then
    raise exception 'push_not_configured';
  end if;

  perform net.http_post(
    url := 'https://mnmjkmfdggscwfpoygwb.supabase.co/functions/v1/send-push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Webhook-Secret', v_secret),
    body := jsonb_build_object('broadcast_id', v_id),
    timeout_milliseconds := 20000
  );
  return v_id;
end;
$$;

revoke all on function public.admin_send_push(text, text, text) from public, anon;
grant execute on function public.admin_send_push(text, text, text) to authenticated;
