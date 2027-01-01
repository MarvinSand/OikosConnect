-- Sicherheits-Regressionstest, Teil 2 (phase147–149, 159–165).
-- Beliebig oft ausführbar, auch live: legt Wegwerf-Nutzer an, spielt Angriffe + normale Abläufe durch und rollt ALLES zurück.
-- Kein Fehler = bestanden. Bei Problemen: „SECURITY-TEST 2 (Teil n): …“; Punkte mit „FUNKTION“ = erlaubter Ablauf ist kaputt.
-- Teil 1 = 15–22, Teil 2 = 23–29, Teil 3 = 30–32, Teil 4 = 33–42, Teil 5 = 43–45, Teil 6 = 46–50, Teil 7 = 51–55, Teil 8 = 56–60, Teil 9 = 61–64, Teil 10 = 65–70, Teil 11 = 71–74, Teil 12 = 75–79. Jeder Block läuft auch einzeln.

-- ─── Teil 1: Chats nach dem Austritt, Karten, Beiträge, Räume, versteckte Angaben, Blockieren ───
do $t$
declare
  a uuid := gen_random_uuid(); v uuid := gen_random_uuid(); w uuid := gen_random_uuid(); -- Angreifer, Opfer, Freund
  c uuid; cv uuid; conv uuid; room uuid; room2 uuid; room3 uuid; sconv uuid; mp uuid; mpub uuid; pe uuid; pe2 uuid; pl uuid;
  prq uuid; prpub uuid; pub uuid; pcom uuid; psib uuid; ppr uuid; pprs uuid; msg uuid; msg2 uuid; am uuid; j jsonb; n int; x text;
  bad text := '';
begin
  perform set_config('lock_timeout','3s',true);
  begin
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-'||u||'@example.invalid', '{"full_name":"SecTest"}'::jsonb, now(), now(), now() from unnest(array[a,v,w]) u;
    insert into profiles(id, username, full_name) select u, 'sectest_'||left(replace(u::text,'-',''),12), 'SecTest' from unnest(array[a,v,w]) u on conflict (id) do nothing;
    update profiles set city='GeheimOrt', show_city=false, church_name='GeheimKirche', show_church=false, bio='GeheimBio', bio_text='GeheimBio', show_bio=false,
      last_active_at='2026-12-01', show_last_active=false, show_on_world_map=true, latitude=51.123456, longitude=7.123456, location_precision_public='district' where id=v;

    -- Opfer legt alles an
    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    c := (create_community('SecTest3','x','ZZSECT3',true)->>'id')::uuid;
    select id into conv from conversations where community_id=c and type='community';
    if conv is null then insert into conversations(type,community_id) values ('community',c) returning id into conv; end if;
    insert into messages(conversation_id,sender_id,type,text) values (conv,v,'text','geheim-community') returning id into msg;
    insert into call_rooms(name,created_by,community_id,is_study,leader_id,visibility) values ('S',v,c,true,v,'community') returning id into room;
    insert into call_rooms(name,created_by,community_id,is_study,leader_id,visibility) values ('S2',v,c,true,v,'community') returning id into room2;
    sconv := get_or_create_study_chat(room);
    insert into messages(conversation_id,sender_id,type,text) values (sconv,v,'text','geheim-studie') returning id into msg2;
    insert into oikos_maps(user_id,name,visibility) values (v,'Privat','private') returning id into mp;
    insert into oikos_maps(user_id,name,visibility) values (v,'Offen','public') returning id into mpub;
    insert into oikos_people(map_id,user_id,name) values (mp,v,'P') returning id into pe;
    insert into oikos_people(map_id,user_id,name) values (mpub,v,'P2') returning id into pe2;
    insert into oikos_places(map_id,owner_id,name,notes,prayer_request) values (mp,v,'O','geheim-ort','geheim-gebet') returning id into pl;
    insert into oikos_places(map_id,owner_id,name,notes) values (mpub,v,'O2','sichtbar');
    insert into impact_map_progress(person_id,owner_id,stage,note) values (pe,v,1,'geheim-stufe'),(pe2,v,1,'sichtbar');
    insert into person_storyline(person_id,owner_id,text,entry_date,is_public) values (pe,v,'geheim-story',current_date,true),(pe2,v,'sichtbar',current_date,true);
    insert into prayer_requests(person_id,owner_id,title,is_public) values (pe,v,'geheim-anliegen',false) returning id into prq;
    insert into prayer_requests(person_id,owner_id,title,is_public) values (pe2,v,'offen-anliegen',true) returning id into prpub;
    insert into prayer_updates(prayer_request_id,author_id,content) values (prq,v,'geheim-update'),(prpub,v,'sichtbar');
    insert into feed_posts(author_id,type,body,visibility_mode,is_public) values (v,'text','offen','public',true) returning id into pub;
    insert into feed_posts(author_id,type,body,visibility_mode,is_public) values (v,'text','geheim-post','communities',false) returning id into pcom;
    begin insert into feed_post_communities(post_id,community_id) values (pcom,c); exception when insufficient_privilege then bad:=bad||'FUNKTION Community-Beitrag verknuepfen; '; end;
    insert into feed_posts(author_id,type,body,visibility_mode,is_public) values (v,'text','geheim-sib','siblings',false) returning id into psib;
    insert into personal_prayer_requests(owner_id,title,visibility) values (v,'offen','public') returning id into ppr;
    insert into personal_prayer_requests(owner_id,title,visibility) values (v,'geheim-pp','siblings') returning id into pprs;

    -- Ausgangslage: a war Mitglied (Chat-Zeile blieb stehen), ist es nicht mehr
    perform set_config('role','postgres',true);
    insert into feed_post_communities(post_id,community_id) values (pcom,c) on conflict do nothing;
    insert into conversation_members(conversation_id,user_id) values (conv,a),(sconv,a);

    -- ─── Angriffe ───
    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    -- 15 Ex-Mitglied im Chat
    select count(*) into n from messages where conversation_id=conv; if n>0 then bad:=bad||'15a Ex-Mitglied liest Community-Chat; '; end if;
    select count(*) into n from messages where conversation_id=sconv; if n>0 then bad:=bad||'15b Ex-Mitglied liest Studien-Chat; '; end if;
    begin insert into messages(conversation_id,sender_id,type,text) values (conv,a,'text','x'); bad:=bad||'15c Ex-Mitglied schreibt; '; exception when insufficient_privilege then null; end;
    begin insert into messages(conversation_id,sender_id,type,text) values (sconv,a,'text','x'); bad:=bad||'15d Ex-Mitglied schreibt in Studie; '; exception when insufficient_privilege then null; end;
    begin insert into message_reactions(message_id,user_id,emoji) values (msg,a,'x'); bad:=bad||'15e Ex-Mitglied reagiert; '; exception when insufficient_privilege then null; end;
    select count(*) into n from conversation_members where conversation_id=conv; if n>1 then bad:=bad||'15f Ex-Mitglied sieht Teilnehmer; '; end if;
    begin j := to_jsonb(array(select to_jsonb(q) from get_my_conversations() q)); if j::text like '%geheim-community%' or j::text like '%'||conv||'%' then bad:=bad||'15g get_my_conversations; '; end if; exception when others then bad:=bad||'15g? '||sqlerrm||'; '; end;
    n := get_unread_conversation_count(); if n>0 then bad:=bad||'15h Zaehler; '; end if;
    if has_unread_conversations() then bad:=bad||'15i has_unread; '; end if;
    -- 16 Karten
    select count(*) into n from oikos_places where map_id=mp; if n>0 then bad:=bad||'16a Orte privater Karte; '; end if;
    select count(*) into n from impact_map_progress where person_id=pe; if n>0 then bad:=bad||'16b Stufen-Notiz privater Karte; '; end if;
    select count(*) into n from person_storyline where person_id=pe; if n>0 then bad:=bad||'16c Storyline privater Karte; '; end if;
    select count(*) into n from prayer_updates where prayer_request_id=prq; if n>0 then bad:=bad||'16d Update zu privatem Gebet; '; end if;
    select count(*) into n from oikos_places where map_id=mpub; if n<>1 then bad:=bad||'FUNKTION Orte offener Karte; '; end if;
    select count(*) into n from impact_map_progress where person_id=pe2; if n<>1 then bad:=bad||'FUNKTION Stufen offener Karte; '; end if;
    select count(*) into n from person_storyline where person_id=pe2; if n<>1 then bad:=bad||'FUNKTION Storyline offener Karte; '; end if;
    select count(*) into n from prayer_updates where prayer_request_id=prpub; if n<>1 then bad:=bad||'FUNKTION Update offenes Gebet; '; end if;
    -- 17 in fremde Karten schreiben
    begin insert into oikos_people(map_id,user_id,name) values (mp,a,'x'); bad:=bad||'17a Person in fremde Karte; '; exception when insufficient_privilege then null; end;
    begin insert into oikos_places(map_id,owner_id,name) values (mp,a,'x'); bad:=bad||'17b Ort in fremde Karte; '; exception when insufficient_privilege then null; end;
    begin insert into person_storyline(person_id,owner_id,text,entry_date) values (pe,a,'x',current_date); bad:=bad||'17c Storyline fremd; '; exception when insufficient_privilege then null; end;
    begin insert into impact_map_progress(person_id,owner_id,stage) values (pe,a,2); bad:=bad||'17d Stufe fremd; '; exception when insufficient_privilege then null; end;
    begin insert into prayer_requests(person_id,owner_id,title,is_public) values (pe,a,'x',true); bad:=bad||'17e Gebet an Person privater Karte; '; exception when insufficient_privilege then null; end;
    begin insert into prayer_requests(person_id,owner_id,title,is_public) values (pe2,a,'x',true) returning id into cv; exception when others then bad:=bad||'FUNKTION Gebet an Person offener Karte '||sqlerrm||'; '; end;
    begin update prayer_requests set person_id=pe where id=cv; exception when insufficient_privilege then null; end;
    perform set_config('role','postgres',true); select count(*) into n from prayer_requests where id=cv and person_id=pe; perform set_config('role','authenticated',true); if n>0 then bad:=bad||'17g Anliegen auf Person privater Karte umgehängt; '; end if;
    insert into oikos_maps(user_id,name) values (a,'M') returning id into am;
    begin insert into oikos_people(map_id,user_id,name) values (am,a,'ok') returning id into cv; update oikos_people set map_id=mp where id=cv; select count(*) into n from oikos_people where id=cv and map_id=mp; if n>0 then bad:=bad||'17f Person in fremde Karte schieben; '; end if; exception when insufficient_privilege then null; end;
    -- 18 Beiträge
    select count(*) into n from feed_post_communities where post_id=pcom; if n>0 then bad:=bad||'18a Verknuepfungen lesbar; '; end if;
    begin insert into feed_reposts(post_id,user_id) values (pcom,a),(psib,a); bad:=bad||'18b fremden Beitrag reposten; '; exception when insufficient_privilege then null; end;
    if get_my_profile_bootstrap(false)::text like '%geheim-%' then bad:=bad||'18c Repost verraet Inhalt; '; end if;
    begin insert into feed_comments(post_id,author_id,body) values (psib,a,'x'); bad:=bad||'18d Kommentar unsichtbarer Beitrag; '; exception when insufficient_privilege then null; end;
    begin insert into feed_reactions(post_id,user_id,type) values (psib,a,'heart'); bad:=bad||'18e Reaktion unsichtbarer Beitrag; '; exception when insufficient_privilege then null; end;
    begin insert into feed_bookmarks(post_id,user_id) values (psib,a); bad:=bad||'18f Merken unsichtbarer Beitrag; '; exception when insufficient_privilege then null; end;
    begin insert into personal_prayer_logs(request_id,user_id) values (pprs,a); bad:=bad||'18g Gebet-Log unsichtbar; '; exception when insufficient_privilege then null; end;
    begin insert into prayer_notes(request_id,author_id,text) values (pprs,a,'x'); bad:=bad||'18h Gebet-Kommentar unsichtbar; '; exception when insufficient_privilege then null; end;
    begin insert into prayer_logs(prayer_request_id,user_id) values (prq,a); bad:=bad||'18i Oikos-Gebet-Log unsichtbar; '; exception when insufficient_privilege then null; end;
    begin insert into feed_reposts(post_id,user_id) values (pub,a); insert into feed_comments(post_id,author_id,body) values (pub,a,'x'); insert into feed_reactions(post_id,user_id,type) values (pub,a,'heart'); insert into feed_bookmarks(post_id,user_id) values (pub,a);
      insert into personal_prayer_logs(request_id,user_id) values (ppr,a); insert into prayer_notes(request_id,author_id,text) values (ppr,a,'x'); insert into prayer_logs(prayer_request_id,user_id) values (prpub,a);
    exception when others then bad:=bad||'FUNKTION oeffentlich reagieren '||sqlerrm||'; '; end;
    -- 19 Chat-Kapern (als Mitglied)
    insert into community_members(community_id,user_id,role) values (c,a,'member');
    begin insert into conversations(type,community_id,call_room_id) values ('community',c,room2); bad:=bad||'19a Studien-Chat kapern; '; exception when insufficient_privilege or unique_violation then null; end;
    begin insert into conversations(type,community_id) values ('community',c); bad:=bad||'19b doppelter Community-Chat; '; exception when insufficient_privilege or unique_violation then null; end;
    select count(*) into n from messages where conversation_id=conv; if n<1 then bad:=bad||'FUNKTION Mitglied liest Chat; '; end if;
    begin insert into messages(conversation_id,sender_id,type,text) values (conv,a,'text','ok'); insert into message_reactions(message_id,user_id,emoji) values (msg,a,'ok'); exception when others then bad:=bad||'FUNKTION Mitglied schreibt '||sqlerrm||'; '; end;
    select count(*) into n from messages where conversation_id=sconv; if n<1 then bad:=bad||'FUNKTION Mitglied liest Studien-Chat; '; end if;
    if not exists (select 1 from get_my_conversations() q where q.id=conv and q.last_message is not null) then bad:=bad||'FUNKTION Chatliste Mitglied; '; end if;
    select count(*) into n from feed_posts where id=pcom; if n<>1 then bad:=bad||'FUNKTION Mitglied sieht Community-Beitrag; '; end if;
    -- 20 Co-Leitung
    perform set_config('role','postgres',true); update call_rooms set leader_ids=array[a] where id=room; perform set_config('role','authenticated',true);
    begin update call_rooms set created_by=a, leader_id=a where id=room; select created_by::text||leader_id::text into x from call_rooms where id=room; if x like '%'||a||'%' then bad:=bad||'20 Co-Leitung uebernimmt Raum; '; end if; exception when others then null; end;
    insert into call_rooms(name,created_by,is_study,leader_id,leader_ids,member_ids,visibility) values ('S3',a,true,v,array[v],array[v],'public') returning id into room3;
    select count(*) into n from call_rooms where id=room3 and (leader_id is distinct from a or v = any(leader_ids) or v = any(member_ids)); if n>0 then bad:=bad||'20b fremde Person als Leitung eingetragen; '; end if;
    -- 21 versteckte Profil-Angaben
    if get_other_user_profile_bootstrap(v)::text like '%Geheim%' then bad:=bad||'21a Profil-RPC; '; end if;
    if get_other_user_profile_bootstrap(v)->'profile'->>'last_active_at' is not null then bad:=bad||'21b zuletzt aktiv; '; end if;
    select string_agg(coalesce(q.city,'')||coalesce(q.church_name,'')||coalesce(q.bio,'')||coalesce(q.bio_text,''),'') into x from get_world_map_users() q where q.id=v; if x like '%Geheim%' then bad:=bad||'21c Weltkarte; '; end if;
    if (select string_agg(coalesce(q.city,''),'') from get_sibling_directory('new',null,100,0) q where q.id=v) like '%Geheim%' then bad:=bad||'21d Verzeichnis; '; end if;
    if (select string_agg(coalesce(q.bio,''),'') from get_community_members_public(c) q where q.user_id=v) like '%Geheim%' then bad:=bad||'21e Mitgliederliste; '; end if;
    select coalesce(city,'')||coalesce(church_name,'')||coalesce(bio,'')||coalesce(bio_text,'')||coalesce(last_active_at::text,'') into x from profiles where id=v; if x<>'' then bad:=bad||'21f Tabelle profiles; '; end if;
    select q.latitude||' '||q.longitude into x from get_world_map_users() q where q.id=v; if x is distinct from '51.12 7.12' then bad:=bad||'21g Stadtteil zu genau oder weg: '||coalesce(x,'-')||'; '; end if;
    begin insert into friendships(requester_id,addressee_id) values (a,w); exception when others then bad:=bad||'FUNKTION Anfrage senden '||sqlerrm||'; '; end;
    -- 22 Blockiert
    perform set_config('role','postgres',true); insert into user_blocks(blocker_id,blocked_id) values (v,a); perform set_config('role','authenticated',true);
    begin insert into friendships(requester_id,addressee_id) values (a,v); bad:=bad||'22a Anfrage trotz Blockierung; '; exception when insufficient_privilege then null; end;
    begin insert into feed_comments(post_id,author_id,body) values (pub,a,'y'); bad:=bad||'22b Kommentar trotz Blockierung; '; exception when insufficient_privilege then null; end;
    begin insert into prayer_notes(request_id,author_id,text) values (ppr,a,'y'); bad:=bad||'22c Gebet-Kommentar trotz Blockierung; '; exception when insufficient_privilege then null; end;
    begin insert into prayer_notes(prayer_request_id,author_id,text) values (prpub,a,'y'); bad:=bad||'22d Oikos-Gebet-Kommentar trotz Blockierung; '; exception when insufficient_privilege then null; end;
    select count(*) into n from oikos_maps where user_id=v; if n>0 then bad:=bad||'22e Karten trotz Blockierung; '; end if;
    select count(*) into n from oikos_people where user_id=v; if n>0 then bad:=bad||'22f Personen trotz Blockierung; '; end if;
    select count(*) into n from prayer_requests where owner_id=v; if n>0 then bad:=bad||'22g Oikos-Gebete trotz Blockierung; '; end if;
    if get_other_user_profile_bootstrap(v)::text like '%offen-anliegen%' then bad:=bad||'22h Profil-RPC Gebete trotz Blockierung; '; end if;
    perform set_config('role','postgres',true);
    raise exception 'SECTEST_ROLLBACK';
  exception when others then
    if sqlerrm <> 'SECTEST_ROLLBACK' then bad := bad||'ABBRUCH '||sqlstate||' '||sqlerrm||'; '; end if;
  end;
  if bad <> '' then raise exception 'SECURITY-TEST 2 (Teil 1): %', bad; end if;
