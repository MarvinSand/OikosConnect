-- Kontaktformular in der App (Einstellungen → Kontakt & Hilfe): landet wie Feedback in
-- app_feedback (Kategorie 'contact'), optional mit Betreff und Antwort-E-Mail. Idempotent.
alter table public.app_feedback add column if not exists subject text check (subject is null or char_length(subject) <= 120);
alter table public.app_feedback add column if not exists contact_email text check (contact_email is null or char_length(contact_email) <= 200);

alter table public.app_feedback drop constraint if exists app_feedback_category_check;
alter table public.app_feedback add constraint app_feedback_category_check
  check (category in ('feedback','idea','improvement','bug','contact'));
