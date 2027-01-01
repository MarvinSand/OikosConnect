-- Phase 149: Dateien ohne Verwendung täglich löschen
--
-- Live eingespielt am 27.12.2026, zusammen mit der Edge Function `storage-cleanup`.
--
-- Nachrichten, Events oder Konten zu löschen entfernte nur die Zeile in der Datenbank, die Datei blieb oft im Speicher.
-- Ein täglicher Job sucht Dateien, die in keiner Tabelle mehr vorkommen und älter als 7 Tage sind. Die Edge Function
-- `storage-cleanup` löscht sie endgültig (per SQL verschwände nur der Eintrag, nicht die Datei).
--
-- Neue Tabellen und Spalten mit Datei-Adressen brauchen hier nichts, gesucht wird in allen Tabellen von `public`.
-- Ein neuer Bucket für Nutzer-Dateien gehört in die Liste in unused_storage_files().
-- Probelauf ohne Löschen:  select * from public.unused_storage_files();

-- Auftragsliste und Protokoll in einem: offene Zeilen löscht die Edge Function, danach steht deleted_at
create table if not exists public.storage_cleanup (
  id bigint generated always as identity primary key,
  bucket_id text not null,
  name text not null,
  size bigint,
  uploaded_at timestamptz,
  found_at timestamptz not null default now(),
  deleted_at timestamptz,
  error text
);
create unique index if not exists storage_cleanup_open on public.storage_cleanup (bucket_id, name) where deleted_at is null;
alter table public.storage_cleanup enable row level security;
revoke all on public.storage_cleanup from public, anon, authenticated;
comment on table public.storage_cleanup is 'Täglich gelöschte Dateien ohne Verwendung (phase149). Kein Client-Zugriff.';

create or replace function public.unused_storage_files(p_min_age interval default '7 days')
returns table (bucket_id text, name text, size bigint, uploaded_at timestamptz)
language plpgsql stable security definer set search_path to 'public' as $function$
declare
  dateien uuid[];
  gesamt int;
  suche text;
  tabelle regclass;
begin
  select coalesce(array_agg(o.id), '{}') into dateien from storage.objects o
    where o.bucket_id in ('avatars', 'chat-files', 'chat-photos', 'community-avatars', 'community-banners', 'creed-voices', 'feed-photos', 'media', 'oikos-map-backgrounds')
      and greatest(o.created_at, o.updated_at) < now() - p_min_age
      and o.owner_id is not null                                -- im Dashboard hochgeladen = kein Besitzer, bleibt immer
      and o.name ~ '^[0-9a-f-]{36}/[A-Za-z0-9._/-]+$';          -- so benennt die App jede Datei
  gesamt := cardinality(dateien);

  -- Erst schnell alle Pfade einer Tabelle auf einmal vergleichen, dann die wenigen übrigen gründlich als Textsuche
  foreach suche in array array[
    $q$ with pfade as materialized (select m[1] as pfad from %s z, regexp_matches((z.*)::text, '[0-9a-f-]{36}/[A-Za-z0-9._/-]+', 'g') m)
        select coalesce(array_agg(o.id), '{}') from storage.objects o where o.id = any($1) and not exists (select 1 from pfade where pfad = o.name) $q$,
    $q$ select coalesce(array_agg(o.id), '{}') from storage.objects o where o.id = any($1) and not exists (select 1 from %s z where position(o.name in (z.*)::text) > 0) $q$
  ] loop
    for tabelle in select c.oid from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname <> 'storage_cleanup' loop
      exit when cardinality(dateien) = 0;
      execute format(suche, tabelle) into dateien using dateien;
    end loop;
  end loop;

  -- Sicherung: Auffällig viele auf einmal heißt eher Fehler als Aufräumen, dann lieber nichts löschen
  if cardinality(dateien) > 50 and cardinality(dateien) > gesamt / 4 then
    raise exception 'storage_cleanup: % von % Dateien ohne Verwendung, bitte prüfen', cardinality(dateien), gesamt;
  end if;

  return query select o.bucket_id, o.name, (o.metadata ->> 'size')::bigint, o.created_at
    from storage.objects o where o.id = any(dateien) order by o.created_at limit 200;
end;
$function$;

create or replace function public.queue_storage_cleanup() returns int
language plpgsql security definer set search_path to 'public' as $function$
declare
  v_secret text;
  n int;
begin
  insert into storage_cleanup (bucket_id, name, size, uploaded_at)
    select f.bucket_id, f.name, f.size, f.uploaded_at from unused_storage_files() f
    on conflict (bucket_id, name) where deleted_at is null do update set found_at = now(), error = null;
  get diagnostics n = row_count;
  if n = 0 then return 0; end if;

  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
  if v_secret is null then raise exception 'storage_cleanup: push_webhook_secret fehlt im Vault'; end if;
  perform net.http_post(
    url := 'https://mnmjkmfdggscwfpoygwb.supabase.co/functions/v1/storage-cleanup',
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Webhook-Secret', v_secret),
    timeout_milliseconds := 60000
  );
  return n;
end;
$function$;
revoke execute on function public.unused_storage_files(interval), public.queue_storage_cleanup() from public, anon, authenticated;

-- Täglich 03:40 UTC
select cron.schedule('oikos-storage-cleanup', '40 3 * * *', 'select public.queue_storage_cleanup()');
