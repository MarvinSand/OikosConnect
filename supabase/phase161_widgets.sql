-- ─────────────────────────────────────────────────────────────
-- phase161: Widgets für Homescreen und Sperrbildschirm (iPhone + Android)
--
-- Ein Widget läuft außerhalb der App und hat keine Supabase-Session. Statt der Session
-- (Refresh-Token würde zwischen App und Widget verloren gehen) bekommt jedes Gerät einen
-- eigenen Widget-Schlüssel: nur lesen, nur `get_widget_data`, beim Abmelden ungültig.
-- Gespeichert ist nur der Hash. Ungültig wird er auch durch ein neues Passwort, eine
-- Sperre oder 180 Tage ohne Nutzung; die App holt sich dann beim Start einen neuen.
--
-- `get_widget_data(token, kind, source, lang)` liefert für alle Text-Widgets dieselbe Form:
--   { v, today, items: [{ id, name, title, body, at, url }], empty: { title, url } }
-- und zusätzlich `streak` bei kind = 'streak'. Neue Widget-Inhalte brauchen so meist nur
-- diese Funktion, keinen Umbau in den Apps.
-- ─────────────────────────────────────────────────────────────

create table if not exists public.widget_tokens (
  token_hash   text primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  platform     text not null default 'ios' check (platform in ('ios', 'android')),
  pw_sig       text not null default '',
  created_at   timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  revoked_at   timestamptz
);
create index if not exists idx_widget_tokens_user on public.widget_tokens (user_id);
alter table public.widget_tokens enable row level security;  -- bewusst ohne Policy: nur die Funktionen unten
revoke all on public.widget_tokens from anon, authenticated;

