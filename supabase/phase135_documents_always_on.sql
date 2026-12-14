-- phase135: Dokumentenbibliothek ist in jeder Community immer aktiv (live eingespielt 14.12.2026)
alter table public.communities alter column documents_enabled set default true;
update public.communities set documents_enabled = true where documents_enabled is not true;
