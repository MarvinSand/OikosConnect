-- Feedback an die Entwickler (Aktuelles-Tab → „Feedback“): Ideen, Verbesserungen,
-- Fehlermeldungen, optional mit Bildern. Lesen/Bearbeiten nur App-Admins (Moderatoren),
-- Nutzer legen eigenes Feedback an und sehen ihr eigenes. Idempotent.
create table if not exists public.app_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null default 'feedback' check (category in ('feedback','idea','improvement','bug')),
  message text not null check (char_length(btrim(message)) between 1 and 4000),
  image_paths text[] not null default '{}' check (cardinality(image_paths) <= 4),
  app_info text,
  status text not null default 'open' check (status in ('open','done')),
  handled_by uuid references auth.users(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists app_feedback_user_idx on public.app_feedback (user_id);
create index if not exists app_feedback_created_idx on public.app_feedback (created_at desc);
create index if not exists app_feedback_handled_by_idx on public.app_feedback (handled_by);

alter table public.app_feedback enable row level security;

drop policy if exists "Feedback insert own" on public.app_feedback;
create policy "Feedback insert own" on public.app_feedback for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'open' and handled_by is null);

drop policy if exists "Feedback read own or admin" on public.app_feedback;
create policy "Feedback read own or admin" on public.app_feedback for select to authenticated
  using (user_id = (select auth.uid()) or public.is_app_admin());

drop policy if exists "Feedback admin update" on public.app_feedback;
create policy "Feedback admin update" on public.app_feedback for update to authenticated
  using (public.is_app_admin()) with check (public.is_app_admin());

drop policy if exists "Feedback admin delete" on public.app_feedback;
create policy "Feedback admin delete" on public.app_feedback for delete to authenticated
  using (public.is_app_admin());

-- Privater Bucket: Bilder nur für Besitzer und App-Admins (Anzeige per Signed URL).
insert into storage.buckets (id, name, public) values ('feedback-images', 'feedback-images', false)
on conflict (id) do update set public = false;

drop policy if exists "feedback-images insert own" on storage.objects;
create policy "feedback-images insert own" on storage.objects for insert to authenticated
  with check (bucket_id = 'feedback-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "feedback-images read own or admin" on storage.objects;
create policy "feedback-images read own or admin" on storage.objects for select to authenticated
  using (bucket_id = 'feedback-images' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_app_admin()));

drop policy if exists "feedback-images delete own or admin" on storage.objects;
create policy "feedback-images delete own or admin" on storage.objects for delete to authenticated
  using (bucket_id = 'feedback-images' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_app_admin()));