-- Verse für das Widget „Vers des Tages“: Luther 1912 / King James (gemeinfrei, wörtlich)
create table if not exists public.widget_verses (
  id      integer primary key,
  book    text not null,
  chapter integer not null,
  verse   integer not null,
  de      text not null,
  en      text not null
);
alter table public.widget_verses enable row level security;
revoke all on public.widget_verses from anon, authenticated;
insert into public.widget_verses (id, book, chapter, verse, de, en) values
  (1, 'JHN', 3, 16, 'Also hat Gott die Welt geliebt, daß er seinen eingeborenen Sohn gab, auf daß alle, die an ihn glauben, nicht verloren werden, sondern das ewige Leben haben.', 'For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.'),
  (2, 'PSA', 119, 105, 'Dein Wort ist meines Fußes Leuchte und ein Licht auf meinem Wege.', 'Thy word is a lamp unto my feet, and a light unto my path.'),
  (3, 'PHP', 4, 13, 'Ich vermag alles durch den, der mich mächtig macht, Christus.', 'I can do all things through Christ which strengtheneth me.'),
  (4, 'ROM', 8, 28, 'Wir wissen aber, daß denen, die Gott lieben, alle Dinge zum Besten dienen, denen, die nach dem Vorsatz berufen sind.', 'And we know that all things work together for good to them that love God, to them who are the called according to his purpose.'),
  (5, 'PSA', 27, 1, 'Der HERR ist mein Licht und mein Heil; vor wem sollte ich mich fürchten! Der HERR ist meines Lebens Kraft; vor wem sollte mir grauen!', 'The LORD is my light and my salvation; whom shall I fear? the LORD is the strength of my life; of whom shall I be afraid?'),
  (6, 'MAT', 11, 28, 'Kommet her zu mir alle, die ihr mühselig und beladen seid; ich will euch erquicken.', 'Come unto me, all ye that labour and are heavy laden, and I will give you rest.'),
  (7, 'JER', 29, 11, 'Denn ich weiß wohl, was ich für Gedanken über euch habe, spricht der HERR: Gedanken des Friedens und nicht des Leidens, daß ich euch gebe das Ende, des ihr wartet.', 'For I know the thoughts that I think toward you, saith the LORD, thoughts of peace, and not of evil, to give you an expected end.'),
  (8, '1PE', 5, 7, 'Alle Sorge werfet auf ihn; denn er sorgt für euch.', 'Casting all your care upon him; for he careth for you.'),
  (9, 'PSA', 37, 5, 'Befiehl dem HERRN deine Wege und hoffe auf ihn; er wird’s wohl machen.', 'Commit thy way unto the LORD; trust also in him; and he shall bring it to pass.'),
  (10, '2CO', 5, 17, 'Darum, ist jemand in Christo, so ist er eine neue Kreatur; das Alte ist vergangen, siehe, es ist alles neu geworden!', 'Therefore if any man be in Christ, he is a new creature: old things are passed away; behold, all things are become new.'),
  (11, 'JHN', 14, 6, 'Jesus spricht zu ihm: Ich bin der Weg und die Wahrheit und das Leben; niemand kommt zum Vater denn durch mich.', 'Jesus saith unto him, I am the way, the truth, and the life: no man cometh unto the Father, but by me.'),
  (12, 'ROM', 8, 1, 'So ist nun nichts Verdammliches an denen, die in Christo Jesu sind, die nicht nach dem Fleisch wandeln, sondern nach dem Geist.', 'There is therefore now no condemnation to them which are in Christ Jesus, who walk not after the flesh, but after the Spirit.'),
  (13, 'PHP', 4, 6, 'Sorget nichts! sondern in allen Dingen lasset eure Bitten im Gebet und Flehen mit Danksagung vor Gott kund werden.', 'Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God.'),
  (14, 'MAT', 6, 33, 'Trachtet am ersten nach dem Reich Gottes und nach seiner Gerechtigkeit, so wird euch solches alles zufallen.', 'But seek ye first the kingdom of God, and his righteousness; and all these things shall be added unto you.'),
  (15, 'EPH', 2, 8, 'Denn aus Gnade seid ihr selig geworden durch den Glauben, und das nicht aus euch: Gottes Gabe ist es …', 'For by grace are ye saved through faith; and that not of yourselves: it is the gift of God …'),
  (16, '1JN', 4, 19, 'Lasset uns ihn lieben; denn er hat uns zuerst geliebt.', 'We love him, because he first loved us.'),
  (17, '2TI', 1, 7, 'Denn Gott hat uns nicht gegeben den Geist der Furcht, sondern der Kraft und der Liebe und der Zucht.', 'For God hath not given us the spirit of fear; but of power, and of love, and of a sound mind.'),
  (18, 'HEB', 11, 1, 'Es ist aber der Glaube eine gewisse Zuversicht des, das man hofft, und ein Nichtzweifeln an dem, das man nicht sieht.', 'Now faith is the substance of things hoped for, the evidence of things not seen.'),
  (19, 'PSA', 121, 2, 'Meine Hilfe kommt von dem HERRN, der Himmel und Erde gemacht hat.', 'My help cometh from the LORD, which made heaven and earth.'),
  (20, 'ROM', 12, 12, 'Seid fröhlich in Hoffnung, geduldig in Trübsal, haltet an am Gebet.', 'Rejoicing in hope; patient in tribulation; continuing instant in prayer …'),
  (21, 'JHN', 15, 5, 'Ich bin der Weinstock, ihr seid die Reben. Wer in mir bleibt und ich in ihm, der bringt viele Frucht, denn ohne mich könnt ihr nichts tun.', 'I am the vine, ye are the branches: He that abideth in me, and I in him, the same bringeth forth much fruit: for without me ye can do nothing.'),
  (22, 'PRO', 3, 5, 'Verlaß dich auf den HERRN von ganzem Herzen und verlaß dich nicht auf deinen Verstand …', 'Trust in the LORD with all thine heart; and lean not unto thine own understanding.'),
  (23, 'MAT', 5, 14, 'Ihr seid das Licht der Welt. Es kann die Stadt, die auf einem Berge liegt, nicht verborgen sein.', 'Ye are the light of the world. A city that is set on an hill cannot be hid.'),
  (24, '1CO', 16, 14, 'Alle eure Dinge lasset in der Liebe geschehen!', 'Let all your things be done with charity.'),
  (25, 'COL', 3, 23, 'Alles, was ihr tut, das tut von Herzen als dem HERRN und nicht den Menschen …', 'And whatsoever ye do, do it heartily, as to the Lord, and not unto men …'),
  (26, 'PSA', 103, 2, 'Lobe den HERRN, meine Seele, und vergiß nicht, was er dir Gutes getan hat …', 'Bless the LORD, O my soul, and forget not all his benefits …'),
  (27, 'JHN', 16, 33, 'Solches habe ich mit euch geredet, daß ihr in mir Frieden habet. In der Welt habt ihr Angst; aber seid getrost, ich habe die Welt überwunden.', 'These things I have spoken unto you, that in me ye might have peace. In the world ye shall have tribulation: but be of good cheer; I have overcome the world.'),
  (28, '1JN', 1, 9, 'So wir aber unsre Sünden bekennen, so ist er treu und gerecht, daß er uns die Sünden vergibt und reinigt uns von aller Untugend.', 'If we confess our sins, he is faithful and just to forgive us our sins, and to cleanse us from all unrighteousness.'),
  (29, 'ROM', 5, 8, 'Darum preiset Gott seine Liebe gegen uns, daß Christus für uns gestorben ist, da wir noch Sünder waren.', 'But God commendeth his love toward us, in that, while we were yet sinners, Christ died for us.'),
  (30, 'HEB', 13, 8, 'Jesus Christus gestern und heute und derselbe auch in Ewigkeit.', 'Jesus Christ the same yesterday, and to day, and for ever.'),
  (31, 'PSA', 23, 4, 'Und ob ich schon wanderte im finstern Tal, fürchte ich kein Unglück; denn du bist bei mir, dein Stecken und dein Stab trösten mich.', 'Yea, though I walk through the valley of the shadow of death, I will fear no evil: for thou art with me; thy rod and thy staff they comfort me.'),
  (32, 'MAT', 28, 20, '… und lehret sie halten alles, was ich euch befohlen habe. Und siehe, ich bin bei euch alle Tage bis an der Welt Ende.', 'Teaching them to observe all things whatsoever I have commanded you: and, lo, I am with you alway, even unto the end of the world. Amen.'),
  (33, 'JAS', 5, 16, 'Bekenne einer dem andern seine Sünden und betet füreinander, daß ihr gesund werdet. Des Gerechten Gebet vermag viel, wenn es ernstlich ist.', 'Confess your faults one to another, and pray one for another, that ye may be healed. The effectual fervent prayer of a righteous man availeth much.'),
  (34, 'PSA', 118, 24, 'Dies ist der Tag, den der HERR macht; lasset uns freuen und fröhlich darinnen sein.', 'This is the day which the LORD hath made; we will rejoice and be glad in it.'),
  (35, 'ROM', 15, 13, 'Der Gott aber der Hoffnung erfülle euch mit aller Freude und Frieden im Glauben, daß ihr völlige Hoffnung habet durch die Kraft des heiligen Geistes.', 'Now the God of hope fill you with all joy and peace in believing, that ye may abound in hope, through the power of the Holy Ghost.'),
  (36, 'MAT', 18, 20, 'Denn wo zwei oder drei versammelt sind in meinem Namen, da bin ich mitten unter ihnen.', 'For where two or three are gathered together in my name, there am I in the midst of them.'),
  (37, 'MIC', 6, 8, 'Es ist dir gesagt, Mensch, was gut ist und was der HERR von dir fordert, nämlich Gottes Wort halten und Liebe üben und demütig sein vor deinem Gott.', 'He hath shewed thee, O man, what is good; and what doth the LORD require of thee, but to do justly, and to love mercy, and to walk humbly with thy God?'),
  (38, 'EPH', 3, 20, 'Dem aber, der überschwenglich tun kann über alles, das wir bitten oder verstehen, nach der Kraft, die da in uns wirkt …', 'Now unto him that is able to do exceeding abundantly above all that we ask or think, according to the power that worketh in us …'),
  (39, 'JHN', 1, 12, 'Wie viele ihn aber aufnahmen, denen gab er Macht, Kinder Gottes zu werden, die an seinen Namen glauben …', 'But as many as received him, to them gave he power to become the sons of God, even to them that believe on his name …'),
  (40, 'PSA', 145, 18, 'Der HERR ist nahe allen, die ihn anrufen, allen, die ihn mit Ernst anrufen.', 'The LORD is nigh unto all them that call upon him, to all that call upon him in truth.'),
  (41, '1CO', 13, 13, 'Nun aber bleibt Glaube, Hoffnung, Liebe, diese drei; aber die Liebe ist die größte unter ihnen.', 'And now abideth faith, hope, charity, these three; but the greatest of these is charity.'),
  (42, 'LUK', 1, 37, 'Denn bei Gott ist kein Ding unmöglich.', 'For with God nothing shall be impossible.'),
  (43, 'HEB', 4, 16, 'Darum laßt uns hinzutreten mit Freudigkeit zu dem Gnadenstuhl, auf daß wir Barmherzigkeit empfangen und Gnade finden auf die Zeit, wenn uns Hilfe not sein wird.', 'Let us therefore come boldly unto the throne of grace, that we may obtain mercy, and find grace to help in time of need.'),
  (44, 'ROM', 10, 9, 'Denn so du mit deinem Munde bekennst Jesum, daß er der HERR sei, und glaubst in deinem Herzen, daß ihn Gott von den Toten auferweckt hat, so wirst du selig.', 'That if thou shalt confess with thy mouth the Lord Jesus, and shalt believe in thine heart that God hath raised him from the dead, thou shalt be saved.'),
  (45, 'PSA', 91, 1, 'Wer unter dem Schirm des Höchsten sitzt und unter dem Schatten des Allmächtigen bleibt …', 'He that dwelleth in the secret place of the most High shall abide under the shadow of the Almighty.'),
  (46, 'JHN', 11, 25, 'Jesus spricht zu ihr: Ich bin die Auferstehung und das Leben. Wer an mich glaubt, der wird leben, ob er gleich stürbe …', 'Jesus said unto her, I am the resurrection, and the life: he that believeth in me, though he were dead, yet shall he live …'),
  (47, 'NUM', 6, 24, 'Der HERR segne dich und behüte dich …', 'The LORD bless thee, and keep thee …'),
  (48, 'MAT', 7, 7, 'Bittet, so wird euch gegeben; suchet, so werdet ihr finden; klopfet an, so wird euch aufgetan.', 'Ask, and it shall be given you; seek, and ye shall find; knock, and it shall be opened unto you …'),
  (49, 'GAL', 6, 2, 'Einer trage des andern Last, so werdet ihr das Gesetz Christi erfüllen.', 'Bear ye one another’s burdens, and so fulfil the law of Christ.'),
  (50, 'JHN', 13, 34, 'Ein neu Gebot gebe ich euch, daß ihr euch untereinander liebet, wie ich euch geliebt habe, auf daß auch ihr einander liebhabet.', 'A new commandment I give unto you, That ye love one another; as I have loved you, that ye also love one another.'),
  (51, 'ISA', 26, 3, 'Du erhältst stets Frieden nach gewisser Zusage; denn man verläßt sich auf dich.', 'Thou wilt keep him in perfect peace, whose mind is stayed on thee: because he trusteth in thee.')
