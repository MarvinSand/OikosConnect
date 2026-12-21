-- Lernbereich (ehemals „Entdecke Jesus“): beliebige Kurs-IDs statt fester Wege,
-- Antworten je Frage (Kopf/Herz), gewählter Wochenschritt (Hand) und dessen Erledigung.
alter table public.discover_progress drop constraint if exists discover_progress_path_check;
alter table public.discover_progress
  add constraint discover_progress_path_check check (path ~ '^[a-z_]{1,40}$');

alter table public.discover_progress add column if not exists answers jsonb;
alter table public.discover_progress add column if not exists action text;
alter table public.discover_progress add column if not exists action_done_at timestamptz;

alter table public.discover_progress drop constraint if exists discover_progress_answers_check;
alter table public.discover_progress
  add constraint discover_progress_answers_check
  check (answers is null or (jsonb_typeof(answers) = 'object' and octet_length(answers::text) <= 20000));

alter table public.discover_progress drop constraint if exists discover_progress_action_check;
alter table public.discover_progress
  add constraint discover_progress_action_check check (action is null or char_length(action) <= 500);