end $t$;

-- ─── Teil 2: ausgewählte Geschwister, fremde Communities, Benachrichtigungen ───
do $t$
declare
  a uuid := gen_random_uuid(); f uuid := gen_random_uuid(); g uuid := gen_random_uuid(); x uuid := gen_random_uuid(); -- Autor, gewählter Freund, anderer Freund, Fremder
  c uuid; p1 uuid; p2 uuid; ev uuid; goal uuid; m uuid; n int; j text; bad text := '';
begin
  perform set_config('lock_timeout','3s',true);
  begin
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-'||u||'@example.invalid', '{"full_name":"SecTest"}'::jsonb, now(), now(), now() from unnest(array[a,f,g,x]) u;
    insert into friendships(requester_id,addressee_id,status) values (a,f,'accepted'),(g,a,'accepted');

    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    c := (create_community('SecTest4','x','ZZSECT4',true)->>'id')::uuid;
    insert into personal_prayer_requests(owner_id,title,visibility,visibility_user_ids) values (a,'geheim-auswahl','siblings',array[f]) returning id into p1;
    insert into personal_prayer_requests(owner_id,title,visibility) values (a,'fuer-alle-geschwister','siblings') returning id into p2;
    insert into community_events(community_id,created_by,title,starts_at) values (c,a,'Treffen',now()+interval '1 day') returning id into ev;
    insert into prayer_goals(created_by,title,goal_type,target_value,visibility,visibility_user_ids) values (a,'geheim-ziel','hours',10,'specific',array[f]) returning id into goal;
    perform contribute_to_prayer_goal(goal, 30);

    -- 23 „Ausgewählte Geschwister“
    perform set_config('request.jwt.claims', json_build_object('sub',f,'role','authenticated')::text, true);
    select count(*) into n from personal_prayer_requests where id in (p1,p2); if n<>2 then bad:=bad||'FUNKTION gewählter Freund sieht '||n||' statt 2; '; end if;
    j := get_other_user_profile_bootstrap(a)::text; if j not like '%geheim-auswahl%' then bad:=bad||'FUNKTION Profil gewählter Freund; '; end if;
    perform set_config('request.jwt.claims', json_build_object('sub',g,'role','authenticated')::text, true);
    select count(*) into n from personal_prayer_requests where id=p1; if n>0 then bad:=bad||'23a nicht gewählter Freund liest Gebet; '; end if;
    select count(*) into n from personal_prayer_requests where id=p2; if n<>1 then bad:=bad||'FUNKTION Geschwister-Gebet unsichtbar; '; end if;
    j := get_other_user_profile_bootstrap(a)::text; if j like '%geheim-auswahl%' then bad:=bad||'23b Profil zeigt Gebet; '; end if;
    perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true);
    select count(*) into n from personal_prayer_requests where id in (p1,p2); if n>0 then bad:=bad||'23c Fremder liest Gebet; '; end if;

    -- 24 Inhalte in fremde Communities
    begin insert into personal_prayer_requests(owner_id,title,visibility,visibility_community_id) values (x,'spam','community',c); bad:=bad||'24a Gebet in fremder Community; '; exception when insufficient_privilege then null; end;
    begin insert into bible_notes(user_id,book,chapter,verse_start,reference_label,note,visibility,visibility_community_id) values (x,'JHN',3,16,'Joh 3,16','spam','community',c); bad:=bad||'24b Notiz; '; exception when insufficient_privilege then null; end;
    begin insert into creeds(user_id,title,visibility,visibility_community_id) values (x,'spam','community',c); bad:=bad||'24c Bekenntnis; '; exception when insufficient_privilege then null; end;
    begin insert into prayer_goals(created_by,title,goal_type,target_value,visibility,community_id) values (x,'spam','people',5,'community',c); bad:=bad||'24d Ziel; '; exception when insufficient_privilege then null; end;
    begin insert into oikos_maps(user_id,name,visibility,visibility_community_id) values (x,'spam','community',c); bad:=bad||'24e Karte; '; exception when insufficient_privilege then null; end;
    insert into world_map_activities(author_id,title,activity_type,latitude,longitude) values (x,'spam','other',1,1) returning id into m;
    begin insert into activity_communities(activity_id,community_id) values (m,c); bad:=bad||'24f Event; '; exception when insufficient_privilege then null; end;
    insert into personal_prayer_requests(owner_id,title,visibility) values (x,'eigenes','private') returning id into m;
    begin update personal_prayer_requests set visibility='community', visibility_community_id=c where id=m; bad:=bad||'24g Gebet nachträglich; '; exception when insufficient_privilege then null; end;

    -- 25 Anfrage, Zusage, Ziele
    begin insert into community_join_requests(community_id,user_id,status) values (c,x,'approved'); bad:=bad||'25a Anfrage als angenommen; '; exception when insufficient_privilege then null; end;
    begin insert into event_participants(event_id,user_id) values (ev,x); bad:=bad||'25b Zusage zu fremdem Event; '; exception when insufficient_privilege then null; end;
    select count(*) into n from prayer_goal_contributions where goal_id=goal; if n>0 then bad:=bad||'25c liest Gebetszeiten eines privaten Ziels; '; end if;
    begin insert into prayer_goal_contributions(goal_id,user_id,minutes) values (goal,x,5); bad:=bad||'25d trägt bei privatem Ziel ein; '; exception when insufficient_privilege then null; end;
    begin insert into community_join_requests(community_id,user_id) values (c,x); exception when others then bad:=bad||'FUNKTION Anfrage stellen: '||sqlerrm||'; '; end;

    -- 26 Benachrichtigungen
    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    begin insert into notifications(user_id,type,title,body,data) values (f,'prayer_shared','Oikos Support','Konto gesperrt',jsonb_build_object('requester_id',a,'url','https://example.invalid')); bad:=bad||'26a freier Text an Freund; '; exception when insufficient_privilege then null; end;
    begin insert into notifications(user_id,type,title,body,data) values (g,'prayer_shared','SecTest hat ein Anliegen geteilt','geheim-auswahl',jsonb_build_object('requester_id',a,'request_id',p1)); bad:=bad||'26b Hinweis an nicht gewählten Freund; '; exception when insufficient_privilege then null; end;
    begin insert into notifications(user_id,type,title,body,data) values (f,'prayer_shared','SecTest hat ein Anliegen geteilt','geheim-auswahl',jsonb_build_object('requester_id',a,'request_id',p1)); exception when others then bad:=bad||'FUNKTION Hinweis an gewählten Freund: '||sqlerrm||'; '; end;
    begin insert into notifications(user_id,type,title,body,data) values (f,'prayer_shared','SecTest hat ein Anliegen geteilt','geheim-auswahl',jsonb_build_object('requester_id',a,'request_id',p1)); bad:=bad||'26c derselbe Hinweis mehrfach; '; exception when insufficient_privilege then null; end;
    begin insert into notifications(user_id,type,title,body,data) select f,'prayer_shared','Jemand hat ein Anliegen geteilt','fuer-alle-geschwister',jsonb_build_object('requester_id',a,'request_id',p2) from generate_series(1,3); bad:=bad||'26d Dubletten in einem Insert; '; exception when insufficient_privilege then null; end;
    begin insert into notifications(user_id,type,title,body,data) values (a,'birthday','x','y','{}'); exception when others then bad:=bad||'FUNKTION eigener Hinweis: '||sqlerrm||'; '; end;

    -- 27 „Privat machen“ nimmt auch der Auswahl den Zugriff
    update personal_prayer_requests set visibility='private' where id=p1;
    perform set_config('request.jwt.claims', json_build_object('sub',f,'role','authenticated')::text, true);
    select count(*) into n from personal_prayer_requests where id=p1; if n>0 then bad:=bad||'27a privates Gebet weiter lesbar; '; end if;
    j := get_other_user_profile_bootstrap(a)::text; if j like '%geheim-auswahl%' then bad:=bad||'27b Profil zeigt privates Gebet; '; end if;

    -- 28 Mitglied darf, und behält nach dem Austritt die Pflege eigener Gebete
    insert into community_members(community_id,user_id) values (c,f);
    begin insert into personal_prayer_requests(owner_id,title,visibility,visibility_community_id) values (f,'gebet','community',c) returning id into m; exception when others then bad:=bad||'FUNKTION Community-Gebet: '||sqlerrm||'; '; end;
    begin insert into event_participants(event_id,user_id) values (ev,f); exception when others then bad:=bad||'FUNKTION Zusage: '||sqlerrm||'; '; end;
    begin insert into bible_notes(user_id,book,chapter,verse_start,reference_label,note,visibility,visibility_community_id) values (f,'JHN',3,16,'Joh 3,16','ok','community',c); exception when others then bad:=bad||'FUNKTION Community-Notiz: '||sqlerrm||'; '; end;
    perform set_config('role','postgres',true);
    update community_members set role='member' where community_id=c and user_id=f;
    update community_events set moderation_hidden_at=now() where id=ev;
    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    update community_events set moderation_hidden_at=null, title='neu' where id=ev;
    select count(*) into n from community_events where id=ev and moderation_hidden_at is null; if n>0 then bad:=bad||'29 Community-Admin hebt Moderation auf; '; end if;
    select count(*) into n from community_events where id=ev and title='neu'; if n<>1 then bad:=bad||'FUNKTION Event bearbeiten; '; end if;
    if (select sum(minutes) from prayer_goal_contributions where goal_id=goal) is distinct from 30 then bad:=bad||'FUNKTION eigene Gebetszeit; '; end if;
    perform set_config('role','postgres',true);
    update community_members set user_id=x where community_id=c and user_id=f;
    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',f,'role','authenticated')::text, true);
    begin update personal_prayer_requests set is_answered=true where id=m; get diagnostics n = row_count; if n<>1 then bad:=bad||'FUNKTION Pflege nach Austritt: 0 Zeilen; '; end if; exception when others then bad:=bad||'FUNKTION Pflege nach Austritt: '||sqlerrm||'; '; end;
    perform set_config('role','postgres',true);
    raise exception 'SECTEST_ROLLBACK';
  exception when others then
    if sqlerrm <> 'SECTEST_ROLLBACK' then bad := bad||'ABBRUCH '||sqlstate||' '||sqlerrm||'; '; end if;
  end;
  if bad <> '' then raise exception 'SECURITY-TEST 2 (Teil 2): %', bad; end if;
