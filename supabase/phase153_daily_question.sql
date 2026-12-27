-- ─────────────────────────────────────────────────────────────
-- phase153: Frage des Tages
--
-- Jeden Tag dieselbe Frage für alle (Tag nach deutscher Zeit). Antworten sind normale
-- Feed-Beiträge (Text oder Sprachnachricht) mit question_id/question_day – Sichtbarkeit,
-- Moderation und Blockieren laufen damit über die bestehenden Regeln von feed_posts.
-- ─────────────────────────────────────────────────────────────

create table if not exists public.daily_questions (
  id     integer primary key,
  emoji  text not null default '💬',
  de     text not null,
  en     text not null,
  active boolean not null default true
);
create table if not exists public.daily_question_days (
  day         date primary key,
  question_id integer not null references public.daily_questions(id)
);
create index if not exists idx_daily_question_days_q on public.daily_question_days (question_id);
alter table public.daily_questions enable row level security;
alter table public.daily_question_days enable row level security;
revoke all on public.daily_questions, public.daily_question_days from anon, authenticated;
grant select on public.daily_questions, public.daily_question_days to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'daily_questions' and policyname = 'Read questions') then
    create policy "Read questions" on public.daily_questions for select to authenticated using (true);
    create policy "Read question days" on public.daily_question_days for select to authenticated using (true);
  end if;
end $$;

alter table public.feed_posts add column if not exists question_id integer references public.daily_questions(id);
alter table public.feed_posts add column if not exists question_day date;
create index if not exists idx_feed_posts_question on public.feed_posts (question_day, created_at desc) where question_day is not null;
create index if not exists idx_feed_posts_question_id on public.feed_posts (question_id) where question_id is not null;

create or replace function public.ensure_daily_question()
returns integer language plpgsql security definer set search_path to 'public' as $$
declare v_day date := (now() at time zone 'Europe/Berlin')::date; v_id int;
begin
  select question_id into v_id from daily_question_days where day = v_day;
  if v_id is not null then return v_id; end if;
  -- am längsten nicht gestellt, sonst zufällig
  insert into daily_question_days (day, question_id)
  select v_day, q.id from daily_questions q left join lateral (select max(d.day) as last from daily_question_days d where d.question_id = q.id) l on true
  where q.active order by l.last nulls first, random() limit 1
  on conflict (day) do nothing;
  select question_id into v_id from daily_question_days where day = v_day;
  return v_id;
end $$;

-- SECURITY INVOKER: welche Antworten zählen, entscheidet die RLS von feed_posts
create or replace function public.get_daily_question()
returns jsonb language plpgsql set search_path to 'public' as $$
declare v_id int := ensure_daily_question(); v_day date := (now() at time zone 'Europe/Berlin')::date;
begin
  if v_id is null then return null; end if;
  return (select jsonb_build_object('id', q.id, 'day', v_day, 'emoji', q.emoji, 'de', q.de, 'en', q.en,
    'answers', (select count(*) from feed_posts p where p.question_day = v_day),
    'mine', (select p.id from feed_posts p where p.question_day = v_day and p.author_id = auth.uid() order by p.created_at desc limit 1),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'username', x.username, 'full_name', x.full_name, 'avatar_url', x.avatar_url) order by x.at desc)
      from (select pr.id, pr.username, pr.full_name, pr.avatar_url, max(p.created_at) as at from feed_posts p join profiles pr on pr.id = p.author_id
            where p.question_day = v_day group by pr.id, pr.username, pr.full_name, pr.avatar_url order by max(p.created_at) desc limit 6) x), '[]'::jsonb))
    from daily_questions q where q.id = v_id);
end $$;

revoke execute on function public.ensure_daily_question(), public.get_daily_question() from public, anon;
grant execute on function public.ensure_daily_question(), public.get_daily_question() to authenticated;

