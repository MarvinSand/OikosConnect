-- Chat in Echtzeit: Ohne diese beiden Tabellen in der Publikation bekommt ein offener
-- Chat weder neue Nachrichten noch Reaktionen (useChat, useConversations, useNavCounts).
-- Wer was empfängt, entscheidet weiter die RLS. Idempotent.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='message_reactions') then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;