end $t$;

-- ─── Teil 3: Moderation und fremde Namen ───
do $t$
declare
  a uuid := gen_random_uuid(); f uuid := gen_random_uuid(); t uuid := gen_random_uuid(); -- Community-Admin, Mitglied, App-Team
  c uuid; ev uuid; ev2 uuid; r1 uuid; r2 uuid; n int; j text; bad text := '';
begin
  perform set_config('lock_timeout','3s',true);
  begin
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-'||u||'@example.invalid', '{"full_name":"SecTest"}'::jsonb, now(), now(), now() from unnest(array[a,f,t]) u;
    insert into app_admins(user_id) values (t);
    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    c := (create_community('SecTest5','x','ZZSECT5',true)->>'id')::uuid;
    insert into community_events(community_id,created_by,title,starts_at) values (c,a,'vom Admin',now()+interval '1 day') returning id into ev;
    -- 30 fremder Name
    insert into community_events(community_id,created_by,title,starts_at) values (c,f,'untergeschoben',now()+interval '1 day') returning id into ev2;
    select count(*) into n from community_events where id=ev2 and created_by=f; if n>0 then bad:=bad||'30a Event unter fremdem Namen; '; end if;
    insert into community_posts(community_id,author_id,content) values (c,f,'untergeschoben');
    select count(*) into n from community_posts where community_id=c and author_id=f; if n>0 then bad:=bad||'30b Beitrag unter fremdem Namen; '; end if;
    update community_events set created_by=f where id=ev;
    select count(*) into n from community_events where id=ev and created_by=f; if n>0 then bad:=bad||'30c Event umgeschrieben; '; end if;
    -- 31 Meldungen gegen den Admin selbst
    perform set_config('role','postgres',true); insert into community_members(community_id,user_id) values (c,f); perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',f,'role','authenticated')::text, true);
    insert into community_events(community_id,created_by,title,starts_at) values (c,f,'vom Mitglied',now()+interval '1 day') returning id into ev2;
    insert into content_reports(reporter_id,content_type,content_id,reason) values (f,'community_event',ev,'x') returning id into r1;
    insert into content_reports(reporter_id,content_type,content_id,reason) values (f,'community_event',ev2,'x') returning id into r2;
    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    select count(*) into n from content_reports where id=r1; if n>0 then bad:=bad||'31a Admin sieht, wer ihn gemeldet hat; '; end if;
    begin perform moderation_resolve_report(r1,'dismissed',null,null); bad:=bad||'31b Admin verwirft Meldung gegen sich; '; exception when insufficient_privilege then null; end;
    update content_reports set reason='umgeschrieben', status='dismissed' where id in (r1,r2); get diagnostics n = row_count; if n>0 then bad:=bad||'31c Meldung direkt geändert; '; end if;
    select count(*) into n from content_reports where id=r2; if n<>1 then bad:=bad||'FUNKTION Admin sieht Meldung; '; end if;
    begin perform moderation_hide_content('community_event',ev2,null); perform moderation_restore_content('community_event',ev2,null); perform moderation_resolve_report(r2,'resolved','hide',null); exception when others then bad:=bad||'FUNKTION Community-Moderation: '||sqlerrm||'; '; end;
    -- 32 Entscheidung des App-Teams
    perform set_config('request.jwt.claims', json_build_object('sub',t,'role','authenticated')::text, true);
    perform moderation_soft_delete_content('community_event',ev,null);
    select count(*) into n from content_reports where id=r1; if n<>1 then bad:=bad||'FUNKTION App-Team sieht Meldung; '; end if;
    begin perform moderation_resolve_report(r1,'resolved','delete',null); exception when others then bad:=bad||'FUNKTION App-Team erledigt: '||sqlerrm||'; '; end;
    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    begin perform moderation_restore_content('community_event',ev,null); bad:=bad||'32 Admin hebt Löschung des App-Teams auf; '; exception when insufficient_privilege then null; end;
    perform set_config('request.jwt.claims', json_build_object('sub',t,'role','authenticated')::text, true);
    begin perform moderation_restore_content('community_event',ev,null); exception when others then bad:=bad||'FUNKTION App-Team stellt her: '||sqlerrm||'; '; end;
    perform set_config('role','postgres',true);
    raise exception 'SECTEST_ROLLBACK';
  exception when others then
    if sqlerrm <> 'SECTEST_ROLLBACK' then bad := bad||'ABBRUCH '||sqlstate||' '||sqlerrm||'; '; end if;
  end;
  if bad <> '' then raise exception 'SECURITY-TEST 2 (Teil 3): %', bad; end if;
end $t$;

-- ─── Teil 4: Dateien, gesperrte Konten, Löschen, Meldungen, Registrierung, ohne Anmeldung ───
do $t$
declare
  a uuid := gen_random_uuid(); v uuid := gen_random_uuid(); w uuid := gen_random_uuid(); b uuid := gen_random_uuid(); -- Fremder, Opfer, Freund, gesperrtes Konto
  g1 uuid := gen_random_uuid(); g2 uuid := gen_random_uuid(); -- zwei Registrierungen mit gleichem Namen
  c uuid; conv uuid; dm uuid; m1 uuid; m2 uuid; post uuid; bpost uuid; rep uuid; n int; x text; t text; j jsonb; bad text := '';