on conflict (id) do update set book = excluded.book, chapter = excluded.chapter, verse = excluded.verse, de = excluded.de, en = excluded.en;

create or replace function public._widget_pw_sig(p_uid uuid)
returns text language sql stable security definer set search_path to 'public' as $$
  select left(encode(sha256(convert_to(coalesce(encrypted_password, ''), 'UTF8')), 'hex'), 16) from auth.users where id = p_uid;
$$;

create or replace function public._widget_user(p_token text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare w widget_tokens;
begin
  if p_token is null or length(p_token) <> 64 then return null; end if;
  select * into w from widget_tokens where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if w.user_id is null or w.revoked_at is not null or w.last_used_at < now() - interval '180 days'
     or w.pw_sig is distinct from _widget_pw_sig(w.user_id) or is_user_banned(w.user_id) then return null; end if;
  if w.last_used_at < now() - interval '1 hour' then
    update widget_tokens set last_used_at = now() where token_hash = w.token_hash;
  end if;
  return w.user_id;
end $$;

-- Höchstens 10 Geräte je Konto, danach wird der am längsten ungenutzte Schlüssel ersetzt
create or replace function public.create_widget_token(p_platform text default 'ios')
returns text language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_token text; v_hash text; v_old text; v_count int;
begin
  if v_uid is null or is_user_banned(v_uid) then return null; end if;
  perform pg_advisory_xact_lock(hashtext('widget_token:' || v_uid));
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_hash := encode(sha256(convert_to(v_token, 'UTF8')), 'hex');
  select count(*) into v_count from widget_tokens where user_id = v_uid;
  select token_hash into v_old from widget_tokens
  where user_id = v_uid and (revoked_at is not null or v_count >= 10)
  order by revoked_at nulls last, last_used_at limit 1;
  if v_old is not null then
    update widget_tokens set token_hash = v_hash, platform = case when p_platform = 'android' then 'android' else 'ios' end,
      pw_sig = _widget_pw_sig(v_uid), created_at = now(), last_used_at = now(), revoked_at = null where token_hash = v_old;
  else
    insert into widget_tokens (token_hash, user_id, platform, pw_sig)
    values (v_hash, v_uid, case when p_platform = 'android' then 'android' else 'ios' end, _widget_pw_sig(v_uid));
  end if;
  return v_token;
end $$;

create or replace function public.revoke_widget_token(p_token text)
returns void language sql security definer set search_path to 'public' as $$
  update widget_tokens set revoked_at = now()
  where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and revoked_at is null;
$$;

-- Nächster Beginn eines Termins (gleiche Regeln wie src/lib/recurrence.js). Läuft er seit
-- höchstens einer Stunde, zählt er noch.
create or replace function public._widget_next_start(p_start timestamptz, p_freq text, p_interval integer, p_weekdays smallint[], p_end_date date, p_dates jsonb, p_tz text)
returns timestamptz language sql stable set search_path to 'public' as $$
  with p as (
    select p_start at time zone p_tz as a, greatest(1, coalesce(p_interval, 1)) as i, coalesce(p_weekdays, '{}'::smallint[]) as wd,
      greatest(0, (now() at time zone p_tz)::date - (p_start at time zone p_tz)::date - 1) as d0
  ), x as (
    select p_start as at where p_freq is null or p_freq = 'custom'
    union all
    select (case when jsonb_typeof(e) = 'object' then e->>'start' else e #>> '{}' end)::timestamptz
    from jsonb_array_elements(case when p_freq = 'custom' and jsonb_typeof(p_dates) = 'array' then p_dates else '[]'::jsonb end) e
    union all
    select (p.a + n * interval '1 day') at time zone p_tz
    from p, generate_series(p.d0, p.d0 + 370) n
    where p_freq in ('daily', 'weekly') and case
      when p_freq = 'daily' then n % p.i = 0
      when cardinality(p.wd) = 0 then n % (7 * p.i) = 0
      else extract(dow from p.a + n * interval '1 day')::int = any (p.wd)
        and ((date_trunc('week', p.a + n * interval '1 day')::date - date_trunc('week', p.a)::date) / 7) % p.i = 0 end
    union all
    select (p.a + make_interval(months => n * p.i * case when p_freq = 'yearly' then 12 else 1 end)) at time zone p_tz
    from p, generate_series(0, 240) n where p_freq in ('monthly', 'yearly')
  )
  select min(x.at) from x
  where x.at >= now() - interval '1 hour'
    and (p_freq is null or p_freq = 'custom' or p_end_date is null or (x.at at time zone p_tz)::date <= p_end_date);
$$;

-- Stellenname zum Vers (nur Bücher, die in widget_verses vorkommen)
create or replace function public._widget_verse_ref(p_book text, p_chapter integer, p_verse integer, p_en boolean)
returns text language sql immutable set search_path to 'public' as $$
  select (case when p_en then n.en else n.de end) || ' ' || p_chapter || (case when p_en then ':' else ',' end) || p_verse
  from (values ('NUM','4. Mose','Numbers'),('PSA','Psalm','Psalm'),('PRO','Sprüche','Proverbs'),('ISA','Jesaja','Isaiah'),('JER','Jeremia','Jeremiah'),('MIC','Micha','Micah'),
    ('MAT','Matthäus','Matthew'),('LUK','Lukas','Luke'),('JHN','Johannes','John'),('ROM','Römer','Romans'),('1CO','1. Korinther','1 Corinthians'),('2CO','2. Korinther','2 Corinthians'),
    ('GAL','Galater','Galatians'),('EPH','Epheser','Ephesians'),('PHP','Philipper','Philippians'),('COL','Kolosser','Colossians'),('2TI','2. Timotheus','2 Timothy'),
    ('HEB','Hebräer','Hebrews'),('JAS','Jakobus','James'),('1PE','1. Petrus','1 Peter'),('1JN','1. Johannes','1 John')) n(code, de, en)
  where n.code = p_book;
$$;

create or replace function public.get_widget_data(p_token text, p_kind text, p_source text default 'all', p_lang text default 'de')
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v_uid uuid := _widget_user(p_token); v_en boolean := coalesce(p_lang, 'de') <> 'de'; v_tz text; v_today date;
  v_items jsonb := '[]'::jsonb; v_empty jsonb; v_out jsonb; v_source text := coalesce(p_source, 'all'); v_q int;
begin
  if v_uid is null then return null; end if;
  v_tz := _prayer_tz(v_uid);
  v_today := (now() at time zone v_tz)::date;
  v_out := jsonb_build_object('v', 1, 'today', v_today);

  if p_kind = 'ping' then
    return v_out;

  elsif p_kind = 'prayers' then
    select coalesce(jsonb_agg(to_jsonb(x) - 'at' order by x.at desc), '[]'::jsonb) into v_items from (
      select * from (
        select r.id, case when r.owner_id = v_uid then null else _display_name(r.owner_id) end as name,
          left(btrim(r.title), 160) as title, nullif(left(btrim(coalesce(r.description, '')), 280), '') as body, '/prayer/' || r.id as url, r.created_at as at
        from personal_prayer_requests r
        where coalesce(r.is_answered, false) = false and _can_see_prayer_as(v_uid, r.id) and not is_user_banned(r.owner_id)
          and case v_source
            when 'mine' then r.owner_id = v_uid
            when 'siblings' then r.owner_id <> v_uid and _are_siblings(v_uid, r.owner_id)
            when 'community' then r.owner_id <> v_uid and r.visibility = 'community'
            when 'oikos' then false
            else r.owner_id <> v_uid end
        union all
        select pr.id, op.name, left(btrim(pr.title), 160), nullif(left(btrim(coalesce(pr.description, '')), 280), ''), '/map/' || op.map_id || '?openPerson=' || op.id, pr.created_at
        from prayer_requests pr join oikos_people op on op.id = pr.person_id
          join oikos_maps m on m.id = op.map_id and m.user_id = v_uid and m.kind is distinct from 'siblings'
        where v_source in ('all', 'oikos') and pr.owner_id = v_uid and coalesce(pr.is_answered, false) = false
      ) y order by y.at desc limit 40) x;
    v_empty := case v_source
      when 'oikos' then jsonb_build_object('title', case when v_en then 'Add a prayer request for someone on your Oikos Map' else 'Trag ein Anliegen für jemanden auf deiner Oikos Map ein' end, 'url', '/profile?tab=maps')
      when 'mine' then jsonb_build_object('title', case when v_en then 'What can others pray for? Share a request' else 'Wofür können andere beten? Teile ein Anliegen' end, 'url', '/prayers')
      else jsonb_build_object('title', case when v_en then 'No open requests right now' else 'Gerade keine offenen Anliegen' end, 'url', '/prayers') end;

  elsif p_kind = 'creeds' then
    with mine as (
      select c.id, c.title, c.created_at as at from creeds c where c.user_id = v_uid
      union
      select c.id, c.title, p.created_at from creed_pins p join creeds c on c.id = p.creed_id
      where p.user_id = v_uid and c.user_id is distinct from v_uid and (c.user_id is null or (not _blocked_between(v_uid, c.user_id) and (
        c.visibility = 'public'
        or (c.visibility = 'community' and exists (select 1 from community_members cm where cm.community_id = c.visibility_community_id and cm.user_id = v_uid))
        or (c.visibility = 'siblings' and _are_siblings(v_uid, c.user_id))
        or (c.visibility = 'specific_include' and v_uid = any (coalesce(c.visibility_user_ids, '{}'::uuid[]))))))
    ), official as (
      select c.id, c.title, c.created_at as at from creeds c where c.user_id is null and c.visibility = 'public'
    ), pick as (
      select id, title, at from mine where v_source in ('all', 'mine')
      union
      select id, title, at from official where v_source in ('all', 'official') or not exists (select 1 from mine)
    ), lines as (
      -- Zeilen mit „§ “ sind Zwischenüberschriften: sie stehen über den Sätzen danach
      select l.id, l.body, l.bible_reference, p.title, p.at, p.id as creed, l.order_index,
        count(*) filter (where l.body like '§ %') over (partition by p.id order by l.order_index, l.id) as part
      from pick p join creed_lines l on l.creed_id = p.id
    ), named as (
      select *, max(case when body like '§ %' then btrim(substr(body, 3)) end) over (partition by creed, part) as heading from lines
    )
    select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'name', coalesce(z.heading, z.title), 'title', left(btrim(z.body), 400), 'body', z.bible_reference, 'url', '/profile?tab=creeds') order by z.at desc, z.creed, z.order_index), '[]'::jsonb)
    into v_items from (select * from named where body not like '§ %' and btrim(body) <> '' order by at desc, creed, order_index limit 150) z;
    v_empty := jsonb_build_object('title', case when v_en then 'Write your first confession' else 'Schreib dein erstes Bekenntnis' end, 'url', '/profile?tab=creeds');

  elsif p_kind = 'streak' then
    v_out := v_out || jsonb_build_object('streak', _prayer_streak(v_uid, v_today) || jsonb_build_object(
      'week', (select jsonb_agg(exists (select 1 from prayer_days d where d.user_id = v_uid and d.day = g::date and d.prayers > 0) order by g)
               from generate_series(date_trunc('week', v_today), date_trunc('week', v_today) + interval '6 days', interval '1 day') g)));

  elsif p_kind = 'people' then
    select coalesce(jsonb_agg(to_jsonb(x) - 'sort' order by x.sort), '[]'::jsonb) into v_items from (
      select op.id, null::text as name, op.name as title,
        coalesce((select left(btrim(pr.title), 160) from prayer_requests pr where pr.person_id = op.id and pr.owner_id = v_uid and coalesce(pr.is_answered, false) = false order by pr.created_at desc limit 1),
          case when v_en then 'Take a minute and pray for ' || op.name || '.' else 'Nimm dir eine Minute und bete für ' || op.name || '.' end) as body,
        '/map/' || op.map_id || '?openPerson=' || op.id as url, md5(op.id::text) as sort
      from oikos_people op join oikos_maps m on m.id = op.map_id and m.user_id = v_uid and m.kind is distinct from 'siblings'
      where btrim(op.name) <> '' order by md5(op.id::text) limit 100) x;
    v_empty := jsonb_build_object('title', case when v_en then 'Who do you want to pray for? Create your Oikos Map' else 'Für wen möchtest du beten? Leg deine Oikos Map an' end, 'url', '/profile?tab=maps');

  elsif p_kind = 'verse' then
    select jsonb_agg(jsonb_build_object('id', x.id, 'name', null, 'title', case when v_en then x.en else x.de end, 'body', _widget_verse_ref(x.book, x.chapter, x.verse, v_en),
      'url', '/bible?book=' || x.book || '&chapter=' || x.chapter || '&verse=' || x.verse) order by x.id) into v_items from widget_verses x;

  elsif p_kind = 'question' then
    v_q := ensure_daily_question();
    select jsonb_build_array(jsonb_build_object('id', q.id, 'name', q.emoji, 'title', case when v_en then q.en else q.de end,
      'count', (select count(*) from feed_posts p where p.question_day = (now() at time zone 'Europe/Berlin')::date and _can_see_post_as(v_uid, p.id)),
      'mine', exists (select 1 from feed_posts p where p.question_day = (now() at time zone 'Europe/Berlin')::date and p.author_id = v_uid and p.moderation_deleted_at is null),
      'url', '/question')) into v_items from daily_questions q where q.id = v_q;
    v_empty := jsonb_build_object('title', case when v_en then 'Today’s question' else 'Frage des Tages' end, 'url', '/question');

  elsif p_kind = 'next' then
    select coalesce(jsonb_agg(to_jsonb(x) order by x.at), '[]'::jsonb) into v_items from (
      select * from (
        select r.id, case when v_en then 'Bible study' else 'Bibelstudium' end as name, r.name as title, null::text as body, '/study/' || r.id as url,
          _widget_next_start(r.starts_at, r.recurrence_freq, r.recurrence_interval, r.recurrence_weekdays, r.recurrence_end_date, r.recurrence_dates, v_tz) as at
        from call_rooms r
        where r.is_study and r.starts_at is not null and not _blocked_between(v_uid, r.created_by)
          and (r.created_by = v_uid or r.leader_id = v_uid or v_uid = any (r.leader_ids) or (r.visibility = 'private' and v_uid = any (r.member_ids))
            or (r.community_id is not null and exists (select 1 from community_members cm where cm.community_id = r.community_id and cm.user_id = v_uid))
            or (r.visibility = 'public' and exists (select 1 from call_room_rsvps s where s.room_id = r.id and s.user_id = v_uid)))
        union all
        select a.id, 'Event', a.title, a.location_name, '/worldmap?activity=' || a.id,
          _widget_next_start(a.starts_at, a.recurrence_freq, a.recurrence_interval, a.recurrence_weekdays, a.recurrence_end_date, a.recurrence_dates, v_tz)
        from world_map_activities a
        where a.starts_at is not null and not _blocked_between(v_uid, a.author_id)
          and (a.author_id = v_uid or exists (select 1 from activity_participants p where p.activity_id = a.id and p.user_id = v_uid))
        union all
        select e.id, c.name, e.title, e.location, '/community/' || e.community_id || '?tab=events',
          _widget_next_start(e.starts_at, e.recurrence_freq, e.recurrence_interval, e.recurrence_weekdays, e.recurrence_end_date, e.recurrence_dates, v_tz)
        from community_events e join communities c on c.id = e.community_id join community_members cm on cm.community_id = c.id and cm.user_id = v_uid
        where e.moderation_deleted_at is null and e.moderation_hidden_at is null and not _blocked_between(v_uid, e.created_by)
      ) y where y.at is not null and y.at < now() + interval '60 days' order by y.at limit 5) x;
    v_empty := jsonb_build_object('title', case when v_en then 'Nothing planned yet. See what is happening near you' else 'Noch nichts geplant. Schau, was in deiner Nähe läuft' end, 'url', '/worldmap');

  else
    return null;
  end if;

  return v_out || jsonb_build_object('items', coalesce(v_items, '[]'::jsonb), 'empty', v_empty);
end $$;

revoke execute on function public._widget_pw_sig(uuid), public._widget_user(text), public._widget_verse_ref(text, integer, integer, boolean),
  public._widget_next_start(timestamptz, text, integer, smallint[], date, jsonb, text) from public, anon, authenticated;
revoke execute on function public.create_widget_token(text) from public, anon;
grant execute on function public.create_widget_token(text) to authenticated;
-- Das Widget ruft ohne Session auf (anon). Ohne gültigen Schlüssel kommt nur null zurück.
revoke execute on function public.get_widget_data(text, text, text, text), public.revoke_widget_token(text) from public;
grant execute on function public.get_widget_data(text, text, text, text), public.revoke_widget_token(text) to anon, authenticated;
