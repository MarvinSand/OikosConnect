-- Phase 148: Ausgeblendete Profil-Angaben auch in der Datenbank verstecken
--
-- Live eingespielt am 27.12.2026. Tabelle, Trigger-Funktionen und Lese-Funktionen dazu stehen in phase147 (Teil 7a).
--
-- „Öffentlich anzeigen“ aus versteckte Ort, Gemeinde, Bio und „zuletzt aktiv“ nur in der Oberfläche. RLS kann keine
-- Spalten verstecken, und Spalten-Rechte zu entziehen würde installierte Store-Apps brechen (sie fragen sie direkt ab).
-- Deshalb wandern die Werte beim Ausblenden nach profile_hidden_values und kommen beim Einblenden zurück.
-- Zurücknehmen: Trigger löschen und die Werte aus profile_hidden_values zurück in public.profiles schreiben.

-- Trigger (alphabetisch nach trg_guard_profiles_client: erst die Werte, dann die Schalter)
do $do$
declare r record;
begin
  for r in select * from (values ('show_city','city'), ('show_city','country'), ('show_church','church_name'),
                                 ('show_bio','bio'), ('show_bio','bio_text'), ('show_last_active','last_active_at')) v(s, f) loop
    execute format('create or replace trigger %I before update of %I on public.profiles for each row when (new.%I is false or old.%I is false) execute function public.profile_hide_value(%L, %L)',
      'trg_hide_1_' || r.f, r.f, r.s, r.s, r.s, r.f);
  end loop;
  for r in select * from (values ('show_city', array['city','country']), ('show_church', array['church_name']),
                                 ('show_bio', array['bio','bio_text']), ('show_last_active', array['last_active_at'])) v(s, felder) loop
    execute format('create or replace trigger %I before update of %I on public.profiles for each row when (new.%I is distinct from old.%I) execute function public.profile_hide_switch(%L, %s)',
      'trg_hide_2_' || r.s, r.s, r.s, r.s, r.s, (select string_agg(quote_literal(x), ', ') from unnest(r.felder) x));
  end loop;
end $do$;

-- Schon ausgeblendete Angaben einmal umziehen (die Trigger oben legen sie ab)
update public.profiles set city = city, country = country where show_city is false and num_nonnulls(city, country) > 0;
update public.profiles set church_name = church_name where show_church is false and church_name is not null;
update public.profiles set bio = bio, bio_text = bio_text where show_bio is false and num_nonnulls(bio, bio_text) > 0;
update public.profiles set last_active_at = last_active_at where show_last_active is false and last_active_at is not null;