begin
  perform set_config('lock_timeout','3s',true);
  begin
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-'||u||'@example.invalid', '{"full_name":"SecTest"}'::jsonb, now(), now(), now() from unnest(array[a,v,w,b]) u;
    insert into friendships(requester_id,addressee_id,status) values (v,w,'accepted');

    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true);
    insert into feed_posts(author_id,type,body,visibility_mode,is_public) values (b,'text','vor der Sperre','public',true) returning id into bpost;
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    c := (create_community('SecTest6','x','ZZSECT6',true)->>'id')::uuid;
    select id into conv from conversations where community_id=c and type='community';
    if conv is null then insert into conversations(type,community_id) values ('community',c) returning id into conv; end if;
    dm := start_direct_chat(w);
    insert into feed_posts(author_id,type,body,visibility_mode,is_public,photo_url) values (v,'photo','offen','public',true,'https://x.invalid/storage/v1/object/public/feed-photos/'||v||'/benutzt.jpg') returning id into post;
    insert into messages(conversation_id,sender_id,type,image_path) values (conv,v,'photo',conv||'/'||v||'/benutzt.jpg');
    insert into messages(conversation_id,sender_id,type,image_path,is_view_once) values (dm,v,'photo',dm||'/'||v||'/einmal.jpg',true);

    -- 33 Dateien: niemand listet fremde, eigene nur zum Ersetzen/Löschen
    perform set_config('role','postgres',true);
    insert into storage.objects(bucket_id,name,owner_id,created_at,updated_at) select q.bucket, q.datei, v, now()-q.seit::interval, now()-q.seit::interval from (values
      ('chat-photos',conv||'/'||v||'/benutzt.jpg','8 days'), ('chat-photos',conv||'/'||v||'/frei.jpg','8 days'), ('chat-photos',dm||'/'||v||'/einmal.jpg','8 days'),
      ('feed-photos',v||'/benutzt.jpg','8 days'), ('feed-photos',v||'/frei.jpg','8 days'), ('avatars',v||'/avatar.jpg','6 days'), ('community-avatars',c||'/logo.jpg','8 days')) q(bucket,datei,seit);
    -- 33d Tägliches Aufräumen (phase149): nur Dateien ohne Verwendung und älter als 7 Tage, kein Aufruf vom Client
    select string_agg(f.bucket_id||':'||split_part(f.name,'/',-1),' ' order by f.bucket_id) into x from unused_storage_files() f where f.name like '%'||v||'%' or f.name like c||'/%';
    if x is distinct from 'chat-photos:frei.jpg community-avatars:logo.jpg feed-photos:frei.jpg' then bad:=bad||'33d Aufräumen träfe: '||coalesce(x,'nichts')||'; '; end if;
    if has_function_privilege('authenticated','public.unused_storage_files(interval)','execute') or has_function_privilege('authenticated','public.queue_storage_cleanup()','execute') then bad:=bad||'33e Aufräumen vom Client aufrufbar; '; end if;
    perform set_config('role','authenticated',true);
    select string_agg(name,' ') into x from storage.objects where owner_id=v::text and name like '%benutzt%'; if x is not null then bad:=bad||'33a verwendete Datei löschbar; '; end if;
    select count(*) into n from storage.objects where owner_id=v::text; if n<>4 then bad:=bad||'FUNKTION eigene freie Dateien: '||n||' statt 4; '; end if;
    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    select count(*) into n from storage.objects where owner_id=v::text; if n>0 then bad:=bad||'33b Fremder listet Dateien; '; end if;
    perform set_config('request.jwt.claims', json_build_object('sub',w,'role','authenticated')::text, true);
    select string_agg(name,' ') into x from storage.objects where owner_id=v::text; if x is distinct from dm||'/'||v||'/einmal.jpg' then bad:=bad||'33c Empfänger sieht: '||coalesce(x,'nichts')||'; '; end if;

    -- 34 Gelöschte Nachricht ist leer, gemeldete behält den Inhalt für die Moderation
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    insert into messages(conversation_id,sender_id,type,text,file_path,file_name) values (dm,v,'file','geheim-weg',dm||'/'||v||'/x.pdf','geheim.pdf') returning id into m1;
    insert into messages(conversation_id,sender_id,type,text) values (dm,v,'text','gemeldet') returning id into m2;
    perform set_config('request.jwt.claims', json_build_object('sub',w,'role','authenticated')::text, true);
    insert into content_reports(reporter_id,content_type,content_id,reason) values (w,'message',m2,'x');
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    update messages set is_deleted=true where id in (m1,m2);
    perform set_config('request.jwt.claims', json_build_object('sub',w,'role','authenticated')::text, true);
    select to_jsonb(m)::text into x from messages m where id=m1; if x like '%geheim%' or x like '%.pdf%' then bad:=bad||'34a gelöschter Inhalt lesbar; '; end if;
    select text into x from messages where id=m2; if x is distinct from 'gemeldet' then bad:=bad||'34b gemeldeter Inhalt weg; '; end if;
    select string_agg(body,' ') into x from notifications where user_id=w and type='message' and data->>'message_id' in (m1::text,m2::text); if x is distinct from 'Nachricht gelöscht Nachricht gelöscht' then bad:=bad||'34c Vorschau in der Benachrichtigung: '||coalesce(x,'keine')||'; '; end if;

    -- 35 Meldung: Urheber, Community und Status kommen nie vom Client
    insert into content_reports(reporter_id,content_type,content_id,reason,target_author_id,community_id,status) values (w,'feed_post',post,'x',a,c,'dismissed') returning id into rep;
    perform set_config('role','postgres',true);
    select target_author_id||' '||coalesce(community_id::text,'-')||' '||status into x from content_reports where id=rep; if x is distinct from v||' - open' then bad:=bad||'35 Meldung verfälscht; '; end if;

    -- 36 Gesperrtes Konto veröffentlicht nichts mehr, auch nicht über Funktionen oder Bearbeiten
    insert into user_bans(user_id,banned_by) values (b,v);
    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true);
    foreach t in array array[
      format('insert into feed_posts(author_id,type,body,visibility_mode,is_public) values (%L,''text'',''x'',''public'',true)', b),
      format('insert into feed_comments(post_id,author_id,body) values (%L,%L,''x'')', post, b),
      format('insert into feed_reposts(post_id,user_id) values (%L,%L)', post, b),
      format('insert into personal_prayer_requests(owner_id,title,visibility) values (%L,''x'',''public'')', b),
      format('insert into creeds(user_id,title,visibility) values (%L,''x'',''public'')', b),
      format('insert into bible_notes(user_id,book,chapter,verse_start,reference_label,note,visibility) values (%L,''JHN'',3,16,''Joh 3,16'',''x'',''public'')', b),
      format('insert into world_map_activities(author_id,title,activity_type,latitude,longitude) values (%L,''x'',''other'',1,1)', b),
      format('insert into call_rooms(name,created_by,visibility) values (''x'',%L,''public'')', b),
      format('insert into friendships(requester_id,addressee_id) values (%L,%L)', b, w),
      'select create_community(''x'',''x'',''ZZSECT7'',true)',
      format('update feed_posts set body=''nachträglich'' where id=%L', bpost)]
    loop
      begin execute t; bad:=bad||'36 gesperrt, trotzdem möglich: '||left(t,60)||'; '; exception when insufficient_privilege then null; end;
    end loop;
    if to_regclass('public.learn_courses') is not null then
      begin execute format('insert into learn_courses(author_id,title,emoji,lessons,visibility) values (%L,''x'',''x'',''[]'',''public'')', b); bad:=bad||'36 gesperrt, trotzdem möglich: Kurs; '; exception when insufficient_privilege then null; end;
    end if;

    -- 37 Eigenes Profil liefert die Sichtbarkeit der Gebete mit (fehlte sie, machte „Privat machen“ ein Gebet öffentlich)
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    insert into personal_prayer_requests(owner_id,title,visibility,visibility_user_ids) values (v,'p1','siblings',array[w]), (v,'p2','private',null);
    j := get_my_profile_bootstrap(false)->'prayer_requests';
    if (select string_agg(q->>'visibility'||coalesce(q->>'visibility_user_ids',''),' ' order by q->>'title') from jsonb_array_elements(j) q) is distinct from 'siblings["'||w||'"] private' then bad:=bad||'37 Sichtbarkeit fehlt im eigenen Profil; '; end if;

    -- 38 Registrierung: Nutzername nie aus der E-Mail, gleicher Name kein Fehler, keine anonymen Konten
    perform set_config('role','postgres',true);
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-geheimadresse-'||u||'@example.invalid', '{"full_name":"Änne Sectestgroß"}'::jsonb, now(), now(), now() from unnest(array[g1,g2]) u;
    select count(*) into n from profiles where id in (g1,g2) and username like 'aenne_sectestgross%'; if n<>2 then bad:=bad||'38a Nutzername: '||coalesce((select string_agg(username,', ') from profiles where id in (g1,g2)),'-')||'; '; end if;
    begin insert into auth.users(id, instance_id, aud, role, is_anonymous, raw_user_meta_data, created_at, updated_at) values (gen_random_uuid(),'00000000-0000-0000-0000-000000000000','authenticated','authenticated',true,'{}',now(),now()); bad:=bad||'38b anonymes Konto; '; exception when raise_exception then null; end;

    -- 39 Versteckte Profil-Angaben auch in der Tabelle (phase148): verstecken, ändern, wieder zeigen, nichts geht verloren
    perform set_config('role','authenticated',true);
    update profiles set city='Ort1', country='Land', church_name='Kirche', bio='Bio', bio_text='Bio', last_active_at='2026-12-01', show_city=false, show_church=false, show_bio=false, show_last_active=false where id=v;
    select coalesce(city,'')||coalesce(country,'')||coalesce(church_name,'')||coalesce(bio,'')||coalesce(bio_text,'')||coalesce(last_active_at::text,'') into x from profiles where id=v; if x<>'' then bad:=bad||'39a Tabelle zeigt '||x||'; '; end if;
    select city||country||church_name||bio||bio_text||(last_active_at is not null)::text into x from get_my_profile(); if x is distinct from 'Ort1LandKircheBioBiotrue' then bad:=bad||'39b eigene Ansicht '||coalesce(x,'leer')||'; '; end if;
    if get_my_profile_bootstrap(false)->'profile'->>'church_name' is distinct from 'Kirche' then bad:=bad||'39c eigene Profilseite; '; end if;
    begin perform 1 from profile_hidden_values; bad:=bad||'39d versteckte Werte lesbar; '; exception when insufficient_privilege then null; end;
    update profiles set city='Ort2' where id=v; select coalesce(city,'-') into x from profiles where id=v; if x<>'-' then bad:=bad||'39e Änderung sichtbar; '; end if;
    update profiles set city='Ort2', country='Land', church_name='Kirche', bio='Bio', bio_text='Bio', show_city=false where id=v;
    update profiles set last_active_at='2026-12-02' where id=v; select last_active_at::text into x from profiles where id=v; if x is not null then bad:=bad||'39e zuletzt aktiv sichtbar; '; end if;
    update profiles set show_city=true where id=v; select city||country||coalesce(church_name,'-') into x from profiles where id=v; if x is distinct from 'Ort2Land-' then bad:=bad||'39f einblenden: '||coalesce(x,'leer')||'; '; end if;
    update profiles set show_city=false where id=v; update profiles set city=null where id=v; update profiles set show_city=true where id=v;
    select coalesce(city,'-')||country into x from profiles where id=v; if x is distinct from '-Land' then bad:=bad||'39g geleerter Ort: '||coalesce(x,'leer')||'; '; end if;
    update profiles set church_name='Neue', show_church=true where id=v; select church_name into x from profiles where id=v; if x is distinct from 'Neue' then bad:=bad||'39h neuer Wert beim Einblenden; '; end if;
    update profiles set show_bio=true, show_last_active=true where id=v; select bio||bio_text||last_active_at::date into x from profiles where id=v; if x is distinct from 'BioBio2026-12-02' then bad:=bad||'39i Bio/zuletzt aktiv zurück: '||coalesce(x,'leer')||'; '; end if;
    perform set_config('role','postgres',true);
    select vals::text into x from profile_hidden_values where user_id=v; if x is distinct from '{}' then bad:=bad||'39j Reste '||coalesce(x,'-')||'; '; end if;

    -- 40 Jede Tabelle lässt sich als normales Konto abfragen (Regeln werfen keine Fehler, z. B. Endlosschleifen)
    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    for t in select k.relname from pg_class k join pg_namespace ns on ns.oid=k.relnamespace where ns.nspname='public' and k.relkind in ('r','v') order by 1 loop
      begin execute format('select count(*) from public.%I', t) into n; exception when insufficient_privilege then null; when others then bad:=bad||'40 '||t||': '||sqlerrm||'; '; end;
    end loop;

    -- 41 Ohne Anmeldung: keine Zeile, keine Datei
    perform set_config('role','anon',true);
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    for t in select k.relname from pg_class k join pg_namespace ns on ns.oid=k.relnamespace where ns.nspname='public' and k.relkind in ('r','v') and k.relname <> 'app_update_config' order by 1 loop
      begin execute format('select count(*) from public.%I', t) into n; if n>0 then bad:=bad||'41 ohne Anmeldung lesbar: '||t||'; '; end if; exception when insufficient_privilege then null; end;
    end loop;
    select count(*) into n from storage.objects; if n>0 then bad:=bad||'41 ohne Anmeldung Dateien gelistet; '; end if;
    perform set_config('role','postgres',true);

    -- 42 Neue Tabellen/Funktionen: RLS an, fester search_path, ohne Anmeldung nur die öffentlichen Vorschauen und die
    -- Widget-Daten (prüfen selbst einen geheimen Schlüssel je Gerät, siehe Teil 7)
    select string_agg(k.relname,', ') into x from pg_class k join pg_namespace ns on ns.oid=k.relnamespace where ns.nspname='public' and k.relkind in ('r','p') and not k.relrowsecurity; if x is not null then bad:=bad||'42a ohne RLS: '||x||'; '; end if;
    select string_agg(p.proname,', ') into x from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.prosecdef and coalesce(array_to_string(p.proconfig,','),'') not like '%search_path%'; if x is not null then bad:=bad||'42b ohne search_path: '||x||'; '; end if;
    select string_agg(p.proname,', ') into x from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.prosecdef and p.prorettype <> 'trigger'::regtype and has_function_privilege('anon',p.oid,'execute')
      and p.proname not in ('get_public_event_preview','get_public_gemeinde_preview','get_public_learn_preview','is_username_available','get_widget_data','revoke_widget_token'); if x is not null then bad:=bad||'42c ohne Anmeldung ausführbar: '||x||'; '; end if;
    perform set_config('role','postgres',true);
    raise exception 'SECTEST_ROLLBACK';
  exception when others then
    if sqlerrm <> 'SECTEST_ROLLBACK' then bad := bad||'ABBRUCH '||sqlstate||' '||sqlerrm||'; '; end if;
  end;
  if bad <> '' then raise exception 'SECURITY-TEST 2 (Teil 4): %', bad; end if;
