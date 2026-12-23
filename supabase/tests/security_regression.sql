-- Sicherheits-Regressionstest (phase145). Beliebig oft ausführbar, auch live:
-- legt Wegwerf-Nutzer an, spielt Angriffe + normale Abläufe durch und rollt ALLES zurück.
-- Kein Fehler = bestanden. Bei Problemen: „SECURITY-TEST: …“ mit den betroffenen Punkten.
do $t$
declare
  a uuid := gen_random_uuid(); v uuid := gen_random_uuid(); w uuid := gen_random_uuid(); -- Angreifer, Opfer, Freund
  c uuid; creq uuid; dm uuid; dm2 uuid; act uuid; act2 uuid; apub uuid; asib uuid; m uuid; q uuid; ppub uuid; psib uuid; conv uuid; fid uuid;
  bad text := ''; n int; x text;
begin
  begin
    insert into auth.users(id, instance_id, aud, role, email, raw_user_meta_data, email_confirmed_at, created_at, updated_at)
    select u, '00000000-0000-0000-0000-000000000000','authenticated','authenticated','sectest-'||u||'@example.invalid', '{"full_name":"SecTest"}'::jsonb, now(), now(), now() from unnest(array[a,v,w]) u;
    insert into profiles(id, username, full_name) select u, 'sectest_'||left(replace(u::text,'-',''),12), 'SecTest' from unnest(array[a,v,w]) u on conflict (id) do nothing;
    update profiles set address_street='Geheimstr. 1', latitude=1, longitude=1, birthday='2000-01-01' where id = v;
    insert into notification_preferences(user_id, target_user_id, notify_feed_posts) values (a, v, true), (w, v, true);

    -- Opfer: normale Abläufe
    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    c := (create_community('SecTest','x','ZZSECT1',true)->>'id')::uuid;
    creq := (create_community('SecTest2','x','ZZSECT2',true)->>'id')::uuid;
    update communities set join_mode='request', name='SecTest2b', region_key='country:ZZ' where id=creq;
    select name||coalesce(region_key,'') into x from communities where id=creq; if x is distinct from 'SecTest2b' then bad:=bad||'Community bearbeiten/region_key; '; end if;
    insert into friendships(requester_id, addressee_id) values (v, w) returning id into fid;
    dm := start_direct_chat(w);
    insert into messages(conversation_id,sender_id,type,text) values (dm,v,'text','geheim') returning id into m;
    update messages set text='geheim2', is_pinned=true where id=m; select text||is_pinned into x from messages where id=m; if x is distinct from 'geheim2true' then bad:=bad||'eigene Nachricht bearbeiten; '; end if;
    insert into conversation_members(conversation_id,user_id,last_read_at) values (dm,v,'2030-01-01') on conflict (conversation_id,user_id) do update set last_read_at=excluded.last_read_at, conversation_id=excluded.conversation_id, user_id=excluded.user_id;
    select count(*) into n from conversation_members where conversation_id=dm and user_id=v and last_read_at='2030-01-01'; if n<>1 then bad:=bad||'last_read_at; '; end if;
    insert into world_map_activities(author_id,title,activity_type,latitude,longitude,visibility_mode,is_public,expires_at) values (v,'Privat','other',1,1,'specific',false,now()+interval '1 day') returning id into act;
    insert into world_map_activities(author_id,title,activity_type,latitude,longitude,visibility_mode,is_public,expires_at) values (v,'Pub','other',1,1,'public',true,now()+interval '1 day') returning id into apub;
    insert into world_map_activities(author_id,title,activity_type,latitude,longitude,visibility_mode,is_public,expires_at) values (v,'Sib','other',1,1,'siblings',false,now()+interval '1 day') returning id into asib;
    perform join_activity(act); conv := join_activity(apub); perform join_activity(asib);
    if join_activity_chat(apub) is distinct from conv then bad:=bad||'Event-Chat instabil; '; end if;
    update profiles set bio='hallo', address_street='Neu 2' where id=v; select bio||address_street into x from get_my_profile(); if x is distinct from 'halloNeu 2' then bad:=bad||'eigenes Profil; '; end if;
    insert into community_documents(id,community_id,title,kind,storage_path,created_by) values (a,c,'x','file',c||'/'||a||'/ok.docx',v);
    delete from community_documents where id=a;

    -- Freund nimmt an
    perform set_config('request.jwt.claims', json_build_object('sub',w,'role','authenticated')::text, true);
    update friendships set status='accepted' where id=fid; select status into x from friendships where id=fid; if x<>'accepted' then bad:=bad||'Anfrage annehmen; '; end if;
    select count(*) into n from messages where conversation_id=dm; if n<>1 then bad:=bad||'DM lesen (Empfaenger); '; end if;
    perform join_activity(asib);
    insert into community_members(community_id,user_id,role) values (c,w,'member');

    perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true);
    update community_members set role='admin' where community_id=c and user_id=w; select role into x from community_members where community_id=c and user_id=w; if x<>'admin' then bad:=bad||'Rolle aendern; '; end if;
    update community_members set role='member' where community_id=c and user_id=w;
    insert into feed_posts(author_id,type,body,visibility_mode,is_public) values (v,'text','pub','public',true) returning id into ppub;
    insert into feed_posts(author_id,type,body,visibility_mode,is_public) values (v,'text','sib','siblings',false) returning id into psib;
    insert into feed_comments(post_id,author_id,body) values (ppub,v,'c1'),(psib,v,'c2');
    insert into feed_reactions(post_id,user_id,type) values (ppub,v,'heart'),(psib,v,'heart');

    -- ─── Angriffe ───
    perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
    begin insert into community_members(community_id,user_id,role) values (c,a,'admin'); bad:=bad||'ANGRIFF 1 selbst Admin; '; exception when insufficient_privilege then null; end;
    insert into community_members(community_id,user_id,role) values (c,a,'member');
    begin perform join_community_by_code('ZZSECT2'); bad:=bad||'ANGRIFF 1b Code umgeht Anfrage; '; exception when raise_exception then null; end;
    begin insert into friendships(requester_id,addressee_id,status) values (a,v,'accepted'); bad:=bad||'ANGRIFF 2a Freundschaft erzwingen; '; exception when insufficient_privilege then null; end;
    insert into friendships(requester_id,addressee_id) values (a,v); update friendships set status='accepted' where requester_id=a;
    select status into x from friendships where requester_id=a; if x<>'pending' then bad:=bad||'ANGRIFF 2b selbst annehmen; '; end if;
    dm2 := start_direct_chat(w); update conversation_members set conversation_id=dm where user_id=a and conversation_id=dm2;
    select count(*) into n from messages where conversation_id=dm; if n>0 then bad:=bad||'ANGRIFF 3 fremde DM; '; end if;
    insert into world_map_activities(author_id,title,activity_type,latitude,longitude,visibility_mode,is_public,expires_at,conversation_id) values (a,'T','other',1,1,'specific',false,now()+interval '1 day',dm) returning id into act2;
    if join_activity(act2)=dm then bad:=bad||'ANGRIFF 4a Event-Chat; '; end if;
    update world_map_activities set conversation_id=dm where id=act2; if join_activity(act2)=dm then bad:=bad||'ANGRIFF 4b Event-Chat; '; end if;
    select count(*) into n from activity_participants where activity_id in (act,asib); if n>0 then bad:=bad||'ANGRIFF 5a Teilnehmer; '; end if;
    begin perform join_activity(act); bad:=bad||'ANGRIFF 5b; '; exception when raise_exception then null; end;
    begin perform join_activity_chat(asib); bad:=bad||'ANGRIFF 5c; '; exception when raise_exception then null; end;
    begin insert into activity_participants(activity_id,user_id) values (act,a); bad:=bad||'ANGRIFF 5d; '; exception when insufficient_privilege then null; end;
    select count(*) into n from activity_participants where activity_id=apub; if n<>1 then bad:=bad||'Teilnehmer oeffentliches Event; '; end if;
    if join_activity(apub) is distinct from conv then bad:=bad||'oeffentlichem Event beitreten; '; end if;
    foreach x in array array['address_street','latitude','birthday','youversion_email','push_subscription','city_lat'] loop
      begin execute format('select %I::text from profiles where id=$1', x) using v; bad:=bad||'ANGRIFF 6 '||x||'; '; exception when insufficient_privilege then null; end;
    end loop;
    select count(username) into n from profiles where id=v; if n<>1 then bad:=bad||'oeffentliches Profil; '; end if;
    begin insert into community_documents(id,community_id,title,kind,storage_path,created_by) values (gen_random_uuid(),c,'x','file','fremd/fremd/geheim.docx',a); bad:=bad||'ANGRIFF 8 Dateipfad; '; exception when check_violation then null; end;
    update profiles set youversion_yvp_id='opfer-yv' where id=a; select youversion_yvp_id into x from get_my_profile(); if x is not null then bad:=bad||'ANGRIFF 9 yvp_id; '; end if;
    insert into messages(conversation_id,sender_id,type,text) values (dm2,a,'text','hi') returning id into m; update messages set conversation_id=dm where id=m;
    select count(*) into n from messages where id=m and conversation_id=dm2; if n<>1 then bad:=bad||'ANGRIFF 11 Nachricht verschieben; '; end if;
    select count(*) into n from feed_comments where post_id=psib; if n>0 then bad:=bad||'ANGRIFF 13 Kommentare; '; end if;
    select count(*) into n from feed_reactions where post_id=psib; if n>0 then bad:=bad||'ANGRIFF 13b Reaktionen; '; end if;
    select count(*) into n from feed_comments where post_id=ppub; if n<>1 then bad:=bad||'Kommentare oeffentlich; '; end if;
    insert into feed_posts(author_id,type,body,visibility_mode,is_public,view_count) values (a,'text','y','public',true,500) returning id into q;
    perform set_config('role','postgres',true); update feed_posts set moderation_hidden_at=now() where id=q; perform set_config('role','authenticated',true);
    update feed_posts set moderation_hidden_at=null, view_count=9999, body='neu' where id=q;
    perform set_config('role','postgres',true);
    select (moderation_hidden_at is null)||'/'||view_count||'/'||body into x from feed_posts where id=q; if x<>'false/0/neu' then bad:=bad||'ANGRIFF 12 Moderation '||x||'; '; end if;
    select count(*) into n from notifications where user_id=a and type='feed_post'; if n<>1 then bad:=bad||'ANGRIFF 7 Push-Leck '||n||'; '; end if;
    select count(*) into n from notifications where user_id=w and type='feed_post'; if n<>2 then bad:=bad||'Push an Freund '||n||'; '; end if;

    -- invoker-RPCs laufen mit den neuen Spaltenrechten
    perform set_config('role','authenticated',true);
    begin perform get_feed_page(null,0,20); perform get_prayer_engagement('{}','{}'); perform get_prayer_context('{}',array[c],array[v]);
      perform list_learn_courses('discover',null,5,0,null); perform get_my_profile_bootstrap(true); perform get_world_map_users(); perform get_my_conversations(); perform count(*) from my_prayer_goals;
    exception when others then bad:=bad||'RPC: '||sqlerrm||'; '; end;
    perform set_config('role','anon',true);
    begin perform _display_name(v); bad:=bad||'ANGRIFF 14 anon-RPC; '; exception when insufficient_privilege then null; end;
    begin perform is_username_available('sectest_zz'); exception when others then bad:=bad||'anon is_username_available; '; end;
    perform set_config('role','postgres',true);
    raise exception 'SECTEST_ROLLBACK';
  exception
    when raise_exception then if sqlerrm <> 'SECTEST_ROLLBACK' then bad := bad||'ABBRUCH: '||sqlerrm; end if;
    when others then bad := bad||'ABBRUCH: '||sqlstate||' '||sqlerrm;
  end;
  if bad <> '' then raise exception 'SECURITY-TEST: %', bad; end if;
end $t$;
