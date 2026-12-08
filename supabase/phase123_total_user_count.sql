-- Gesamtzahl der Konten (Profile) für „Alle anzeigen (N)“ im Community-Tab.
-- RLS verbirgt fremde Profile → SECURITY DEFINER, liefert nur die Zahl.
create or replace function public.get_total_user_count()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select count(*) from profiles;
$$;

revoke all on function public.get_total_user_count() from public, anon;
grant execute on function public.get_total_user_count() to authenticated;