end $t$;

-- ─── Teil 5 (43–45): Geteilte Inhalte im Feed (phase159) ───
do $t$
declare
  a uuid := gen_random_uuid(); v uuid := gen_random_uuid(); w uuid := gen_random_uuid(); -- Betrachter, Besitzer, Freund des Besitzers
  popen uuid; psib uuid; fopen uuid; fsib uuid; s1 uuid; s2 uuid; s3 uuid; s4 uuid; j jsonb; pg jsonb;
  bad text := '';
begin
  perform set_config('lock_timeout','3s',true);
  begin
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-'||u||'@example.invalid', '{"full_name":"SecTest"}'::jsonb, now(), now(), now() from unnest(array[a,v,w]) u;
    insert into profiles(id, username, full_name) select u, 'sectest_'||left(replace(u::text,'-',''),12), 'SecTest' from unnest(array[a,v,w]) u on conflict (id) do nothing;
    insert into friendships(requester_id,addressee_id,status) values (v,w,'accepted');

    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    insert into personal_prayer_requests(owner_id,title,visibility) values (v,'offen-gebet','public') returning id into popen;
    insert into personal_prayer_requests(owner_id,title,visibility) values (v,'geheim-gebet','siblings') returning id into psib;
    insert into feed_posts(author_id,type,body,visibility_mode,is_public) values (v,'text','offen-post','public',true) returning id into fopen;
    insert into feed_posts(author_id,type,body,visibility_mode,is_public) values (v,'text','geheim-post','siblings',false) returning id into fsib;

    -- Freund teilt alle vier öffentlich
    perform set_config('request.jwt.claims', json_build_object('sub',w,'role','authenticated')::text, true);
    insert into feed_posts(author_id,type,body,visibility_mode,is_public,shared_kind,shared_prayer_id) values (w,'text','x','public',true,'prayer',popen) returning id into s1;
    insert into feed_posts(author_id,type,body,visibility_mode,is_public,shared_kind,shared_prayer_id) values (w,'text','x','public',true,'prayer',psib) returning id into s2;
    insert into feed_posts(author_id,type,body,visibility_mode,is_public,shared_kind,shared_post_id) values (w,'text','x','public',true,'post',fopen) returning id into s3;
    insert into feed_posts(author_id,type,body,visibility_mode,is_public,shared_kind,shared_post_id) values (w,'text','x','public',true,'post',fsib) returning id into s4;
    j := get_shared_content(array[s1,s2,s3,s4]);
    if j->(s2::text)->'shared'->>'title' is distinct from 'geheim-gebet' then bad:=bad||'FUNKTION Freund sieht geteiltes Gebet nicht; '; end if;

    -- 43/44 Fremder: nur die offenen Originale
    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    j := get_shared_content(array[s1,s2,s3,s4]);
    if j->(s1::text)->'shared'->>'title' is distinct from 'offen-gebet' or j->(s3::text)->'shared'->>'body' is distinct from 'offen-post' then bad:=bad||'FUNKTION offenes Original fehlt; '; end if;
    if j::text like '%geheim%' then bad:=bad||'43 geteilter Inhalt verraet nicht oeffentliches Original; '; end if;
    if j->(s2::text)->>'kind' is distinct from 'prayer' then bad:=bad||'FUNKTION Platzhalter fehlt; '; end if;
    pg := get_feed_page(null,0,20);
    if pg::text like '%geheim-%' then bad:=bad||'44 Feed verraet nicht oeffentliches Original; '; end if;
    if pg::text not like '%offen-gebet%' then bad:=bad||'FUNKTION Feed ohne geteiltes Gebet; '; end if;

    -- 45 blockiert: auch das offene Original verschwindet
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    insert into user_blocks(blocker_id,blocked_id) values (v,a);
    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    if get_shared_content(array[s1,s3])::text like '%offen-%' then bad:=bad||'45 Original einer blockierten Person sichtbar; '; end if;
    raise exception 'SECTEST_ROLLBACK';
  exception when others then
    if sqlerrm <> 'SECTEST_ROLLBACK' then bad := bad||'ABBRUCH '||sqlstate||' '||sqlerrm||'; '; end if;
  end;
  if bad <> '' then raise exception 'SECURITY-TEST 2 (Teil 5): %', bad; end if;
end $t$;

-- ─── Teil 6 (46–50): Bekenntnisse anpinnen und „wer bekennt mit“ (phase160) ───
do $t$
declare
  v uuid := gen_random_uuid(); a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); -- Verfasser, Bekennende, Betrachter
  pubc uuid; privc uuid; offc uuid; kop uuid; n int; x text;
  bad text := '';
begin
  perform set_config('lock_timeout','3s',true);
  begin
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-'||u||'@example.invalid', '{"full_name":"SecTest"}'::jsonb, now(), now(), now() from unnest(array[v,a,b]) u;
    insert into profiles(id, username, full_name) select u, 'sectest_'||left(replace(u::text,'-',''),12), 'SecTest' from unnest(array[v,a,b]) u on conflict (id) do nothing;
    insert into creeds(user_id,title,visibility,audio_path,audio_duration) values (null,'SecTest offiziell','public','/audio/sectest.mp3',5) returning id into offc;

    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    insert into creeds(user_id,title,visibility) values (v,'offen','public') returning id into pubc;
    insert into creeds(user_id,title,visibility) values (v,'geheim','private') returning id into privc;

    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    begin insert into creed_pins(user_id,creed_id) values (a,pubc); exception when others then bad:=bad||'FUNKTION Anpinnen ('||sqlerrm||'); '; end;
    begin insert into creed_pins(user_id,creed_id) values (a,privc); bad:=bad||'46a fremdes privates Bekenntnis angepinnt; '; exception when insufficient_privilege then null; end;
    begin insert into creed_pins(user_id,creed_id) values (b,pubc); bad:=bad||'46b fuer andere angepinnt; '; exception when insufficient_privilege then null; end;
    select adoption_count into n from creeds where id=pubc; if n<>1 then bad:=bad||'FUNKTION Zaehler nach Anpinnen='||n||'; '; end if;
    insert into creeds(user_id,title,visibility,source_creed_id) values (a,'Kopie','private',offc) returning audio_path into x;
    if x is distinct from '/audio/sectest.mp3' then bad:=bad||'FUNKTION Kopie ohne Audio; '; end if;

    insert into creed_confessions(user_id,creed_id,count,last_confessed_at) values (a,pubc,1,now());
    perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true);
    select count(*) into n from creed_pins; if n>0 then bad:=bad||'46c fremde Pins sichtbar; '; end if;
    select count(*) into n from creed_confessions where creed_id=pubc; if n>0 then bad:=bad||'47a Bekennen ohne Zustimmung sichtbar; '; end if;

    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    insert into creed_confessions(user_id,creed_id,show_public) values (a,pubc,true) on conflict (user_id,creed_id) do update set show_public=excluded.show_public;
    insert into creed_confessions(user_id,creed_id,count,show_public) values (a,privc,1,true);
    perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true);
    select count(*) into n from creed_confessions where creed_id=pubc and user_id=a; if n<>1 then bad:=bad||'FUNKTION freigegebenes Bekennen unsichtbar; '; end if;
    select count(*) into n from creed_confessions where creed_id=privc; if n>0 then bad:=bad||'48 Bekennen zu privatem Bekenntnis sichtbar; '; end if;
    update creed_confessions set show_public=false, count=99 where user_id=a; get diagnostics n = row_count; if n>0 then bad:=bad||'47b fremdes Bekennen geaendert; '; end if;
    select count(*) into n from creed_confession_logs where user_id=a; if n>0 then bad:=bad||'47c fremder Verlauf sichtbar; '; end if;

    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    update creed_confessions set count=0 where user_id=a and creed_id=pubc;
    perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true);
    select count(*) into n from creed_confessions where creed_id=pubc; if n>0 then bad:=bad||'49 zurueckgenommenes Bekennen sichtbar; '; end if;

    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    update creed_confessions set count=1 where user_id=a and creed_id=pubc;
    select count(*) into n from creed_confessions where creed_id=pubc; if n<>1 then bad:=bad||'FUNKTION eigenes Bekennen unsichtbar; '; end if;
    insert into user_blocks(blocker_id,blocked_id) values (a,b);
    perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true);
    select count(*) into n from creed_confessions where user_id=a; if n>0 then bad:=bad||'50 blockiert und trotzdem sichtbar; '; end if;

    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    delete from creed_pins where user_id=a and creed_id=pubc;
    perform set_config('role','postgres',true);
    select adoption_count into n from creeds where id=pubc; if n<>0 then bad:=bad||'FUNKTION Zaehler nach Loesen='||n||'; '; end if;
    raise exception 'SECTEST_ROLLBACK';
  exception when others then
    if sqlerrm <> 'SECTEST_ROLLBACK' then bad := bad||'ABBRUCH '||sqlstate||' '||sqlerrm||'; '; end if;
  end;
  if bad <> '' then raise exception 'SECURITY-TEST 2 (Teil 6): %', bad; end if;