-- Fragen so stellen, dass niemand Dritte öffentlich beim Namen nennen muss
insert into public.daily_questions (id, emoji, de, en) values
 (1,'🙌','Wofür bist du Gott heute dankbar?','What are you thankful to God for today?'),
 (2,'📖','Welcher Bibelvers begleitet dich gerade?','Which Bible verse is with you right now?'),
 (3,'🙏','Wofür können wir heute für dich beten?','How can we pray for you today?'),
 (4,'✨','Wo hast du Gott diese Woche erlebt?','Where did you see God at work this week?'),
 (5,'🎵','Welches Lobpreislied läuft bei dir gerade rauf und runter?','Which worship song is on repeat for you right now?'),
 (6,'🌱','Was lernst du gerade im Glauben?','What are you learning in your faith right now?'),
 (7,'💬','Wie bist du zum Glauben gekommen? In einem Satz.','How did you come to faith? In one sentence.'),
 (8,'🕊️','Was gibt dir gerade Frieden?','What gives you peace right now?'),
 (9,'🔥','Welches Gebet hat Gott für dich erhört?','Which prayer has God answered for you?'),
 (10,'🫂','Wer hat dich im Glauben am meisten geprägt?','Who has shaped your faith the most?'),
 (11,'☀️','Womit beginnt dein Tag mit Gott?','How do you start your day with God?'),
 (12,'📚','Welches Buch der Bibel liest du gerade?','Which book of the Bible are you reading?'),
 (13,'💡','Was hat dich in der letzten Predigt angesprochen?','What spoke to you in the last sermon?'),
 (14,'❤️','Wem möchtest du heute etwas Gutes tun?','Who do you want to bless today?'),
 (15,'🗣️','Wie bist du zuletzt über Jesus ins Gespräch gekommen?','How did your last conversation about Jesus come about?'),
 (16,'🌍','Für welches Land oder Volk schlägt dein Herz?','Which country or people is on your heart?'),
 (17,'🧭','Wo brauchst du gerade Gottes Führung?','Where do you need God''s guidance right now?'),
 (18,'⛪','Was liebst du an deiner Gemeinde?','What do you love about your church?'),
 (19,'💪','Was hat dir in einer schweren Zeit Halt gegeben?','What held you up in a hard time?'),
 (20,'😊','Worüber hast du diese Woche gelacht?','What made you laugh this week?'),
 (21,'🕯️','Wo findest du Ruhe zum Beten?','Where do you find quiet to pray?'),
 (22,'📜','Welche Geschichte der Bibel fasziniert dich am meisten?','Which Bible story fascinates you the most?'),
 (23,'👑','Welcher Name Gottes bedeutet dir gerade viel?','Which name of God means a lot to you right now?'),
 (24,'🤝','Wie kann man dich gerade am besten ermutigen?','What is the best way to encourage you right now?'),
 (25,'🌅','Was erhoffst du dir von Gott für diese Woche?','What are you hoping for from God this week?'),
 (26,'🎁','Welche Gabe hat Gott dir gegeben?','Which gift has God given you?'),
 (27,'🧎','Betest du lieber laut, leise oder schreibend?','Do you prefer to pray out loud, silently or in writing?'),
 (28,'🛤️','Welche Tür hat Gott für dich geöffnet?','Which door has God opened for you?'),
 (29,'🍞','Was nährt deinen Glauben im Alltag?','What feeds your faith in everyday life?'),
 (30,'👨‍👩‍👧','Wofür betest du gerade in deiner Familie?','What are you praying for in your family right now?'),
 (31,'🧠','Welchen Vers kannst du auswendig?','Which verse do you know by heart?'),
 (32,'🌧️','Was möchtest du Gott heute abgeben?','What do you want to hand over to God today?'),
 (33,'🔎','Welche Frage an Gott hast du noch offen?','What question do you still have for God?'),
 (34,'🎉','Welchen Meilenstein darfst du gerade feiern?','Which milestone are you celebrating right now?'),
 (35,'🚶','Wo durftest du zuletzt jemandem dienen?','Where did you last get to serve someone?'),
 (36,'🕰️','Was würdest du deinem jüngeren Ich über Gott sagen?','What would you tell your younger self about God?'),
 (37,'💌','Welche Ermutigung hast du heute für uns?','What encouragement do you have for us today?'),
 (38,'🌊','Wann hast du zuletzt etwas im Glauben gewagt?','When did you last take a step of faith?'),
 (39,'🏠','Was hilft dir, in deinem Umfeld von Jesus zu erzählen?','What helps you share Jesus with the people around you?'),
 (40,'🧩','Was hast du an Gott neu verstanden?','What have you newly understood about God?'),
 (41,'⛰️','Wo bist du Gott schon einmal besonders nah gewesen?','Where have you felt especially close to God?'),
 (42,'📵','Worauf verzichtest du, um mehr Zeit mit Gott zu haben?','What do you give up to have more time with God?'),
 (43,'🍃','Was hat dich heute zum Staunen gebracht?','What amazed you today?'),
 (44,'🎧','Welche Predigt oder welchen Podcast empfiehlst du?','Which sermon or podcast do you recommend?'),
 (45,'🛡️','Welche Zusage Gottes hältst du gerade fest?','Which promise of God are you holding on to?'),
 (46,'🧑‍🤝‍🧑','Wie habt ihr als Geschwister zuletzt Gemeinschaft erlebt?','How did you last experience fellowship?'),
 (47,'✍️','Beschreibe Jesus in drei Worten.','Describe Jesus in three words.'),
 (48,'🌟','Was macht dir am Glauben gerade Freude?','What brings you joy in your faith right now?'),
 (49,'🔁','Welche Gewohnheit hat deinen Glauben verändert?','Which habit has changed your faith?'),
 (50,'🙇','Was hilft dir, anderen zu vergeben?','What helps you forgive others?'),
 (51,'🌾','Wofür wünschst du dir Erweckung?','Where do you long for revival?'),
 (52,'🎈','Welches kleine Wunder ist dir heute begegnet?','Which small miracle did you come across today?'),
 (53,'📝','Was steht gerade auf deiner Gebetsliste ganz oben?','What is at the top of your prayer list?'),
 (54,'🥖','Mit wem aus der Bibel würdest du gern essen gehen?','Who from the Bible would you like to have dinner with?'),
 (55,'💞','Wie zeigst du Menschen Gottes Liebe ohne Worte?','How do you show God''s love without words?'),
 (56,'🌙','Wofür dankst du Gott am Ende dieses Tages?','What do you thank God for at the end of this day?'),
 (57,'🧗','Welche Herausforderung willst du mit Gott angehen?','Which challenge do you want to tackle with God?'),
 (58,'🎶','Welche Zeile aus einem Lied ist gerade dein Gebet?','Which line of a song is your prayer right now?'),
 (59,'🌻','Was wächst gerade in deinem Leben?','What is growing in your life right now?'),
 (60,'🕊️','Wie merkst du, dass der Heilige Geist zu dir spricht?','How do you notice the Holy Spirit speaking to you?')
on conflict (id) do nothing;
