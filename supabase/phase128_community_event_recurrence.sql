-- Community-Termine: Ende + Serientermine (gleiche Semantik wie world_map_activities / call_rooms).
alter table public.community_events
  add column if not exists ends_at timestamptz,
  add column if not exists recurrence_freq text,
  add column if not exists recurrence_interval integer,
  add column if not exists recurrence_weekdays smallint[],
  add column if not exists recurrence_end_date date,
  add column if not exists recurrence_dates jsonb;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'community_events_recurrence_freq_check') then
    alter table public.community_events add constraint community_events_recurrence_freq_check
      check (recurrence_freq is null or recurrence_freq in ('daily','weekly','monthly','yearly','custom'));
  end if;
end $$;