end $t$;

-- ─── Teil 7 (51–55): Widget-Schlüssel (phase161) ───
do $t$
declare
  v uuid := gen_random_uuid(); a uuid := gen_random_uuid(); f uuid := gen_random_uuid(); -- Verfasser, fremde Person, Geschwister von v
  tv text; ta text; tf text; t2 text; k text; j jsonb; n int; mp uuid; pe uuid; cr uuid;
  bad text := '';
begin
  perform set_config('lock_timeout','3s',true);
  begin
    insert into auth.users(id, instance_id, aud, role, email, encrypted_password, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-'||u||'@example.invalid', 'alt', '{"full_name":"SecTest"}'::jsonb, now(), now(), now() from unnest(array[v,a,f]) u;
    insert into profiles(id, username, full_name) select u, 'sectest_'||left(replace(u::text,'-',''),12), 'SecTest' from unnest(array[v,a,f]) u on conflict (id) do nothing;
    insert into friendships(requester_id,addressee_id,status) values (v,f,'accepted');

    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    insert into personal_prayer_requests(owner_id,title,visibility) values (v,'wt-offen','public'),(v,'wt-sib','siblings'),(v,'wt-privat','private');
    insert into oikos_maps(user_id,name,visibility) values (v,'M','private') returning id into mp;
    insert into oikos_people(map_id,user_id,name) values (mp,v,'wt-person') returning id into pe;
    insert into prayer_requests(person_id,owner_id,title,is_public) values (pe,v,'wt-oikos',false);
    insert into creeds(user_id,title,visibility) values (v,'wt-bekenntnis','private') returning id into cr;
    insert into creed_lines(creed_id,body,order_index) values (cr,'§ wt-kopf',0),(cr,'wt-zeile',1);
    tv := create_widget_token('ios');
    perform set_config('request.jwt.claims', json_build_object('sub',f,'role','authenticated')::text, true); tf := create_widget_token('android');
    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true); ta := create_widget_token('ios');
    -- 51 Schlüssel-Tabelle und interne Funktionen sind zu
    begin perform 1 from widget_tokens; bad:=bad||'51a Schluessel lesbar; '; exception when insufficient_privilege then null; end;
    begin perform _widget_user(tv); bad:=bad||'51b interne Funktion offen; '; exception when insufficient_privilege then null; end;
    begin update widget_tokens set user_id=v; bad:=bad||'51c Schluessel aenderbar; '; exception when insufficient_privilege then null; end;

    -- 52 ohne Session: nur mit gültigem Schlüssel, keinen neuen anlegen
    perform set_config('role','anon',true); perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    begin perform create_widget_token('ios'); bad:=bad||'52a anonym Schluessel angelegt; '; exception when insufficient_privilege then null; end;
    foreach k in array array['ping','prayers','creeds','streak','people','verse','question','next'] loop
      if get_widget_data(repeat('0',64),k) is not null or get_widget_data(null,k) is not null then bad:=bad||'52b Daten ohne Schluessel ('||k||'); '; end if;
      if get_widget_data(ta,k) is null then bad:=bad||'FUNKTION leeres Konto '||k||'; '; end if;
      j := get_widget_data(tv,k); if j is null then bad:=bad||'FUNKTION '||k||'; '; end if;
    end loop;

    -- 53 Sichtbarkeit
    j := get_widget_data(ta,'prayers','all');
    if j::text not like '%wt-offen%' then bad:=bad||'FUNKTION oeffentliches Anliegen fehlt; '; end if;
    if j::text ~ 'wt-(sib|privat|oikos)' then bad:=bad||'53a Fremde sehen Anliegen; '; end if;
    foreach k in array array['people','creeds','next','streak'] loop
      if get_widget_data(ta,k)::text like '%wt-%' then bad:=bad||'53b fremde Daten in '||k||'; '; end if;
    end loop;
    j := get_widget_data(tf,'prayers','siblings');
    if j::text not like '%wt-sib%' then bad:=bad||'FUNKTION Geschwister-Anliegen fehlt; '; end if;
    if j::text ~ 'wt-(privat|oikos)' then bad:=bad||'53c Geschwister sehen Privates; '; end if;
    if get_widget_data(tv,'prayers','oikos')::text not like '%wt-oikos%' then bad:=bad||'FUNKTION eigenes Oikos-Anliegen fehlt; '; end if;
    if get_widget_data(tv,'prayers','all')::text like '%wt-offen%' then bad:=bad||'FUNKTION eigenes Anliegen unter alle; '; end if;
    j := get_widget_data(tv,'creeds','mine');
    if jsonb_array_length(j->'items') <> 1 or j->'items'->0->>'name' <> 'wt-kopf' then bad:=bad||'FUNKTION Bekenntnis '||(j->'items')::text||'; '; end if;
    if jsonb_array_length(get_widget_data(ta,'creeds','mine')->'items') < 5 then bad:=bad||'FUNKTION offizielles Bekenntnis als Ersatz fehlt; '; end if;
    if get_widget_data(tv,'people')::text not like '%wt-person%' then bad:=bad||'FUNKTION Person fehlt; '; end if;
    perform set_config('role','postgres',true); insert into user_blocks(blocker_id,blocked_id) values (v,a); perform set_config('role','anon',true);
    if get_widget_data(ta,'prayers','all')::text like '%wt-%' then bad:=bad||'53d blockiert und trotzdem sichtbar; '; end if;

    -- 54 Abmelden, neues Passwort, Sperre und langes Nichtnutzen machen den Schlüssel ungültig
    perform revoke_widget_token(tf); if get_widget_data(tf,'ping') is not null then bad:=bad||'54a nach Abmelden gueltig; '; end if;
    perform set_config('role','postgres',true); update auth.users set encrypted_password='neu' where id=v; perform set_config('role','anon',true);
    if get_widget_data(tv,'ping') is not null then bad:=bad||'54b nach neuem Passwort gueltig; '; end if;
    perform set_config('role','postgres',true); insert into user_bans(user_id,banned_by) values (a,v); perform set_config('role','anon',true);
    if get_widget_data(ta,'ping') is not null then bad:=bad||'54c gesperrt und gueltig; '; end if;

    -- 55 höchstens 10 Geräte je Konto
    perform set_config('role','authenticated',true); perform set_config('request.jwt.claims', json_build_object('sub',f,'role','authenticated')::text, true);
    for n in 1..14 loop t2 := create_widget_token('ios'); end loop;
    if get_widget_data(t2,'ping') is null then bad:=bad||'FUNKTION neuer Schluessel ungueltig; '; end if;
    perform set_config('role','postgres',true);
    select count(*) into n from widget_tokens where user_id=f; if n > 10 then bad:=bad||'55 zu viele Schluessel '||n||'; '; end if;
    update widget_tokens set last_used_at = now() - interval '181 days' where user_id=f;
    if get_widget_data(t2,'ping') is not null then bad:=bad||'54d nach 180 Tagen gueltig; '; end if;
    raise exception 'SECTEST_ROLLBACK';
  exception when others then
    if sqlerrm <> 'SECTEST_ROLLBACK' then bad := bad||'ABBRUCH '||sqlstate||' '||sqlerrm||'; '; end if;
  end;
  if bad <> '' then raise exception 'SECURITY-TEST 2 (Teil 7): %', bad; end if;
end $t$;

-- ─── Teil 8 (56–60): Gemeinde im Profil mit Community verknüpfen (phase162) ───
do $t$
declare
  v uuid := gen_random_uuid(); m uuid := gen_random_uuid(); f uuid := gen_random_uuid(); -- Profil, Mitglied, Fremde
  cpub uuid; cpriv uuid; cfremd uuid; creg uuid; n int; x text;
  bad text := '';
