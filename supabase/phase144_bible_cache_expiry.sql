-- Passagen-Cache richtet sich nach dem Cache-Control-Header von YouVersion (max-age)
alter table public.bible_passage_cache add column if not exists expires_at timestamptz;
-- Bestehende Einträge (pauschal 7 Tage gespeichert) gelten nicht mehr als frisch
update public.bible_passage_cache set expires_at = null where cache_key not like '\_\_%' and cache_key not like 'hl:%';