begin
  perform set_config('lock_timeout','3s',true);
  begin
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-'||u||'@example.invalid', '{"full_name":"SecTest"}'::jsonb, now(), now(), now() from unnest(array[v,m,f]) u;
    insert into profiles(id, username, full_name) select u, 'sectest_'||left(replace(u::text,'-',''),12), 'SecTest' from unnest(array[v,m,f]) u on conflict (id) do nothing;
    insert into communities(name,created_by,is_public) values ('Offene Gemeinde',m,true) returning id into cpub;
    insert into communities(name,created_by,is_public) values ('Geheime Gemeinde',m,false) returning id into cpriv;
    insert into communities(name,created_by,is_public) values ('Fremde Gemeinde',f,true) returning id into cfremd;
    insert into communities(name,created_by,is_public,region_key) values ('SecTest-Land',m,true,'country:'||left(v::text,8)) returning id into creg;
    insert into community_members(community_id,user_id,role) values (cpub,v,'member'),(cpriv,v,'member'),(cpriv,m,'member'),(creg,v,'member');

    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    -- 56 nur eigene Communities, Tabelle ist zu
    begin perform set_my_church_community(cfremd); bad:=bad||'56a fremde Community verknuepft; '; exception when insufficient_privilege then null; end;
    begin perform set_my_church_community(creg); bad:=bad||'56b Regions-Gruppe verknuepft; '; exception when insufficient_privilege then null; end;
    begin perform 1 from profile_church_links; bad:=bad||'56c Tabelle lesbar; '; exception when insufficient_privilege then null; end;
    begin insert into profile_church_links(user_id,community_id,church_name) values (m,cpub,'x'); bad:=bad||'56d Tabelle beschreibbar; '; exception when insufficient_privilege then null; end;

    -- 57 öffentliche Community: alle sehen sie, bis der Text im Profil geändert wird (ältere App)
    update profiles set church_name='Offene Gemeinde', show_church=true where id=v; perform set_my_church_community(cpub);
    select name into x from get_church_community(v); if x is distinct from 'Offene Gemeinde' then bad:=bad||'FUNKTION eigene Verknuepfung; '; end if;
    perform set_config('request.jwt.claims', json_build_object('sub',f,'role','authenticated')::text, true);
    select count(*) into n from get_church_community(v) g where g.id=cpub; if n<>1 then bad:=bad||'FUNKTION Verknuepfung fuer andere; '; end if;
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    update profiles set church_name='Andere Gemeinde' where id=v;
    select count(*) into n from get_church_community(v); if n>0 then bad:=bad||'57 Verknuepfung passt nicht zum Text; '; end if;

    -- 58 private Community: nur Mitglieder
    update profiles set church_name='Geheime Gemeinde' where id=v; perform set_my_church_community(cpriv);
    perform set_config('request.jwt.claims', json_build_object('sub',m,'role','authenticated')::text, true);
    select count(*) into n from get_church_community(v); if n<>1 then bad:=bad||'FUNKTION private Community fuer Mitglied; '; end if;
    perform set_config('request.jwt.claims', json_build_object('sub',f,'role','authenticated')::text, true);
    select count(*) into n from get_church_community(v); if n>0 then bad:=bad||'58 private Community fuer Fremde sichtbar; '; end if;

    -- 59 „Öffentlich anzeigen“ aus: nur noch selbst sichtbar, beim Einblenden wieder da
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    update profiles set church_name='Offene Gemeinde' where id=v; perform set_my_church_community(cpub);
    update profiles set show_church=false where id=v;
    select count(*) into n from get_church_community(v); if n<>1 then bad:=bad||'FUNKTION ausgeblendet, eigene Ansicht; '; end if;
    perform set_my_church_community(cpub);
    perform set_config('request.jwt.claims', json_build_object('sub',f,'role','authenticated')::text, true);
    select count(*) into n from get_church_community(v); if n>0 then bad:=bad||'59 ausgeblendet und trotzdem sichtbar; '; end if;
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    update profiles set show_church=true where id=v;
    perform set_config('request.jwt.claims', json_build_object('sub',f,'role','authenticated')::text, true);
    select count(*) into n from get_church_community(v); if n<>1 then bad:=bad||'FUNKTION wieder eingeblendet; '; end if;

    -- 60 blockiert, ausgetreten, gelöst
    insert into user_blocks(blocker_id,blocked_id) values (f,v);
    select count(*) into n from get_church_community(v); if n>0 then bad:=bad||'60a blockiert und trotzdem sichtbar; '; end if;
    perform set_config('request.jwt.claims', json_build_object('sub',m,'role','authenticated')::text, true);
    select count(*) into n from get_church_community(v); if n<>1 then bad:=bad||'FUNKTION nach Blockieren fuer andere; '; end if;
    perform set_config('role','postgres',true); update community_members set user_id=f where community_id=cpub and user_id=v; perform set_config('role','authenticated',true);
    select count(*) into n from get_church_community(v); if n>0 then bad:=bad||'60b ausgetreten und trotzdem verknuepft; '; end if;
    perform set_config('role','postgres',true); update community_members set user_id=v where community_id=cpub and user_id=f; perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    perform set_my_church_community(null);
    select count(*) into n from get_church_community(v); if n>0 then bad:=bad||'60c geloest und trotzdem verknuepft; '; end if;
    raise exception 'SECTEST_ROLLBACK';
  exception when others then
    if sqlerrm <> 'SECTEST_ROLLBACK' then bad := bad||'ABBRUCH '||sqlstate||' '||sqlerrm||'; '; end if;
  end;
  if bad <> '' then raise exception 'SECURITY-TEST 2 (Teil 8): %', bad; end if;
end $t$;

-- ─── Teil 9: Eigene Gebetsnotizen (phase164) ───
do $t$
declare
  a uuid := gen_random_uuid(); v uuid := gen_random_uuid(); -- Angreifer, Opfer (schreibt Gebet und Notiz)
  pub uuid; priv uuid; n int; x text; nid uuid; bad text := '';
begin
  perform set_config('lock_timeout','3s',true);
  begin
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-'||u||'@example.invalid', '{"full_name":"SecTest"}'::jsonb, now(), now(), now() from unnest(array[a,v]) u;
    insert into profiles(id, username, full_name) select u, 'sectest_'||left(replace(u::text,'-',''),12), 'SecTest' from unnest(array[a,v]) u on conflict (id) do nothing;

    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    insert into personal_prayer_requests(owner_id,title,visibility) values (v,'offen','public') returning id into pub;
    insert into personal_prayer_requests(owner_id,title,visibility) values (v,'geheim','private') returning id into priv;
    insert into prayer_private_notes(personal_prayer_request_id,text) values (pub,'geheime-notiz') returning id into nid;
    update prayer_private_notes set text='geheime-notiz-2', updated_at=now() where id=nid;
    select text into x from prayer_private_notes where id=nid; if x is distinct from 'geheime-notiz-2' then bad:=bad||'FUNKTION eigene Notiz; '; end if;
    begin insert into prayer_private_notes(personal_prayer_request_id,text) values (pub,'zweite'); bad:=bad||'FUNKTION zwei Notizen je Gebet; '; exception when unique_violation then null; end;

    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    -- 61 fremde Notizen lesen oder ändern
    select count(*) into n from prayer_private_notes; if n>0 then bad:=bad||'61a fremde Notiz lesbar; '; end if;
    update prayer_private_notes set text='gehackt' where id=nid; get diagnostics n = row_count; if n>0 then bad:=bad||'61b fremde Notiz aenderbar; '; end if;
    -- 62 Notiz im Namen anderer
    insert into prayer_private_notes(user_id,personal_prayer_request_id,text) values (v,pub,'untergeschoben') returning id into nid;
    select count(*) into n from prayer_private_notes where id=nid and user_id=a; if n<>1 then bad:=bad||'62 Notiz im Namen anderer; '; end if;
    -- 63 unsichtbares Gebet, Bezug umbiegen
    begin insert into prayer_private_notes(personal_prayer_request_id,text) values (priv,'x'); bad:=bad||'63a Notiz zu unsichtbarem Gebet; '; exception when insufficient_privilege then null; end;
    begin update prayer_private_notes set personal_prayer_request_id=priv where id=nid; bad:=bad||'63b Bezug aenderbar; '; exception when insufficient_privilege then null; end;
    -- 64 ohne Anmeldung
    perform set_config('role','anon',true); perform set_config('request.jwt.claims','{"role":"anon"}',true);
    begin perform 1 from prayer_private_notes; bad:=bad||'64 ohne Anmeldung lesbar; '; exception when insufficient_privilege then null; end;
    raise exception 'SECTEST_ROLLBACK';
  exception when others then
    if sqlerrm <> 'SECTEST_ROLLBACK' then bad := bad||'ABBRUCH '||sqlstate||' '||sqlerrm||'; '; end if;
  end;
  if bad <> '' then raise exception 'SECURITY-TEST 2 (Teil 9): %', bad; end if;
end $t$;

-- ─── Teil 10 (65–70): Herz, Repost, Merken und Antworten bei Gebeten (phase163) ───
do $t$
declare
  v uuid := gen_random_uuid(); m uuid := gen_random_uuid(); f uuid := gen_random_uuid(); -- Ersteller, Kommentierende, Fremde
  pub uuid; pub2 uuid; priv uuid; npriv uuid; npub uuid; nrep uuid; nx uuid; c uuid; n int; b boolean;
  bad text := '';
begin
  perform set_config('lock_timeout','3s',true);
  begin
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-'||u||'@example.invalid', '{"full_name":"SecTest"}'::jsonb, now(), now(), now() from unnest(array[v,m,f]) u;
    insert into profiles(id, username, full_name) select u, 'sectest_'||left(replace(u::text,'-',''),12), 'SecTest' from unnest(array[v,m,f]) u on conflict (id) do nothing;
    insert into personal_prayer_requests(owner_id,title,visibility) values (v,'Offen','public') returning id into pub;
    insert into personal_prayer_requests(owner_id,title,visibility) values (v,'Offen 2','public') returning id into pub2;
    insert into personal_prayer_requests(owner_id,title,visibility) values (v,'Geheim','private') returning id into priv;
    insert into feed_bookmark_collections(user_id,name) values (v,'Sammlung') returning id into c;
    insert into prayer_engagements(user_id,action,request_id) values (v,'like',priv);

    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',m,'role','authenticated')::text, true);
    -- 65 nur sichtbare Gebete, nur im eigenen Namen, nur eigene Sammlungen
    begin insert into prayer_engagements(user_id,action,request_id) values (m,'like',priv); bad:=bad||'65a privates Gebet; '; exception when insufficient_privilege then null; end;
    begin insert into prayer_engagements(user_id,action,request_id) values (f,'like',pub); bad:=bad||'65b fremder Name; '; exception when insufficient_privilege then null; end;
    begin insert into prayer_engagements(user_id,action,request_id,collection_id) values (m,'bookmark',pub,c); bad:=bad||'65c fremde Sammlung; '; exception when insufficient_privilege then null; end;
    select count(*) into n from prayer_engagements where request_id=priv; if n>0 then bad:=bad||'65d Herz an privatem Gebet sichtbar; '; end if;
    insert into prayer_engagements(user_id,action,request_id) values (m,'like',pub),(m,'repost',pub),(m,'bookmark',pub);
    begin update prayer_engagements set request_id=priv where user_id=m and action='like'; bad:=bad||'65e umgehaengt auf privates Gebet; '; exception when insufficient_privilege then null; end;

    -- 66 Gemerktes sieht nur die Person selbst, Herz und Repost alle mit Zugang
    perform set_config('request.jwt.claims', json_build_object('sub',f,'role','authenticated')::text, true);
    select count(*) into n from prayer_engagements where request_id=pub and action='bookmark'; if n>0 then bad:=bad||'66 Gemerktes sichtbar; '; end if;
    select jsonb_array_length(get_prayer_engagement('{}', array[pub,priv])->'engagements') into n; if n<>2 then bad:=bad||'FUNKTION Zahlen '||n||'; '; end if;

    -- 67 Kommentar nur für den Ersteller: auch die Antworten bleiben im Kreis
    perform set_config('request.jwt.claims', json_build_object('sub',m,'role','authenticated')::text, true);
    insert into prayer_notes(request_id,author_id,text,is_public) values (pub,m,'nur fuer dich',false) returning id into npriv;
    insert into prayer_notes(request_id,author_id,text,is_public) values (pub,m,'fuer alle',true) returning id into npub;
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    insert into prayer_notes(request_id,author_id,text,is_public,reply_to_id) values (pub,v,'Danke',true,npriv) returning id, is_public into nrep, b;
    if b then bad:=bad||'67a Antwort oeffentlich; '; end if;
    update prayer_notes set is_public=true where id=nrep;
    perform set_config('request.jwt.claims', json_build_object('sub',m,'role','authenticated')::text, true);
    select count(*) into n from prayer_notes where id=nrep; if n<>1 then bad:=bad||'FUNKTION Antwort fuer Angesprochene; '; end if;
    insert into prayer_notes(request_id,author_id,text,is_public,reply_to_id) values (pub,m,'Gerne',true,nrep);
    perform set_config('request.jwt.claims', json_build_object('sub',f,'role','authenticated')::text, true);
    select count(*) into n from prayer_notes where request_id=pub and is_public is not true; if n>0 then bad:=bad||'67b privates Gespraech sichtbar; '; end if;
    select count(*) into n from prayer_notes where request_id=pub; if n<>1 then bad:=bad||'67c Sichtbar sind '||n||'; '; end if;
    begin insert into prayer_notes(request_id,author_id,text,reply_to_id) values (pub,f,'x',npriv); bad:=bad||'67d Antwort auf unsichtbaren Kommentar; '; exception when insufficient_privilege then null; end;
    begin insert into prayer_engagements(user_id,action,note_id) values (f,'like',npriv); bad:=bad||'67e Herz an unsichtbarem Kommentar; '; exception when insufficient_privilege then null; end;

    -- 68 Antworten gehören zum selben Gebet und lassen sich nicht umhängen
    begin insert into prayer_notes(request_id,author_id,text,reply_to_id) values (pub2,f,'x',npub); bad:=bad||'68a anderes Gebet; '; exception when insufficient_privilege then null; end;
    insert into prayer_notes(request_id,author_id,text,is_public,reply_to_id) values (pub,f,'Antwort',true,npub) returning id into nx;
    insert into prayer_engagements(user_id,action,note_id) values (f,'like',npub);
    update prayer_notes set request_id=pub2, reply_to_id=null where id=nx;
    select count(*) into n from prayer_notes where id=nx and request_id=pub and reply_to_id=npub; if n<>1 then bad:=bad||'68b umgehaengt; '; end if;

    -- 69 blockiert: nichts mehr voneinander, auch keine Antwort
    insert into user_blocks(blocker_id,blocked_id) values (f,m);
    select count(*) into n from prayer_engagements where user_id=m; if n>0 then bad:=bad||'69a blockiert und sichtbar; '; end if;
    begin insert into prayer_notes(request_id,author_id,text,reply_to_id) values (pub,f,'x',npub); bad:=bad||'69b Antwort trotz Blockieren; '; exception when insufficient_privilege then null; end;

    -- 70 Benachrichtigung: Ersteller für Herz, Angesprochene für die Antwort; Gesperrte können nichts
    perform set_config('role','postgres',true);
    select count(*) into n from notifications where user_id=v and type='post_reaction' and data->>'url'='/prayer/'||pub; if n<>1 then bad:=bad||'FUNKTION Hinweis Herz '||n||'; '; end if;
    select count(*) into n from notifications where user_id=m and type='prayer_comment'; if n<2 then bad:=bad||'FUNKTION Hinweis Antwort '||n||'; '; end if;
    insert into user_bans(user_id,banned_by) values (m,v);
    perform set_config('role','authenticated',true); perform set_config('request.jwt.claims', json_build_object('sub',m,'role','authenticated')::text, true);
    begin insert into prayer_engagements(user_id,action,request_id) values (m,'like',pub2); bad:=bad||'70 gesperrt und aktiv; '; exception when insufficient_privilege then null; end;
    raise exception 'SECTEST_ROLLBACK';
  exception when others then
    if sqlerrm <> 'SECTEST_ROLLBACK' then bad := bad||'ABBRUCH '||sqlstate||' '||sqlerrm||'; '; end if;
  end;
  if bad <> '' then raise exception 'SECURITY-TEST 2 (Teil 10): %', bad; end if;
end $t$;

-- ─── Teil 11 (71–74): Eingesprochene Gebete in der Oikos Map (phase165) ───
do $t$
declare
  a uuid := gen_random_uuid(); v uuid := gen_random_uuid(); -- Angreifer, Opfer (spricht ein Gebet für eine Person ein)
  mv uuid; ma uuid; pv uuid; pv2 uuid; pa uuid; rq uuid; n int; vid uuid; x text; bad text := '';
begin
  perform set_config('lock_timeout','3s',true);
  begin
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-'||u||'@example.invalid', '{"full_name":"SecTest"}'::jsonb, now(), now(), now() from unnest(array[a,v]) u;
    insert into profiles(id, username, full_name) select u, 'sectest_'||left(replace(u::text,'-',''),12), 'SecTest' from unnest(array[a,v]) u on conflict (id) do nothing;

    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    insert into oikos_maps(user_id,name,visibility) values (v,'Offen','public') returning id into mv;
    insert into oikos_people(map_id,user_id,name) values (mv,v,'P') returning id into pv;
    insert into oikos_people(map_id,user_id,name) values (mv,v,'P2') returning id into pv2;
    insert into prayer_requests(person_id,owner_id,title,is_public) values (pv,v,'offen',true) returning id into rq;
    insert into oikos_voice_prayers(person_id,prayer_request_id,title,audio_path,duration) values (pv,rq,'offen',v||'/oikos-prayers/1.webm',12) returning id into vid;
    select count(*) into n from oikos_voice_prayers where id=vid and user_id=v and created_at > now() - interval '1 minute'; if n<>1 then bad:=bad||'FUNKTION eigene Aufnahme; '; end if;
    begin insert into oikos_voice_prayers(person_id,prayer_request_id,audio_path,duration) values (pv2,rq,v||'/oikos-prayers/2.webm',12); bad:=bad||'FUNKTION Anliegen einer anderen Person; '; exception when insufficient_privilege then null; end;

    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    -- 71 fremde Aufnahme lesen oder ändern, auch bei öffentlicher Map
    select count(*) into n from oikos_people where id=pv; if n<>1 then bad:=bad||'FUNKTION Person der offenen Map; '; end if;
    select count(*) into n from oikos_voice_prayers; if n>0 then bad:=bad||'71a fremde Aufnahme lesbar; '; end if;
    begin update oikos_voice_prayers set title='x' where id=vid; bad:=bad||'71b aenderbar; '; exception when insufficient_privilege then null; end;
    -- 72 Aufnahme an eine fremde Person hängen
    begin insert into oikos_voice_prayers(person_id,audio_path,duration) values (pv,a||'/oikos-prayers/1.webm',5); bad:=bad||'72 Aufnahme an fremder Person; '; exception when insufficient_privilege then null; end;
    -- 73 im Namen anderer oder mit fremder Datei
    insert into oikos_maps(user_id,name,visibility) values (a,'Meine','private') returning id into ma;
    insert into oikos_people(map_id,user_id,name) values (ma,a,'Q') returning id into pa;
    begin insert into oikos_voice_prayers(person_id,audio_path,duration) values (pa,v||'/oikos-prayers/1.webm',5); bad:=bad||'73a fremde Datei; '; exception when check_violation then null; end;
    insert into oikos_voice_prayers(user_id,person_id,audio_path,duration) values (v,pa,a||'/oikos-prayers/1.webm',5) returning id into vid;
    select count(*) into n from oikos_voice_prayers where id=vid and user_id=a; if n<>1 then bad:=bad||'73b im Namen anderer; '; end if;
    -- 74 ohne Anmeldung, gesperrt
    perform set_config('role','anon',true); perform set_config('request.jwt.claims','{"role":"anon"}',true);
    begin perform 1 from oikos_voice_prayers; bad:=bad||'74a ohne Anmeldung lesbar; '; exception when insufficient_privilege then null; end;
    perform set_config('role','postgres',true); insert into user_bans(user_id,banned_by) values (a,v);
    perform set_config('role','authenticated',true); perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    begin insert into oikos_voice_prayers(person_id,audio_path,duration) values (pa,a||'/oikos-prayers/2.webm',5); bad:=bad||'74b gesperrt und aktiv; '; exception when insufficient_privilege then null; end;
    raise exception 'SECTEST_ROLLBACK';
  exception when others then
    if sqlerrm <> 'SECTEST_ROLLBACK' then bad := bad||'ABBRUCH '||sqlstate||' '||sqlerrm||'; '; end if;
  end;
  if bad <> '' then raise exception 'SECURITY-TEST 2 (Teil 11): %', bad; end if;
end $t$;
-- ─── Teil 12 (75–79): Eigene Aufnahmen von Bekenntnissen (phase166) ───
do $t$
declare
  a uuid := gen_random_uuid(); v uuid := gen_random_uuid(); -- Angreifer, Opfer (nimmt auf)
  pub uuid; priv uuid; r uuid; n int; bad text := '';
begin
  perform set_config('lock_timeout','3s',true);
  begin
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-'||u||'@example.invalid', '{"full_name":"SecTest"}'::jsonb, now(), now(), now() from unnest(array[a,v]) u;
    insert into profiles(id, username, full_name) select u, 'sectest_'||left(replace(u::text,'-',''),12), 'SecTest' from unnest(array[a,v]) u on conflict (id) do nothing;

    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    insert into creeds(user_id,title,visibility) values (v,'offen','public') returning id into pub;
    insert into creeds(user_id,title,visibility) values (v,'geheim','private') returning id into priv;
    insert into storage.objects(bucket_id,name,owner_id) values ('creed-voices', v||'/'||pub||'/1.webm', v::text);
    insert into creed_voice_recordings(creed_id,audio_path,duration,cues) values (pub, v||'/'||pub||'/1.webm', 12.5, '[[0.4,"Ich bin geliebt"]]') returning id into r;
    update creed_voice_recordings set audio_path=v||'/'||pub||'/2.webm', duration=13, cues='[]' where id=r; get diagnostics n = row_count; if n<>1 then bad:=bad||'FUNKTION neu aufnehmen; '; end if;
    select count(*) into n from storage.objects where bucket_id='creed-voices'; if n<>1 then bad:=bad||'FUNKTION eigene Datei; '; end if;
    begin insert into creed_voice_recordings(creed_id,audio_path,duration) values (pub, v||'/'||pub||'/3.webm', 5); bad:=bad||'FUNKTION zwei Aufnahmen je Bekenntnis; '; exception when unique_violation then null; end;

    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    -- 75 fremde Aufnahme lesen, ändern, Datei abrufen
    select count(*) into n from creed_voice_recordings; if n>0 then bad:=bad||'75a fremde Aufnahme lesbar; '; end if;
    update creed_voice_recordings set cues='[1]' where id=r; get diagnostics n = row_count; if n>0 then bad:=bad||'75b fremde Aufnahme aenderbar; '; end if;
    select count(*) into n from storage.objects where bucket_id='creed-voices'; if n>0 then bad:=bad||'75c fremde Datei abrufbar; '; end if;
    begin insert into storage.objects(bucket_id,name,owner_id) values ('creed-voices', v||'/'||pub||'/9.webm', a::text); bad:=bad||'75d Datei in fremdem Ordner; '; exception when insufficient_privilege then null; end;
    -- 76 im Namen anderer, auf fremde Datei zeigen
    begin insert into creed_voice_recordings(user_id,creed_id,audio_path,duration) values (v,pub, v||'/'||pub||'/2.webm', 5); bad:=bad||'76 fremde Datei verknuepft; '; exception when check_violation or unique_violation then null; end;
    -- 77 zu einem Bekenntnis, das man nicht sehen darf
    begin insert into creed_voice_recordings(creed_id,audio_path,duration) values (priv, a||'/'||priv||'/1.webm', 5); bad:=bad||'77 Aufnahme zu geheimem Bekenntnis; '; exception when insufficient_privilege then null; end;
    -- 78 Bezug umbiegen
    insert into creed_voice_recordings(creed_id,audio_path,duration) values (pub, a||'/'||pub||'/1.webm', 5) returning id into r;
    begin update creed_voice_recordings set creed_id=priv where id=r; bad:=bad||'78 Bezug aenderbar; '; exception when insufficient_privilege then null; end;
    -- 79 ohne Anmeldung
    perform set_config('role','anon',true); perform set_config('request.jwt.claims','{"role":"anon"}',true);
    begin perform 1 from creed_voice_recordings; bad:=bad||'79a ohne Anmeldung lesbar; '; exception when insufficient_privilege then null; end;
    select count(*) into n from storage.objects where bucket_id='creed-voices'; if n>0 then bad:=bad||'79b Datei ohne Anmeldung; '; end if;
    raise exception 'SECTEST_ROLLBACK';
  exception when others then
    if sqlerrm <> 'SECTEST_ROLLBACK' then bad := bad||'ABBRUCH '||sqlstate||' '||sqlerrm||'; '; end if;
  end;
  if bad <> '' then raise exception 'SECURITY-TEST 2 (Teil 12): %', bad; end if;
end $t$;
