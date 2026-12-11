# CLAUDE.md – Lessons Learned & Dev Notes

## Dauerregel: Bilder immer komprimieren

**Jeder Bild-Upload** (Avatar, Feed, Chat, Community, Events, Karten-Hintergrund, alles Neue) läuft vor `storage.upload` durch `compressImage()` aus `src/lib/image.js` (Richtwerte: Avatare/Community-Logo 400 px, alles andere max. 1080 px, Qualität 0,6–0,8, WebP/JPEG). Nie Originaldateien hochladen – Speicher/DB sollen klein und die App schnell bleiben. Bei neuen Upload-Stellen immer mitprüfen (`grep -rn "\.upload(" src`). Stand Nov. 2026: alle 7 Upload-Stellen komprimieren.

## Oikos Map: Name & Farbe der Mitte (Nov. 2026, phase109)

- `oikos_maps.center_name` (≤ 40 Zeichen) und `center_color` (`#RRGGBB`) – beides optional, Standard = Nutzername + `--color-warm-1`. Einstellbar in den Map-Einstellungen (`CenterControls` in `MapSettingsSheet.jsx`, speichert sofort, auch bei der Systemkarte erlaubt: `updateMap` zählt die Felder wie den Hintergrund). `MapCanvas` bekommt `centerName`/`centerColor` (Name bricht auf bis zu 3 Zeilen um, Schriftfarbe automatisch per `isDark`); gesetzt in `MapView`, `PublicMapView`, `MapPreviewSheet` (`usePublicMap` lädt die Spalten mit). `phase109` ist live eingespielt.

## Sprach-/Videoräume mit LiveKit (Dez. 2026, phase115, Prototyp)

- Tab „Räume“ in `CommunityDetail` (`CallRoomsPanel`), Tabelle `call_rooms` (Mitglieder lesen/anlegen, Ersteller/Admin löschen), Seite `/call/:roomId` (`pages/CallRoom.jsx`, `livekit-client`, eigener Lazy-Chunk). Token nur serverseitig: Edge Function `livekit-token` (prüft Mitgliedschaft, JWT 2 h). Secrets in Supabase: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. Simulcast + adaptiveStream + dynacast an; max. 6 Videos gleichzeitig abonniert (`MAX_VISIBLE_VIDEOS`), Rest nur Audio. Mikrofon-Rechte: iOS `NSMicrophoneUsageDescription`, Android `RECORD_AUDIO`. - **Bibelstudium (phase116/117, live; UI-Name immer „Bibelstudium“, nur bei App-Sprache Englisch „Bible Study/Studies“):** Tab „Bibelstudium“ im Bibel-Tab (`BibleView` = Wrapper mit `SegmentedTabs`, Reader `BibleReader` bleibt gemountet; `BibleStudiesPanel`). Studien = `call_rooms` mit `is_study`, `leader_id`, `live_passage`. **Sichtbarkeit (phase117):** `visibility` = `community` (nur Mitglieder von `community_id`) oder `public` (jeder angemeldete Nutzer, `community_id` null möglich); `can_access_call_room()`, RLS und Edge Function `livekit-token` prüfen beides. **Termine wie bei Karten-Events:** Spalten `starts_at/ends_at/recurrence_*` (gleiche Semantik wie `world_map_activities`), Editor `StudyScheduleEditor.jsx` (nutzt `CustomDatesEditor`), Berechnung `lib/studySchedule.js` → `nextOccurrenceRange` (Fallback für alte `schedule_weekday/-time`, per phase117 migriert). Raumchat = `call_room_messages` (Realtime, RLS über `can_access_call_room`); **`sender_id` verweist nur auf `auth.users` → kein `profiles:sender_id(...)`-Embed (PostgREST-Fehler, Chat blieb leer); Namen separat aus `profiles` laden.** **Anruf lebt global** in `lib/callSession.js` (livekit-client dynamisch geladen; Remote-Audio dort, Video nur in `CallRoom`) + `CallMiniBar` (GlobalHosts). Die Leitung sendet die Stelle per LiveKit-Datenkanal (`topic study-passage`, nur von `leaderId` akzeptiert) + speichert `live_passage`. **Anzeige:** im Raum erscheint die Stelle unten als Fenster (`StudyPassagePanel`, ~56 % Höhe, Meeting bleibt oben sichtbar; Schließen/Wieder-Öffnen per Buch-Icon). Das Fenster ist derselbe Reader wie im Bibel-Tab: `components/bible/BibleReader.jsx` (aus `BibleView.jsx` ausgelagert) mit `embedded` + `initial` (kein URL-Sync, eigene Übersetzung bleibt; Pickers laufen in `position: fixed` z 80 darüber). „Bibel groß“ → `/bible?…` im Vollbild, der Raum läuft als `CallMiniBar` weiter. **Mehrere Leiter (phase118):** `call_rooms.leader_ids` zusätzlich zu `leader_id` (Haupt-Leiter, nicht entziehbar); Leiter ernennen/entziehen in der Teilnehmerliste (`setStudyLeaders` → DB + Datenkanal `study-leaders`); alle Datenkanal-Nachrichten (`study-passage`, `study-view`, `study-leaders`) gelten nur von `isStudyLeader()`; Update-Policy erlaubt `leader_ids`. **Live-Verse:** Leitung schaltet „Live teilen“ ein (`verseSync` im Store, Knopf im Fenster-Kopf und in `StudyBanner`), danach sendet der Reader Kapitel + ausgewählte Verse (`study-view`, entprellt); Zuschauer mit „Folgen“ springen zum Kapitel und sehen die Verse hervorgehoben (kein Vers-Sheet bei ihnen). **Vers-Sheet (überall):** `VerseActionBar` zeigt erst Name + Farben (+Teilen/Lesezeichen); Notiz, Verknüpfen, Erwähnungen, Sichtbarkeit erst nach Hochziehen/Antippen des Griffs. Chat im Raum: Kopf mit „Vergrößern“ (Vollhöhe) und X. `CallMiniBar` leitet bei neuer Stelle (nur mit „Folgen“) im Bibel-Tab auf die Stelle, sonst zurück in den Raum (`/call/:id`) – nie mehr automatisch ins Bibel-Vollbild.
- **Fenstergrößen & Folgen (Dez. 2026):** Bibel-Fenster (`StudyPassagePanel`) und Chat in `CallRoom` sind per `components/common/ResizeHandle.jsx` (Pointer-Drag, Anteil der Höhe des nächsten `data-resize-parent`) frei in der Höhe ziehbar (`passH`/`chatH`). „Folgen“ aus → `BibleReader` setzt `synced` und die Live-Markierung zurück. Leiter führen die Live-Auswahl gemeinsam: `study-view` trägt `verses` (voller Stand) + `added`/`removed` (Änderung); Leiter mischen empfangene Änderungen in ihre echte Auswahl (`selectedVerses`), `sharedRef` = zuletzt gesendeter/empfangener Stand, gesendet wird nur die Differenz – so bleiben Verse bis zum Wegwählen durch irgendeinen Leiter erhalten. Nur Zuschauer nutzen `synced` (Hervorhebung).
- **Gruppenräume/Breakouts (Dez. 2026):** Host (`isRoomHost` = Leiter bzw. `call_rooms.created_by`) teilt per `BreakoutPanel` zufällig in 2–9 Gruppen (`startBreakouts`). Jede Gruppe = eigener LiveKit-Raum `<roomId>~b<n>` (Token von `livekit-token` mit Body `breakout` `b1..b9`, gleiche Zugriffsprüfung, v6). Zuweisung per Datenkanal `breakout-assign`/`breakout-end` (nur vom Host akzeptiert, wird an neu Beitretende erneut gesendet); Mitglieder wechseln automatisch (`joinBreakout`/`leaveBreakout`, Hauptraum-Audio stumm solange `myGroup`). `getCallRoom()` = aktiver Raum, `getMainRoom()` = Hauptraum. Zuweisung zufällig oder manuell (`assignBreakouts`, Auswahl je Person, auch während aktiv verschiebbar). Chat bleibt im Hauptraum. **Bibelstelle für alle ein/aus:** Leiter-Auge-Knopf im Raumkopf (`setPassageOpen`, Datenkanal `study-show`, gespeichert als `live_passage.open`, gilt auch für Spätbeitretende; Stelle senden öffnet wieder). **Sprecheransicht:** wer zuletzt gesprochen hat (`speakerRef`), wird groß gezeigt, übrige Kacheln als Leiste darunter (ab 2 Personen). Kachel antippen → Sheet „Profil anzeigen“ / „Nachricht schreiben“ (`start_direct_chat`).
- **Gruppen-Übersicht & Anwesenheit (Dez. 2026):** Im Hauptraum zeigt `CallRoom` nur nicht eingeteilte Personen, darüber eine Leiste „Gruppe n: Namen“ (für alle im Hauptraum). `BibleStudiesPanel` zeigt vor dem Beitritt „N im Raum“ + Avatare/Namen: Edge Function `livekit-token` Body `{rooms:[ids]}` (v7) fragt LiveKit `ListParticipants` (Twirp, Admin-JWT), prüft Zugriff wie beim Token; Polling alle 20 s.
- **Status:** phase115–117 + `livekit-token` (v5) live (2.12.2026); Secrets müssen noch gesetzt sein.

## Lernbereich (Dez. 2026, phase127/128) – ersetzt „Entdecke Jesus“

- Dritter Home-Tab `?tab=lernen` (alter Link `?tab=entdecke` wird umgeleitet), `components/learn/LearnTab.jsx`: ohne Fortschritt „Wo stehst du gerade?“ (→ Kurs), sonst „Weiterlernen“-Karte (`nextLesson`), „Deine Schritte“ (gewählte Wochenschritte zum Abhaken), „Deine Lernreise“ (5 Kurse als Stufen mit Fortschritt), Kursansicht mit Lektionsliste.
- **Kurse** in `lib/learn/courses.js`: `fragen` (Große Fragen, 7), `jesus` (Jesus begegnen, 7, letzte Lektion `entscheidung` mit Ja/Reden/Noch nicht → `/?tab=community`), `nachfolge` (Mit Jesus leben, 11), `mission` (Weitersagen, 7), `gemeinde` (Gemeinde leben, 9). Inhalte je Kurs in `lib/learn/<kurs>.js`; Quelle u. a. Jüngerschafts-Bibelstudium (Kopf/Herz/Hand) + DBS-Stellen. Kurs-/Lektions-`id` nie ändern (Schlüssel in der DB). Bibeltext nie im Code – nur Verweise `v(book, chapter, vs, ve)` (USFM), Text lädt `PassageText` (`useStationPassage`, Übersetzung = letzte Leseposition).
- **Lektionsformat** (`LessonPlayer.jsx`, Vollbild per BodyPortal, Entwurf in localStorage `oikos-learn-draft:<kurs>/<lektion>`): Einstieg (Hook + Ziel) → Lesen (Stellen inline + „Gut zu wissen“-Hintergrund) → Kopf (Fragen zum Aufdecken + Quiz) → Aha (Kernsatz, Merkvers, Weiterlesen) → Herz (private Antworten) → Hand (Wochenschritt wählen/eigener) → Gebet/Abschluss.
- Tabelle `discover_progress` (eine Zeile pro abgeschlossener Lektion, `path` = Kurs, `unit` = Lektion; phase128: `path` frei `^[a-z_]{1,40}$`, neue Spalten `answers jsonb`, `action`, `action_done_at`), Hook `useLearnProgress` (swrCache `learn:progress`). **phase127 + phase128 live eingespielt.** Alte `entdecke`-Zeilen bleiben ungenutzt liegen.
- **Vers speichern überall:** `components/bible/VerseSaveButton.jsx` (Lesezeichen-Icon neben „Kontext“; Sheet mit „Vers speichern“ = `bible_bookmarks` (verse = erster Vers, Label = ganze Stelle) + private Notizen = `bible_notes` `visibility='private'`, Notiz speichert auch das Lesezeichen). Eingebaut in `PassageText` (Lernbereich), `BiblePassageSheet` (alle Vers-Sheets: Chips, Inline-Stellen, Bekenntnisse), `BibleReferenceChip` (Block) und `BibleVerseCard` im Chat. Erscheint im Bibel-Tab unter „Meine Verse“. Kopf-Fragen haben ein optionales Gedankenfeld (`answers.k<i>`).
- Englisch: UI + Kurstitel in `i18n/en.learn.js`; **Lektionsinhalte noch nur Deutsch** (offen). Ebenfalls offen: Zugang ohne Registrierung, Audio.

## Events & Gemeinden teilen (Dez. 2026, phase126)

- Teilen-Button in `ActivitySheet` (nur öffentliche Events) und `GemeindePinSheet` → `ShareEntitySheet` (In der App: `ForwardSheet` mit `withCommunities` = Geschwister-DMs + Community-Chats; Außerhalb: System-Share/Link kopieren). Links `/event/:id`, `/gemeinde/:id` (`lib/shareLinks.js`). Eingeloggt → Redirect auf `/worldmap?activity|gemeinde=<id>`; ausgeloggt → öffentliche `SharePreview` (RPCs `get_public_event_preview`/`get_public_gemeinde_preview`, anon-lesbar, nur öffentliche Felder) mit Registrieren/Login (`lib/returnTo.js` merkt das Ziel, auch über E-Mail-Bestätigung) + Store-Buttons. OG-Tags für Messenger-Vorschauen: Vercel-Function `api/share.js` (Rewrite in `vercel.json`, nutzt `VITE_SUPABASE_URL/ANON_KEY` aus den Vercel-Env). AASA/AndroidManifest um `/event`, `/gemeinde` ergänzt → greift erst mit neuem Store-Build; `assetlinks.json` unverändert. phase126 live eingespielt.

## Vers-Sheet: Querverweise & öffentliche Notizen (Dez. 2026)

- `components/bible/VerseSheet.jsx` (aus `BibleReader` ausgelagert, ersetzt `VerseActionBar`): oben Stelle + Farben + Chips „Querverweise“ / „Öffentliche Notizen“ / „Notiz“; Sheet-Höhe per Pointer-Drag (folgt dem Finger, rastet ein, Höhe animiert), Chip-Tipp klappt auf. Unten bündig auf der Nav (`--bottom-nav-h` enthält die Safe-Area schon → keine zusätzliche `env(safe-area-inset-bottom)`-Polsterung, sonst schwarze Lücke). „Öffentliche Notizen“ = fremde Notizen mit `visibility='public'` (RLS `Read notes`, phase86); Antippen einer Querverweis-Stelle ruft `goToChapter`.
- **Querverweise = statische Daten** `public/crossrefs/<BUCH>.json` (`{"kap:vers": ["JHN.1.1","PRO.8.22-30"]}`, nach Stimmen sortiert, max. 25), geladen/gemischt in `lib/crossRefs.js`, Text in der gewählten Übersetzung per `loadVerseSnippet`. Quelle OpenBible.info (CC BY 4.0, Hinweis im Panel). Erzeugen: `node scripts/build-crossrefs.mjs <cross_references.txt>` oder Actions-Workflow „Build cross-references data“ (Cloud-Umgebung erreicht openbible.info nicht).

## Geschwister im Community-Tab (Dez. 2026, phase119)

- `components/home/SiblingsSection.jsx` ersetzt den Geschwister-Button + `PeopleYouMayKnow` oben im Community-Tab: 5 Einträge, „Alle anzeigen“ klappt auf (+ „Mehr laden“), Suche (antippbar → Profil), Sortierung Passend (meiste gemeinsame Geschwister) / A–Z / Neu dabei. Alles über RPC `get_sibling_directory(p_sort, p_query, p_limit, p_offset)` (SECURITY DEFINER, ohne Verbundene und geblockte Paare, `mutual_people` bis 30 Profile; Tipp auf „X gemeinsame Geschwister“ → `ProfileListOverlay`). `phase119` live eingespielt. **Gesamtzahl (phase123, live):** „Alle anzeigen (N)“ = RPC `get_total_user_count()` (SECURITY DEFINER, `count(*)` aus `profiles`, nur `authenticated`), gecacht per `swrCache`.

## Community-Chat = DM-Chat, Suche & Entdecken (Nov. 2026, phase114)

- Der Chat-Tab in `CommunityDetail` rendert jetzt `ConversationView` mit `embedded` + `conversationId` (lazy) – **eine** Chat-Implementierung für DM, Community-Vollbild und Community-Tab: Long-Press/Rechtsklick-Menü (Reaktionen, Antworten, Weiterleiten, Kopieren, Pinnen, Löschen, Melden/Blockieren), Antwort-Zitate, Pin-Leiste, Gebet/Vers/Foto. `embedded`: kein eigener Kopf, Eingabeleiste im Fluss (`inFlow`, kein `.chat-input-bar` → kein iOS-Geisterfläche-Problem). Sondertypen über `renderCustomMessage(msg)` (hier `join_request` → `JoinRequestCard`). Fotos in Community-Chats nie „einmal ansehen“. Der frühere vereinfachte Chat (eigene `MessageBubble`/`InputBar` in `CommunityDetail`) ist entfernt – neue Chat-Features nur noch in `ConversationView`.
- **Community-Tab (Home):** Suchfeld (filtert eigene Communities clientseitig, öffentliche per RPC `get_discover_communities(p_query, …)`, entprellt). „Entdecken“ zeigt zuerst manuell erstellte Communities (`region_key is null`), darunter die Kategorie „Bundesländer“ (automatische Regions-Gruppen Land/Bundesland, kompakte `RegionRow`, Länder zuerst). `phase114` ist live eingespielt.

## Direktnachrichten für alle & Zurückwischen (Nov. 2026, phase109)

- **DM-Datenschutz:** Standard = jeder darf jedem schreiben (auch ohne Freundschaft). `profiles.dm_siblings_only` (Einstellungen → Datenschutz → „Nur Geschwister dürfen mir schreiben“) beschränkt auf akzeptierte Freundschaften: `can_message_user()`, `start_direct_chat` wirft `dm_restricted`, zusätzlich restriktive INSERT-Policy auf `messages` (Antworten bleiben erlaubt, wenn die geschützte Person selbst schon geschrieben hat). Profil zeigt „Nachricht“ bei Freunden oder wenn die Person nicht eingeschränkt hat. `phase109` + `phase110` sind live eingespielt. **Lektion:** Eine Policy auf `messages` darf `messages` nie direkt abfragen („infinite recursion“, alle Inserts scheitern) – Prüfung in eine SECURITY-DEFINER-Funktion auslagern; nach neuen Policies immer einen Test-Insert als `authenticated` (mit Rollback) machen. **Chat-Bibelvers (phase111):** `BibleVerseModal` nutzt den `VersePickerSheet`; im DM-Chat (`ConversationView`) landet der Vers als Anhang (`VerseComposerPreview`) über dem Eingabefeld – Text optional dazu, ein Senden = eine Nachricht (`type='bible_verse'`, `messages.text` = Begleittext, strukturierte Spalten `bible_id/book/chapter/verse_start/verse_end`). Der Stellenname in `BibleVerseCard` ist ein blauer Link (`--color-bubble-own-link` / `--color-accent-dark`) zu `/bible?…` (ältere Nachrichten: Stelle wird per `parseReferenceQuery` geparst). Community-Chat sendet den Vers weiterhin direkt (ohne Anhang-Schritt). `sendBibleVerse(att, caption)` sendet optimistisch.
- **Zurückwischen:** `hooks/useSwipeBack.js` – Element folgt dem Finger (links/rechts), gleitet raus, dann `onBack`; `transform` nur während der Geste. In `App.jsx` am Seiten-Container für alle Routen mit Zurück-Pfeil (`allowsSwipeBack`: nicht Tab-Seiten, nicht Karten-Zeichenflächen); `resetKey = location.key`. Eigene Overlays rufen den Hook mit ihrer Wurzel auf (`ConnectionsOverlay`, `ProfileListOverlay`). Opt-out per `data-no-swipe-back`. Eingabefelder, horizontale Scroller und `position: fixed`-Sheets starten keine Geste.

## Bibelstellen im Feed-Post (Nov. 2026, phase112)

- **Mehrere Stellen pro Beitrag:** `feed_posts.bible_verses` (jsonb-Array `{bibleId, book, chapter, verseStart, verseEnd, referenceLabel}`); die alten Einzel-Spalten (`bible_reference`, …) werden weiter mit der ersten Stelle befüllt. Lesen immer über `versesFromRow(row)`, schreiben über `createFeedPost({ bibleVerses })` (`verseFieldsFromAttachments`). Neue Select-Listen für Beiträge brauchen `bible_verses`.
- **Im Text:** Beim Anhängen wird der Stellenname im `FeedPostSheet` an der Cursorposition in den Text eingefügt; ein **Zitat steht direkt dahinter** im Text (`Johannes 3,16 „…“`, Helfer `insertVerseIntoText`/`setVerseQuoteInText`/`removeVerseFromText` in `lib/bibleLink.js`; Haken „Vers im Beitrag zitieren“ je Stelle; Text-Limit 2000). `components/bible/VerseInlineText.jsx` macht jeden Stellennamen im Beitrag blau + antippbar (Sheet mit Vers + „Kontext ansehen“) und das Zitat dahinter kursiv – in `FriendsView` (Feed-Karte) und `FeedPostView`. `verseBlocks(post)` liefert Blöcke unter dem Beitrag nur für alte Einzel-Beiträge mit Zitat (`bible_verse`) und als Fallback für Stellen, deren Name nicht mehr im Text steht. Der Name muss exakt wie `referenceLabel` im Text stehen. **Gebete genauso (phase113):** `personal_prayer_requests.bible_verses`, Composer in `Prayers.jsx` (`CreatePrayerSheet`, Haken „Vers im Gebet zitieren“, Standard aus), Anzeige in `PrayerCard` (`prayer.bibleVerses`, `verseBlocks(prayer.raw, desc)`); `createRequest({ bibleVerses })`. Oikos-Anliegen (`prayer_requests`) haben keine Bibel-Spalten.

## Gemeinden: Erstellen auf der Karte & mehrere Standorte (Nov. 2026, phase107)

- Weltkarte → Tab „Gemeinden“ hat den Button „Gemeinde erstellen“ (`MapDrawer` → `onCreateGemeinde`, lazy `CreateCommunitySheet` mit `initialType="gemeinde"`, `layer` = z-index über der Karte, `onCreated` lädt die Karte neu statt zur Community zu navigieren).
- **Mehrere Standorte, gleiche Community:** Haupt-Standort bleibt in `communities` (address/latitude/longitude/meeting_info), weitere Treffpunkte in `community_locations` (RLS: lesen wer die Community lesen darf, schreiben nur `is_community_admin`). `useWorldMap` bettet sie ein und **expandiert** pro Standort einen eigenen Eintrag der `gemeinden`-Liste (gleiche `id`, eindeutiger `pinKey`, `location_label`) → Pins/Liste/Cluster funktionieren unverändert; React-Keys für Gemeinden immer `pinKey || id`. Pflege: `CommunityLocationsEditor.jsx` in den Community-Einstellungen (nur Gemeinden, Admins, speichert direkt). `phase107` ist live eingespielt.

## Event-Admins & Event-Chat-Info (Dez. 2026, phase120)

- `activity_participants.is_admin`: Ersteller macht Teilnehmer in der Teilnehmerliste (`ActivitySheet`) per RPC `set_activity_admin` zu Admins; Admins dürfen das Event bearbeiten (Policy `Activity admins update`, `is_activity_admin()`), nicht löschen; Trigger schützt `author_id`. Beitritt-Insert nur mit `is_admin=false`. Event-Bilder: Reihenfolge = `image_urls`-Array (Pfeile im `EventImagesEditor`), Anzeige `EventImageGallery`. Tipp auf den Namen im Event-Chat öffnet `ActivityChatInfoSheet` (Gruppen-Info). **phase120 noch nicht live eingespielt** (MCP-Freigabe ausstehend).

## Events mit einzelnen Terminen (Nov. 2026, phase104)

- Wiederholung „Einzelne Termine“ (`recurrence_freq='custom'`): `starts_at` = erster Termin, `world_map_activities.recurrence_dates timestamptz[]` = weitere Termine; Dauer je Termin = `ends_at − starts_at`. Das Event (Chat, Teilnehmer) bleibt, im Bearbeiten-Sheet kommen nur Termine hinzu/fallen weg (`CustomDatesEditor.jsx`). `nextOccurrence`/`customDates` in `lib/recurrence.js`; `expires_at` = letzter Termin + Dauer + 1 h (`computeExpiresAt`). `get_home_highlights()` liefert `recurrence_dates` mit. Seit `phase106` ist `recurrence_dates` **jsonb** `[{start, end}]` (jeder Einzeltermin mit eigenem Beginn + Ende; `customSlots`/`nextOccurrenceRange` in `lib/recurrence.js`; ältere String-Einträge werden toleriert). Alle drei Migrationen (104–106) sind live eingespielt.
- **Event-Bild (phase108, live eingespielt):** `world_map_activities.avatar_url` ersetzt das Emoji in Pin (`buildActivityPinElement` → `avatarUrl`), Eventliste, Cluster-Liste, Event-Sheet und Aktuelles (`get_home_highlights()` liefert `avatar_url`). Wählbar/entfernbar beim Erstellen (Schritt „Infos“) und im Bearbeiten-Sheet über `EventAvatarPicker.jsx` (400 px komprimiert, Bucket `feed-photos`, `<user>/events/avatar-…`). Nicht umgestellt: Chat-Liste (`FriendsView`) zeigt weiter das Emoji.
- **Links in Texten (`LinkifiedText.jsx`):** erkennt `https://…`, `www.…`, nackte Domains (`beispiel.de`, nur bekannte TLDs) und `[Text](adresse)`; nur http(s) wird verlinkt. `DescriptionField.jsx` bietet „Link hinzufügen“ (Text + Adresse → `[Text](adresse)`).
- **Bilder & Links in der Event-Beschreibung (phase105, live eingespielt):** `world_map_activities.image_urls text[]` (max. 4, Upload beim Auswählen über `EventImagesEditor.jsx` in den Bucket `feed-photos`, Pfad `<user>/events/…`); Links werden per `components/common/LinkifiedText.jsx` anklickbar. Anzeige im Event-Sheet; Home-Highlights zeigen weiter nur Text.

## Push-Einstellungen, Vorschläge & Overlay-Header (Nov. 2026, phase103)

- **Push-Befund live (24.11.):** Nur 3 von 22 Konten hatten ein Token; die meisten Benachrichtigungen gingen an Konten ohne Token (App-Store-Build ohne AppDelegate-Weiterleitung → erst mit 1.3 kommt das Token an). Ein echter Push an ein frisch registriertes Token lief über `api.push.apple.com` mit 200. Alte `BadDeviceToken`-Fehler = veraltete Tokens. `send-push` probiert bei `BadDeviceToken` jetzt zusätzlich die andere APNs-Umgebung (Sandbox ↔ Produktion), bevor das Token gelöscht wird, und liefert `host` im Ergebnis (`net._http_response` prüfen).
- **Push pro Typ:** `profiles.push_disabled_types` (Opt-out, Standard alles an); `notify_push_dispatch` überspringt abgeschaltete Typen. UI: `NotificationSettingsView` (Hook `usePushNotificationPrefs`) ersetzt die E-Mail-Toggles (E-Mail-Backend `email_notification_types` bleibt, ist aber nicht mehr einstellbar).
- **Geschwister-Vorschläge (`get_people_you_may_know`):** Relevanz-Score (gemeinsame Geschwister ×10, gemeinsame Nicht-Regions-Communities ×4, gleiche Stadt, Anzahl Verbindungen, Aktivität 14 Tage/Gebete/Posts, Profil gepflegt); leere/inaktive Konten ohne Verbindung erscheinen nicht.
- **`ProfileListOverlay`** (`position: fixed`) braucht selbst `env(safe-area-inset-top)` im Header (Zurück-Pfeil lag unter der Statusleiste); Initialen überspringen Emoji/Flaggen.

## Aktuelles-Highlights & automatische Regions-Gruppen (Nov. 2026, phase99)

- **Nachtrag (phase100):** „In Aktuelles anzeigen“ steht im ⋯-Menü (nur Moderatoren) von Feed-Beiträgen, Community-Beiträgen (öffentliche Communities), Gebeten und im Event-Sheet (`AdminHighlightMenuItem`, Overlay-Host `components/common/GlobalHosts.jsx` in `App.jsx`, Stores `lib/highlightComposer.js`/`lib/regionNotice.js`). Highlight-Arten: `update|event|prayer|post|community_post`. **„Nur Ort“ auf der Weltkarte:** `profiles.city_lat/city_lng` (Stadtmitte vom Geocoder, per RPC `set_my_city_center`) – `get_world_map_users()` zeigt Nutzer mit Präzision „city“ exakt dort, alle aus einem Ort liegen übereinander und werden als Cluster mit Listen-Sheet gezeigt. Bestehende Nutzer ergänzt ein App-Admin beim Öffnen der Weltkarte (`assistRegionBackfill` → `admin_users_missing_region`/`admin_apply_user_region`), jeder Nutzer sich selbst (`ensureRegionGroups`). `join_region_groups` liefert `groups[{id,name,is_new}]` → Pop-up „Willkommen in deiner Region“. **Community-Chat** hat das Plus-Menü (Gebet/Bibelvers/Foto): `PrayerAttachSheet`/`BibleVerseModal` werden aus `ConversationView` exportiert und lazy geladen; Fotos in Gruppen immer als normale (nicht „einmal ansehen“) Fotos.

- **Aktuelles-Tab (Home):** `components/home/HomeHighlights.jsx` zeigt oben von Moderatoren (App-Admins) gesetzte Karten: Update/wichtige Info, hervorgehobenes Weltkarten-Event (Tap → `/worldmap?activity=<id>`, Deep-Link in `WorldMapView`), hervorgehobenes öffentliches Gebet (Tap → `/prayers?focus=<id>`). Moderatoren sehen „Hinzufügen“ → `HighlightComposerSheet` („Was möchtest du anzeigen?“, Laufzeit 1/3/7/30 Tage oder dauerhaft). Tabelle `home_highlights` (RLS nur App-Admins); alle lesen über RPC `get_home_highlights()` (SECURITY DEFINER: prüft `is_public`/`visibility='public'`, Moderations-Versteck, Blockierungen, Ablauf) – ein Event/Gebet, das nachträglich privat wird, verschwindet also von selbst.
- **Regions-Gruppen:** Wer mit Standort auf der Weltkarte sichtbar ist, wird per RPC `join_region_groups(country, country_code, state, state_code)` Mitglied der Gruppe seines Landes („🇩🇪 Deutschland“) und seines Bundeslands (`communities.region_key` = `country:DE` / `state:DE:NW`, offen, öffentlich, Chat inkl.). Gruppen entstehen bei Bedarf automatisch (Ersteller = erster App-Admin, kein Mitglieds-Admin); Umzug → alte Regions-Gruppen werden verlassen. Die RPC prüft serverseitig `show_on_world_map` und schreibt `profiles.address_state/country_code` (nicht per Client-Update – Spalten-Rechte!). Auslöser im Client: `LocationSettingsSheet` (Adresse), `useWorldMap.updateLocationVisibility`, `SettingsView` (Standort/Toggle), einmaliger Nachtrag in `WorldMapView` (`ensureRegionGroups`, prüft `get_my_region_status()`). Land/Bundesland kommen vom Google-Geocoder (`parseGeocoderResult` → `state/stateCode`, `reverseGeocodeRegion`); ohne geladenen Geocoder bleibt es beim Nachtrag. Beim Ausblenden von der Weltkarte bleibt die Mitgliedschaft bestehen (manuell verlassbar).

## Push-Benachrichtigungen (Nov. 2026)

- Befund live: Backend ok (Trigger `on_notification_push_dispatch`, Vault-Secret, `send-push` + APNs-Key, Test mit Fake-Token → Apple antwortet `BadDeviceToken`, also gültige Auth), aber nur 1 von 20 Konten hatte ein Token → Registrierung am Gerät war die Lücke (App-Store-1.0-Builds ohne AppDelegate-Weiterleitung des Tokens).
- `nativePush.js` registriert bei **jedem Start und jedem Zurückkehren in die App** (`appStateChange`) neu (Upsert) → nach einem Update/nachträglich erteilter Erlaubnis kommt das Token ohne Neuanmeldung. Ablehnungs-Hinweis nur einmal pro Gerät.
- `capacitor.config.json` → `PushNotifications.presentationOptions` (sonst zeigt iOS Pushes im Vordergrund nicht an). `send-push` löscht Tokens nur bei 410 bzw. 400 `BadDeviceToken`/`Unregistered` (vorher bei jedem 400 – ein Konfigurationsfehler hätte alle Tokens vernichtet).
- Nach dem Release prüfen: `select count(*) from device_tokens` (soll Richtung Nutzerzahl wachsen). Edge Function `send-push` neu deployen.

## Community-Vorschau für Nicht-Mitglieder (Nov. 2026, phase97)

- QR-Code/Link (`/community/:id`) und Tippen auf eine Karte unter „Entdecken“ öffnen `CommunityDetail` auch für Nicht-Mitglieder öffentlicher Communities: Bio + Mitglieder (RPC `get_community_members_public`, RLS verbirgt `community_members`), statt Chat/Tabs ein Beitreten-Block (offen → Insert, „Mit Anfrage“ → `RequestJoinSheet`, danach „Angefragt“). `useCommunityDetail` legt für Nicht-Mitglieder keine Konversation/`conversation_members`-Zeile an. Private Communities bleiben „Nicht gefunden“. Direkter Insert in `community_members` geht per RLS nur bei `join_mode='open'`.

## App-Sprache & YouVersion-Login in der App (Nov. 2026)

- **Sprache:** Standard ist immer Deutsch (`src/i18n/index.jsx` → `detectLang()`), Englisch nur per Wahl in den Einstellungen (`oikos_lang`, geräte-lokal). Bibel-Sprachwahl (`bibleVersionDefaults.js`) bewusst nur ~90 bekannte ISO-639-1-Sprachen – nie den ganzen YouVersion-Katalog (1262 Tags, viele dreistellige Codes wie `aab`).
- **„Mit YouVersion anmelden“ in der nativen App:** kein Plugin nötig. Ablauf: App ruft `startYouVersionSignIn` mit Redirect `https://app.oikosconnect.net/auth/youversion/callback` (bei YouVersion registriert) → öffnet `…/auth/youversion/handoff?to=<authorizeUrl>` im System-Browser (Capacitor öffnet externe https-Adressen außerhalb der App; `/auth/*` steht bewusst NICHT in AASA/App-Links) → die Brückenseite setzt `localStorage.oikos_yv_from_app` und leitet zu YouVersion → `YouVersionCallback` löst die Anmeldung nicht im Browser ein, sondern zeigt „Zurück zur App“ → Link `https://oikosconnect.net/join/yv-login?th=<token_hash>` (anderer Host + `/join` ⇒ Universal/App Link öffnet die App) → `NativeYouVersionReturn` (App.jsx) löst per `verifyOtp` ein. Nur der Anmelden-Flow; „Verbinden“ in den Einstellungen bleibt im Web. Achtung App-Store-Richtlinie 4.8 (Drittanbieter-Login braucht eine gleichwertige datensparsame Alternative).

## Landingpage auf der Domain (Okt./Nov. 2026)

- `/` zeigt **ausgeloggt im Web** `pages/Landing.jsx`; eingeloggt weiterhin die App, in der nativen App (Capacitor) wie bisher direkt `/auth`. `/welcome` zeigt die Landingpage immer. Logik: `showsLanding()` + `RootGate` in `App.jsx`.
- Der App-Rahmen ist eine `max-w-md`-Spalte ohne Dokument-Scroll (`html/body overflow:hidden`). Die Landingpage braucht volle Breite und scrollt in sich (`h-full overflow-y-auto` auf `.lp`) → `AppFrame` schaltet `max-w-md` für sie ab. `BrowserRouter` muss deshalb *außerhalb* des Rahmens sitzen. Scroll-Effekte (Header-Glas, Manifest-Wörter) hängen am `.lp`-Container, nicht an `window`.
- **Design (Nov. 2026, v3):** cineastisch, immer dunkel („Morgendämmerung“: Nachtblau `--ink`, Gold `--gold`, Babyblau für App-Elemente, Lora + Inter, Handschrift Caveat). Reihenfolge (seit Nov. 2026 **bewusst textarm, Visuelles zuerst**): Hero (Sonnenaufgang-Foto + **3D-Handy** mit allen 9 echten App-Screens (`FEATURES`/`FEATURE_SCREENS`) und **Tab-Leiste darunter**; das Handy blättert automatisch, ein Klick pausiert, nach 12 s ohne Eingabe geht es weiter; die frühere Sektion „Die App“ gibt es nicht mehr; Einzeiler statt Absatz) → Themen-Marquee → **Oikos-Map direkt darunter** (`#oikos`, `.lp-prayer`: kompaktes Glas-Panel `.lp-prayer-head` mit „Ein Gebet. Eine Bewegung.“ + Einzeiler, die Bühne `.lp-stage-wrap` rutscht auf Desktop per negativem Margin darunter/hinein; `PrayerField` (wächst sofort, erste zwei Errettete nach je 1 Gebet, kein „Von vorn“-Knopf, Neustart automatisch) → drei Kurz-Säulen (Merken · Gezielt beten · Bewegen, je eine Zeile; Café-Foto entfernt) → ein Vers (Jak 5,16)) → **Weltkugel + sechs Wege** unter einer gemeinsamen Überschrift „Eine Familie über alle Grenzen. Entdecke, wer in deiner Nähe glaubt.“ (das Erd-Foto/-Video-Band ist entfernt, `earth-*`-Dateien gelöscht) (`.lp-discover`: `NetworkGlobe` links sticky, sechs 3D-Tilt-Themenkarten rechts im 2×3-Raster mit Titel + einer kurzen Zeile, mobil horizontal wischbar; Hover/Fokus auf eine Karte blendet auf dem Globus nur den passenden Markertyp ein, `kind` je Thema in `TOPICS`) → Werte → Download (Reihenfolge: Web-App, iPhone, Android) → Abschluss → Footer. Der frühere Manifest-Block („Unsere Hoffnung“, Wort-für-Wort-Aufhellen) wurde gestrichen. Neue Inhalte: Texte auf Labels/Chips/Bilder beschränken, keine Absätze.
- **Effekte/Komponenten** (`components/landing/`): `Phone3D` (CSS-3D; die schwebenden Hero-Karten wechseln passend zur gezeigten App-Ansicht: `HERO_CARDS`/`heroCards(i)` in `Landing.jsx`, gleiche Reihenfolge wie `FEATURES` (9 Ansichten) – bei neuen Screens beide pflegen; Maus-/Gerätelage-Tilt, Tiefen-Parallax der Karten; Screens per `active` umgeschaltet), `Tilt` (Kachel neigt sich zum Zeiger + Glanz), `PrayerField` (Canvas, pausiert offscreen; **Multiplikation**: Umfeld-Ring → Gebet (2× bei Gen 1, sonst 1×) → Mensch wird golden mit Kreuz-Siegel (`savedBy`) → sein eigenes Umfeld wächst (`spawnKids`, 3/2/2 Kinder, max. 62 Knoten, 4 Generationen) per Feder-/Abstoßungs-Layout, Kamera zoomt automatisch heraus, Statistik-Leiste, nach dem Ende automatisch neu (kein Knopf); Reduced-Motion = Standbild mit fertigem Netz). Dazu: Scroll-Fortschrittsbalken + Parallax über CSS-Variablen `--prog`/`--sy` auf `.lp`, Filmkorn, Aurora, magnetische Buttons, Marquee. Alles mit `prefers-reduced-motion`-Fallback.
- Styles in `src/pages/landing.css` (Präfix `lp-`, im Landing-Chunk – nicht in `index.css`). Tailwind-Utilities wie `hidden` verlieren gegen `.lp .lp-btn` (höhere Spezifität) → Sichtbarkeit per eigener Klasse (`lp-only-sm-up`).
- **Bilder/Videos:** mit dem Higgsfield-MCP generiert (`gpt_image_2_6` high/2k; auf den Handys erscheinen die **echten App-Screens**, weil die Screenshots als `image_references` hochgeladen wurden). WebP in `public/landing/img/` (Breiten 600/1000 bzw. 1400/2400, Hochformat `*-tall-1080` per `<picture media="(max-aspect-ratio: 4/5)">`). Hintergrund-Videos (`seedance_2_5`, 6 s, 720p, aus den Standbildern animiert) in `public/landing/video/*.mp4` (`beams` quer, `beams-tall` hochkant hinter der Gebets-Animation auf dem Handy), per `BgVideo` (`when="wide"` nur ab ≥768 px, `when="narrow"` nur darunter), ohne Reduced-Motion/Datensparmodus, spielen nur sichtbar. App-Screens: aus `app-store-screenshots/` zugeschnitten → `public/landing/app/*.webp`. Higgsfield-Hosts (`d8j0ntlcm91z4.cloudfront.net`, `upload.higgsfield.ai`, `d2ol7oe51mr4n9.cloudfront.net`) sind in der Cloud-Umgebung „oikosapp“ freigegeben.
- Store-Links: `src/lib/stores.js` – App Store ist **live** (Default `https://apps.apple.com/de/app/oikos-connect/id6814642591`, per `VITE_APP_STORE_URL` überschreibbar). Google Play noch unveröffentlicht: `VITE_PLAY_STORE_URL` leer → „Bald bei Google Play“; beim Livegang setzen. Keine inoffiziellen Store-Logos nachbauen.
- **Store-Releases (Nov. 2026):** iOS-Version 1.0 ist im App Store freigegeben → neue Builds brauchen eine höhere `MARKETING_VERSION` (jetzt 1.6 in `project.pbxproj` – 1.1 bis 1.5 sind bei Apple geschlossen; Fehler „Invalid Pre-Release Train … closed“ im TestFlight-Lauf = Version hochsetzen, in `project.pbxproj` und `android-release.yml`; Build-Nummer zählt Fastlane aus TestFlight hoch). Android: `versionName 1.4.<Run-Nr.>`, `versionCode = Run-Nr.`. Ablauf iOS: Actions → „iOS TestFlight Release“ → Build erscheint in TestFlight → in App Store Connect neue Version 1.4 anlegen, Build wählen, Texte/Review einreichen. Android: Workflow lädt als Entwurf auf den internen Track; in der Play Console prüfen und für Produktion freigeben. Wichtig: Ein Store-Build enthält die zum Build-Zeitpunkt gebündelte Web-Version – Web-Updates (Vercel) erreichen installierte Apps nicht, daher bei größeren Änderungen neu bauen.
- CTA „Kostenlos starten“ → `/auth?mode=register` (öffnet direkt die Registrierung).
- **App Store (seit 19.11.2026 live):** Link in `src/lib/stores.js` (`APP_STORE_URL`), sichtbar im Download-Bereich und als Button im Footer. **„Anmelden“-Hinweis:** Alle Links auf exakt `/auth` (Header, Abschluss „Ich habe schon ein Konto“, Footer) öffnen in `Landing.jsx` zuerst `LoginPrompt` (App Store laden oder in der Web-App weitermachen). Gesteuert im lokalen `Link`-Wrapper über `LoginPromptCtx`; „Web-App“ wird 30 Tage in `localStorage` (`oikos-landing-web-login`) gemerkt, auf Android und ohne `APP_STORE_URL` erscheint er nicht. `/auth?mode=register` ist bewusst ausgenommen.
- **Domains (Nov. 2026):** `app.oikosconnect.net` = **immer die App** (nie Landingpage, `/` und `/welcome` → Login/Home). `oikosconnect.net`, `www.` und `oikosconnect.site` = **nur Landingpage** (`/`) + Rechtstexte (`LANDING_HOST_PATHS` in `lib/platform.js`: `/impressum`, `/privacy`, `/terms`, `/support`); jeder andere Pfad leitet `App.jsx` per `window.location.replace` auf `https://app.oikosconnect.net<Pfad>` (QR-/Profil-Links bleiben so intakt). Login-Links der Landingpage zeigen dort per `appUrl()` direkt auf die Subdomain (lokaler `Link`-Wrapper in `Landing.jsx`). `oikosapp.net` (alt) unverändert. `publicOrigin()` liefert auf der App-Subdomain die aktuelle Origin (Session ist pro Origin). **Einrichtung:** Domain `app.oikosconnect.net` im Vercel-Projekt hinzufügen (+ DNS-CNAME), in Supabase Auth → URL-Konfiguration `https://app.oikosconnect.net/**` als Redirect erlauben, bei YouVersion die Callback-URL `https://app.oikosconnect.net/auth/youversion/callback` ergänzen. Testen ohne DNS: Chromium mit `--host-resolver-rules="MAP app.oikosconnect.net 127.0.0.1"` gegen einen lokalen Static-Server (Vite-Preview blockt fremde Hosts).
- **Performance Landingpage (Nov. 2026):** Gemessen mit Playwright + CDP (Slow-4G 1,6 Mbit/150 ms + 4× CPU; **Testserver muss gzip liefern**, sonst sind JS-Zahlen ~4× zu hoch): Start 3,1 MB → 0,6 MB, LCP 8,4 s → 2,5 s (3G: 19 s → 5 s). Maßnahmen: (1) `App.jsx` lädt bei Landingpage-Besuch (`landingVisit`) weder `Home` noch die idle-Vorladung der App-Tabs (Prayers/Bibel/Weltkarte/Friends); (2) `vite.config.js` → `preloadLandingChunk` injiziert ein Inline-Script, das den Landing-Chunk + CSS parallel zum Entry vorlädt (nur ausgeloggt auf `/`, nicht auf `app.`/native/mit Supabase-Session; Chunk per `c.name === 'Landing'`, `facadeModuleId` ist dort null); (3) `NearView` in `Landing.jsx` mountet `PrayerField`/`NetworkGlobe` (Code + Geodaten) erst ~600 px vor dem Sichtbereich; (4) `BgVideo`: `preload="none"`, `src` erst bei Annäherung, `play()` erst nach Re-Render mit `src` (sonst nie Request); (5) `Phone3D` lädt nur aktiven + nächsten Screen. **Spar-Modus** (`lib/perf.js` → `isLite`: `saveData`, `effectiveType` 2g/3g, `deviceMemory ≤ 2`, `hardwareConcurrency ≤ 2`; Klasse `lp-lite` auf `.lp`): keine Videos, kein Filmkorn/Aurora/Glas-Blur (Panels deckender), keine Dauer-Animationen/3D-Tilt, Canvas mit DPR 1 und ~30 fps (`canvasDpr()`, `FRAME_GAP`). Neue Effekte immer auch dort abschalten (`.lp.lp-lite` am Ende von `landing.css`).
- **Universal/App Links (Nov. 2026):** Hosts `app.oikosconnect.net` + `oikosconnect.net` (iOS `App.entitlements`, Android `AndroidManifest.xml`). Apple/Google folgen bei `/.well-known/apple-app-site-association` bzw. `assetlinks.json` **keinen Redirects** → nur Hosts eintragen, die die Dateien direkt mit 200 liefern (`www.oikosconnect.net` und `oikosapp.net` leiten per 308 um, daher nicht). `assetlinks.json` enthält den SHA-256 des Play-App-Signaturschlüssels (Play Console → App-Signatur); bei Schlüsselwechsel aktualisieren. Geteilte Links zeigen über `publicOrigin()` auf `PUBLIC_APP_URL` (Default seit Nov. 2026 `https://app.oikosconnect.net` – ein Universal-Link-Host, damit QR-Codes/Links mit der Kamera die installierte App öffnen). Die GitHub-Variable `VITE_PUBLIC_APP_URL` (iOS-/Android-Workflow) darf nicht mehr auf `oikosapp.net` stehen, sonst überschreibt sie den Default. `pathFromScan` akzeptiert weiterhin alle alten Hosts (bereits gedruckte/geteilte QR-Codes).
- **Impressum** (`/impressum`, Alias `/imprint`, `LegalPage kind="imprint"`, Menüpunkt in den Einstellungen, Link im Landing-Footer): Angaben aus `VITE_LEGAL_NAME`, `VITE_LEGAL_ADDRESS`, `VITE_SUPPORT_EMAIL`, optional `VITE_LEGAL_PHONE` und `VITE_LEGAL_EXTRA` (Zeilen mit `|` getrennt, z. B. Vertretung, USt-ID). Ohne gesetzte Variablen steht nur „Betreiber von Oikos Connect“ – vor dem Livegang in Vercel setzen.
- **Weltkugel** (`components/landing/NetworkGlobe.jsx`, eigener Lazy-Chunk ~38 kB gzip): Canvas-Globus mit Ländern (Punktraster in 4-Farben-Färbung, Grenzen, Küsten, Länder-/Kontinentnamen) und Markern im **Design der App-Weltkarte** (Geschwister = runde Avatare mit „Du“-Pill, Events = pulsierende babyblaue Squircles mit Emoji, Gemeinden = Haus-Squircle), verbunden durch Lichtbögen. Bei Gedränge schrumpfen Marker zum Punkt. `kinds` filtert Markertypen (Ebenen-Kapsel), `stage` 0–3 (Zoom auf Deutschland/Europa, stufenweises Netz) wird aktuell nicht genutzt, bleibt aber unterstützt. Reine Illustration (Hinweis „Symbolische Darstellung“), keine echten Nutzerdaten.
- Geodaten `src/lib/worldGeo.js` sind **generiert** (Natural Earth 110m/50m, public domain): Punktraster (weltweit 1,7°, Europa 0,55°), Länder-Töne per 4-Farben-Färbung (`topojson.neighbors`), Grenzen/Küsten als Delta-Polylinien (0,05°). Neu erzeugen mit `world-atlas` + `topojson-client` + `topojson-simplify` + `d3-geo` in einem Temp-Ordner (nicht als Projekt-Abhängigkeit); Format steht im Dateikopf. Pausiert außerhalb des Viewports/bei versteckter Tab, `prefers-reduced-motion` → Standbild.

## Gesamt-Audit (Nov. 2026): gefundene Fehlerklassen

- **SwipePager & `position: fixed`:** Der Track lag dauerhaft per `transform` verschoben → jedes Sheet/Vollbild in einer Seite (Feed: Beitrag erstellen/Merken/Teilen, Home: Community erstellen/beitreten, Gebetsmodus) saß halb außerhalb des Bildschirms. Jetzt strukturell gelöst: `SwipePager` nutzt `transform` nur während Geste/Animation, im Ruhezustand `margin-left` (kein Bezugsrahmen). Portale bleiben erlaubt, sind aber nicht mehr Pflicht. Prüfen per Playwright: `position: fixed`-Elemente mit transformiertem Vorfahren suchen.
- **Upsert + RLS:** `INSERT … ON CONFLICT DO UPDATE` prüft die SELECT-Policy als WITH CHECK gegen die NEUE Zeile. Erlaubt die SELECT-Policy nur „Zeilen aus Unterhaltungen, in denen ich schon bin", scheitert der allererste Eintrag immer (403). So gab es live 0 `conversation_members` für Community-Chats → dauerhaft „ungelesen". Fix `phase95`: eigene Zeile immer lesbar. Upserts ohne `onConflict` lösen über den Primärschlüssel auf – bei Unique auf einer anderen Spalte (`user_prayer_stats.user_id`) → 409, Streak blieb stehen.
- **Dark Mode ist Standard:** `--color-warm-1`/`--color-text` als Fläche + feste weiße Schrift/Knopf = unsichtbar (Avatare, Buttons, Toggle-Tracks). Fläche `warm-1` → Schrift `var(--color-bg)` bzw. `text-bg`; Toggle-Track aktiv → `accent`.
- **Schnappschuss vs. Live-Stand:** `bootMeta.friendship.status` (Bootstrap-RPC) hat Vorrang nur bis zur ersten eigenen Aktion – sonst blieb der Button nach „Anfrage gesendet" auf „Anfragen".
- **Optimistische `temp-…`-IDs** nie in uuid-Filter/RPCs geben (400 für die ganze Abfrage).
- **iOS-Push:** Der AppDelegate muss `didRegisterForRemoteNotificationsWithDeviceToken`/`didFailToRegister…` an Capacitor weiterreichen, sonst kommt nie ein Token an (`device_tokens` war live leer). Nach dem nächsten TestFlight-Build `select count(*) from device_tokens` prüfen.
- **Vollbild-Overlays (`fixed; inset: 0`)** brauchen selbst `env(safe-area-inset-top)` (Gebetsmodus-Schließen-Button, Toasts lagen unter der Statusleiste).
- **Logout:** `signOut({ scope: 'local' })` – der Standard meldet alle Geräte ab. Immer über `logout()` aus `useAuth` (entfernt auch das Push-Token dieses Geräts).
- **Tailwind-Deckkraft auf Variablenfarben ist wirkungslos:** Alle Theme-Farben sind `var(--…)` – für `bg-surface/95`, `bg-dark/40`, `bg-warm-1/10` usw. erzeugt Tailwind 3 **gar kein CSS** (Sheet durchsichtig, Backdrop ohne Abdunklung, aktiver Zustand unsichtbar, Skelette fehlten). Stattdessen: Backdrops `bg-black/40`, Flächen deckend (`bg-surface`), aktive Zustände `bg-accent-light`. Ebenso ungültig: `border-1.5` → `border-[1.5px]`. Nach neuen Klassen im gebauten CSS nachsehen (`grep` in `dist/assets/index-*.css`).
- **Unterseiten-Kopfzeile:** immer `components/layout/PageHeader.jsx` (Titel, optional `subtitle`, `right`, `children` für eine zweite Zeile) statt eigener Header.
- **Schwebende „+"-Buttons:** `useHideOnScroll(rootRef)` blendet sie beim Runterscrollen aus. Gebetszähler: `engagementPending` zeigt ein Skelett statt „Noch keine Gebete".
- **Testen gegen Live:** Demo-Konten `oikosdemo@oikosapp.net` / `oikosdemo2@oikosapp.net` (auch für die App-Review). Nur zwischen den Demo-Konten interagieren, nicht mit echten Nutzern.

## Community-Zugang, Beitrittsanfragen & Benachrichtigungen (Nov. 2026, phase96)

- **Zugang** = `is_public` + `join_mode`: Öffentlich (`true/open`), Mit Anfrage (`true/request`), Privat (`false/open`, nur Code). Gemeinden: nie privat, Default „Mit Anfrage“.
- Anfrage nur über RPC `request_to_join_community` (legt Request + Chat-Nachricht `type='join_request'` + Admin-Benachrichtigung an); Entscheidung über `decide_join_request(id, approve, note)`. Chat rendert `JoinRequestCard`. Beitritt per Code nur über `join_community_by_code` (private Communities sind für Nicht-Mitglieder per RLS unlesbar/unbeitretbar).
- Gemeinde-Fragen: Trigger benachrichtigen Admins (Frage) bzw. Fragesteller (Antwort, Deep-Link `/worldmap?gemeinde=<id>`). Nicht-Mitglieder sehen ihren Verlauf im `GemeindePinSheet`.
- **Lektion:** `notifications_type_check` muss JEDEN Typ enthalten, den ein Trigger/Client einfügt – `notify_on_direct_message` nutzte `'message'`, das fehlte → DM-Benachrichtigungen scheiterten monatelang still (Trigger schlucken Fehler). Nach neuen Typen: `select type, count(*) from notifications group by 1` live prüfen. Push-Deep-Link kommt aus `data.url`.

## Safe-Area: `fixed inset-0`-Overlays und Border-Box-Höhen (Nov. 2026)

- `App.jsx` padded den Container oben mit `env(safe-area-inset-top)`, `position: fixed; inset: 0`-Overlays (Bibel-Picker) liegen aber im Viewport-Koordinatensystem → ihr Header landete unter der Statusleiste. Overlays brauchen selbst `paddingTop: env(safe-area-inset-top)` und unten `var(--bottom-nav-h)`-Freiraum.
- Seiten *innerhalb* des App-Containers dürfen die Safe-Area **nicht** nochmal als `padding-top` addieren: bei fester `height` (Tailwind `border-box`) frisst das die Inhaltshöhe (CommunityDetail: Zurück-Pfeil ragte aus der Kopfleiste).
- Bibel-Übersetzungen: Favoriten ohne Netzwerk (Defaults + `useVersionMeta`), Katalog erst nach Sprachwahl pro Sprache (`useBibleVersionsByLanguage`) – nie wieder den Gesamtkatalog (~20 Seiten) am Stück laden.

## Darkmode: theme-flippende CSS-Variablen nie als SVG-Fill mit festem Text kombinieren (Nov. 2026)

**Problem:** Die neuen Overlay-Kästchen (eigene Map einer verlinkten Person, `MapCanvas.jsx`, Box-Modus) hatten `fill="var(--color-warm-1)"` als Kästchen-Hintergrund und `fill="white"` als Text-Farbe. Im Light Mode ist `--color-warm-1` `#000000` (schwarzes Kästchen, weißer Text – lesbar), im Dark Mode ist dieselbe Variable `#FFFFFF` (siehe `src/index.css`, `:root` vs. `[data-theme="dark"]`) → **weißer Text auf weißem Kästchen, komplett unsichtbar**. Nur auf einem echten Gerät mit Dark Mode sichtbar, nicht im Light-Mode-Browser-Testing.

**Ursache:** `--color-warm-1` ist als "High-Contrast-Ink"-Variable gedacht (für Text/Ränder, die im jeweiligen Theme maximalen Kontrast zum Hintergrund haben sollen), nicht als neutrale Füllfarbe. Jede Variable, die zwischen Light/Dark den Wert *umdreht* (schwarz ↔ weiß), ist gefährlich als Fläche/Fill, wenn die dazugehörige Text-/Icon-Farbe **fest** (literal `white`/`black`, nicht ebenfalls themed) ist – dann bricht genau eine der beiden Kombinationen.

**Fix:** Kästchen-Fill auf einen literalen, theme-unabhängigen Hex-Wert (`#3A5F8A`) gesetzt statt auf `--color-warm-1`.

**Lektion:**
- Vor dem Einsatz einer CSS-Variable als Fläche/Fill **immer** prüfen, ob sie in `src/index.css` zwischen `:root` und `[data-theme="dark"]` den Wert umdreht (grep nach dem Variablennamen in beiden Blöcken) – falls ja, nur verwenden, wenn die Text-/Icon-Farbe darüber ebenfalls themed ist (z. B. über eine zweite, passend gepaarte Variable), nie mit einer festen Literal-Farbe kombinieren.
- Neue farbige UI-Elemente (Badges, Kästchen, Chips) mit festem Text/Icon drauf: entweder komplett literale, theme-unabhängige Farben verwenden, oder ein bereits als Fläche gedachtes Variablenpaar (z. B. `--color-bg`/`--color-text`), nie eine "Ink"-Variable wie `--color-warm-1`/`--color-text`.
- Darkmode-Bugs dieser Art im Light-Mode-Browser-Testing **nicht sichtbar** – bei neuen farbigen Flächen immer kurz `data-theme="dark"` auf `<html>` setzen und per Playwright/Screenshot gegenprüfen, bevor committed wird.

## Sheets im SwipePager: `position: fixed` landet im Track (Okt. 2026)

`SwipePager` verschiebt einen 200 %-breiten Track per `transform`/`will-change`. Jeder Vorfahre mit `transform` macht `position: fixed` relativ zu sich selbst (nicht zum Viewport) und `overflow: hidden` schneidet ab → Gebete-Sheets (z. B. „Oikos-Gebete auswählen“) saßen um eine halbe Viewport-Breite nach rechts verschoben und abgeschnitten. **Fix:** Sheets/Overlays in Panes immer in `components/common/BodyPortal.jsx` (Portal an `document.body`) rendern. Neue Sheets unter `pages/Prayers`/`FeedTab`/Home-Panes also gleich portalen.

## Systemkarte „Meine Geschwister in Christus" (Okt. 2026, phase75)

- Pro Account genau eine `oikos_maps`-Zeile mit `kind='siblings'` (Unique-Index, Trigger auf `profiles` + Backfill, `ensure_siblings_map`). Immer erste Map im Switcher (Pin), nicht umbenenn-/löschbar, **öffentlich** (`visibility='public'`, neuer Wert in Check-Constraint + `is_map_visible_to`; `'public'` bei Sichtbarkeitsfiltern im Client mitbehandeln). Aus Weltkarten-/Gebets-/Filterquellen per `.or('kind.is.null,kind.neq.siblings')` ausgeschlossen (`neq` allein würde NULL-Zeilen verlieren).
- `_sync_siblings_for(user)` fügt akzeptierte Freunde als `oikos_people` (`linked_user_id`) ein (nur INSERT, auch per Trigger auf `friendships`), `sync_siblings_map()` (RPC beim Laden von `useOikosMaps`) liefert `stale_person_ids`, die der Client löscht → Positionen verschiebbar + persistent. `notify_on_oikos_entry` überspringt diese Map.
- Kanten zwischen Freunden und Freunde von Freunden (Gen 2/3) sind **virtuell**: `get_user_siblings_network(user, depth)` (SECURITY DEFINER, Blocks gefiltert, auch für fremde Besitzer) → `useSiblingsNetwork` baut `connections` (`auto: true`, nicht editierbar) und `overlayData` (Overlay-Mechanismus von `MapCanvas`, Personen mit `is_virtual`, Tap → `/user/:id`). `PublicMapView` nutzt denselben Hook.
- **Schalter** (`components/map/SiblingsToggles.jsx`, in `MapView` + `PublicMapView`): Generationen, „Verbindungen" (Auto-Kanten an/aus, Default an), „Communities" (Default aus). Communities (`useSiblingsCommunities`, RPC `get_user_siblings_communities`, `phase77`) sind virtuelle Orte: `places` mit `id:'c:<uuid>'`, `is_virtual` → Linie zur Mitte, befreundete Mitglieder per `placeConnections`, übrige Mitglieder als `overlayData` mit `parentPersonId:'c:<uuid>'` (MapCanvas löst Eltern über `getParentPos` = Person oder Ort auf; `c:`-Orte werden nie per `onPlaceMoved` gespeichert). Fremde Besitzer: nur öffentliche Communities, Mitgliederebene nur wenn der Betrachter selbst Mitglied ist.
- Die `friendships`-RLS zeigt nur eigene Zeilen: Kanten zwischen Dritten gehen nur per SECURITY-DEFINER-RPC. `lib/mutualFriends.js` (Client-Query) liefert deshalb praktisch nur eigene Kanten.
- Name: „Meine Geschwister in Christus (mit Account)“ (`phase78`). **Karten nie vermischen:** `useOikosMaps` verwirft asynchrone Antworten, wenn `mapId !== activeMapIdRef.current`, leert Daten beim Kartenwechsel und liefert `dataMapId`; `MapView` rendert Canvas/Menü-Daten nur bei `dataMapId === activeMapId`. Gewünschte Karte (`initialMapId`) wird direkt als erste aktive Karte gewählt, kein späteres Umschalten. Kartenwechsel: Personen+Verbindungen parallel geladen, pro Karte im `swrCache` (`oikos-map:<id>`, `oikos-places:<id>`) → Wechsel rendert sofort, aktualisiert still; `usePlaces` liefert ebenfalls `dataMapId`. Routenwechsel `/map/A → /map/B` (gleiche Instanz) schaltet per Effekt auf `initialMapId` um. `ProfileView` nutzt `useOikosMaps({ skipLoad: true })` (nur Mutationen, kein Laden/Sync).
- **Lektion:** Eine Funktion, die nie live angelegt wurde, zeigt sich nur als leere Karte (RPC-Fehler landet in der Konsole) – nach jeder Migration `pg_proc`/Zähler live prüfen. Supabase-MCP: einzelne `execute_sql`-Aufrufe mit `DROP TRIGGER/FUNCTION` liefen in ein 60-s-Timeout; `CREATE OR REPLACE`/`ALTER … DROP CONSTRAINT` gingen durch → Funktionen per Wrapper/neuem Namen ersetzen, DDL nie parallel absetzen. `phase75` ist durch `phase76_siblings_map_public.sql` ersetzt (zuerst ausführen/prüfen, ob live schon vorhanden).

## Nav-/Weltkarten-Overlap nur in TestFlight (Sep. 2026) – zwei echte Ursachen

1. **Doppelte Viewport-Höhe:** `App.jsx` gibt dem äußeren Container `h-[100dvh]` + `padding-top: env(safe-area-inset-top)`. Shell/Seiten darin hatten nochmal `100dvh` → in der iOS-App ragte alles ~59pt (Dynamic Island) unten aus dem Bild, die Weltkarten-Leiste lag über den Nav-Icons. Im Browser ist die Safe-Area 0 → nie reproduzierbar. Fix: innen überall `h-full`/`100%`.
2. **ResizeObserver sah die Safe-Area nicht:** Standard-Beobachtung ist die Content-Box; die Safe-Area steckt im `padding-bottom` der Nav. Greift sie verspätet, bleibt `--bottom-nav-h` dauerhaft zu klein. Fix: `ro.observe(el, { box: 'border-box' })`.

**Lektion:** Native-only Layoutbugs mit simulierten Safe-Areas im Headless-Browser prüfen (Container-Padding 59px oben / 34px unten setzen, `getBoundingClientRect()` gegen `innerHeight` messen) – statt z-index hin und her zu drehen.

## Kaltstart: erste Requests nach Leerlauf 6–20 s – Ursache Backend, Abhilfe Cache + Warmhalten (Sep. 2026)

**Befund (Supabase Edge-/PostgREST-Logs):** Warm antworten die Home-Requests in 50–150 ms, die RPCs selbst brauchen in der DB 1–26 ms. Nach ein paar Stunden ohne Nutzung brauchten beim ersten App-Start aber **alle** Requests 6–20 s (sogar ein simples `friendships`-Select). Zusätzlich: Jede erste Realtime-Verbindung nach Leerlauf weckt den Realtime-Dienst, der Replikations-Slots und `realtime.messages`-Partitionen anlegt – diese DDL feuert das `pgrst_ddl_watch`-Event-Trigger → PostgREST lädt den kompletten Schema-Cache neu (auf der kleinen Instanz 1–27 s, ~350 Reloads in 4 Wochen). Genau in diesen Fenstern hingen die Requests.

**Fix/Abmilderung:**
- `src/lib/swrCache.js`: Stale-while-revalidate-Cache (Speicher + localStorage, pro User, beim Logout geleert). Home, Gebete, Profil, Chats, Communities, Weltkarte rendern sofort den letzten Stand und aktualisieren still. Fehlgeschlagene Requests überschreiben den Cache **nie** mit leeren Listen (Fetcher werfen bei `error`).
- `useAuth`: gespeicherte Session synchron aus localStorage → App rendert sofort, statt auf den Token-Refresh (nach >1 h der Normalfall) zu warten.
- `realtime.js`: Realtime-Abos erst 4 s nach App-Start, damit der Realtime-Kaltstart nicht mit den ersten Queries konkurriert.
- `useProfileTabs`: 6 unabhängige Bereiche parallel statt ~10 Round-Trips in Reihe. Bibel: Kapitel-Cache (LRU, 30 Kapitel) + letzte Leseposition lokal; eigene Marker nicht mehr hinter dem YouVersion-Sync.
- `phase72_keep_warm.sql`: pg_cron pingt alle 4 Min. PostgREST + Auth über das API-Gateway.
- Schriften lokal gebündelt (`src/fonts.css`) statt Google Fonts (render-blockierender externer Request, DSGVO).

**Lektion:**
- Bei „erster Start langsam" die **Edge-Logs nach Zeit gruppiert** ansehen (`response.origin_time`): Sind *alle* Requests gleichzeitig langsam, liegt es am Backend-Kaltstart, nicht an einzelnen Queries.
- Die dauerhafte Lösung ist mehr Compute (Supabase → Settings → Compute). Client-seitig hilft nur: sofort aus Cache rendern, nichts Wichtiges hinter Realtime oder Token-Refresh blockieren.
- **Wasserfälle sind nach Leerlauf doppelt teuer:** jeder nacheinander laufende Request zahlt die Kaltstart-Latenz erneut. Home-Community-Tab hatte z. B. 6 Requests in Reihe für „Geschwister-Vorschläge" → jetzt `get_people_you_may_know()` (phase76) + Cache; „Entdecken" → `get_public_communities()`; eigene Communities zählen Mitglieder per eingebettetem `community_members(count)`. Für öffentliche/fremde Communities **kein** eingebetteter Count – RLS verbirgt dort die Mitgliederzeilen (Ergebnis 0), dafür SECURITY-DEFINER-RPC.
- **Gebete-Feed/Feed/Geschwister (phase77):** Gebete-Feed hatte bis zu 7 Requests in Reihe (Oikos: Maps→Personen→Anliegen; Kontext: Person→Map→Besitzer; Geteilt/Communities: Mitgliedschaft→Anliegen). Jetzt `get_own_oikos_prayers`, `get_prayer_context`, `get_prayer_engagement` (alle SECURITY INVOKER → RLS bleibt) und Mitgliedschafts-Vorabqueries entfallen, weil die RLS-Policies ohnehin nur eigene Chats/Communities liefern. **Vor dem Entfernen einer Vorab-Query die Policy per `pg_policies` prüfen.** `DROP FUNCTION` per MCP hing (Timeout) – neue Funktionsvariante unter neuem Namen anlegen (`get_public_communities_full`) statt Rückgabetyp zu ändern. Feed (`useFeed`), Freundesliste, Geschwister-Tab, Oikos-Maps, eigene Gebete und Gebetslisten rendern jetzt aus dem swrCache.
- Neue Hooks für Haupt-Tabs: Startwert aus `readCache`, nach Erfolg `writeCache`, bei Fehler alten Stand behalten. Formulare (z. B. SettingsView) **nicht** aus dem Cache befüllen – das spätere Eintreffen frischer Daten überschreibt sonst Eingaben.

## App Store: Richtlinien-Pflichtpunkte (Stand Sep. 2026)

- **Nutzerinhalte (1.2):** Melden (`ModerationSheet` → `content_reports`) an Beiträgen, Kommentaren, Gebeten, Chat-Nachrichten, Profilen; **Blockieren** (`user_blocks`, `phase71_user_blocks.sql`, RESTRICTIVE-RLS blendet Inhalte in beide Richtungen aus; SECURITY-DEFINER-RPCs filtern explizit über `is_blocked_pair()`); Zustimmung zu Nutzungsbedingungen mit Null-Toleranz bei der Registrierung. Neue Tabellen mit Nutzerinhalten → ebenfalls eine „Hide blocked users"-Policy anlegen, neue SECURITY-DEFINER-RPCs, die fremde Inhalte liefern → `is_blocked_pair()` filtern.
- **Datenschutz (5.1.1):** `/privacy` und `/terms` sind öffentliche Routen (URLs für App Store Connect). Betreiberangaben kommen aus `VITE_LEGAL_NAME`, `VITE_LEGAL_ADDRESS`, `VITE_SUPPORT_EMAIL`. Privacy Manifest: `ios/App/App/PrivacyInfo.xcprivacy`.
- **Native vs. Web:** `src/lib/platform.js` (`isNativeApp`, `publicOrigin()`). In der App ist `window.location.origin` = `capacitor://localhost` → nie für geteilte Links/E-Mail-Redirects verwenden. OAuth-Redirect-Flows (YouVersion) funktionieren in der App nicht → dort ausgeblendet (außerdem 4.8 „Mit Apple anmelden").
- **KRITISCH – Migrationen wirklich ausführen:** phase44/45 lagen im Repo, waren aber nie in der DB → jeder App-Start produzierte einen 400er. Nach neuen Migrationen prüfen, ob Spalten/Funktionen live existieren (information_schema / Postgres-Logs „does not exist").

## iOS App Store: Capacitor + Fastlane match + GitHub Actions macOS-Runner (kein Mac nötig)

**Ausgangslage (Sep. 2026):** Reine Vite/React-Web-App, Apple-Developer-Account vorhanden, aber kein Mac – Xcode kann nicht lokal laufen.

**Lösung:** `ios/App` ist jetzt ein Capacitor-iOS-Projekt (`npx cap add ios`, App-ID `app.oikos.mobile`, Capacitor 8 → **Swift Package Manager**, kein CocoaPods/Podfile). Bauen + Signieren + Hochladen läuft komplett **nicht-interaktiv** über `.github/workflows/ios-release.yml` (macOS-14-Runner) + `ios/App/fastlane/Fastfile` (Lane `beta`):
- Signierung über `fastlane match` (Typ `appstore`), authentifiziert per **App Store Connect API Key** – kein Apple-ID-Passwort/2FA nötig, funktioniert deshalb aus CI heraus vollautomatisch, auch beim allerersten Lauf.
- Zertifikate/Profile landen in einem separaten privaten Git-Repo (`MATCH_GIT_URL`), verschlüsselt mit `MATCH_PASSWORD`.
- Upload nach TestFlight via `upload_to_testflight`.

**Nötige GitHub-Secrets** (Repo → Settings → Secrets and variables → Actions):
`APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_CONTENT` (Base64 des `.p8`-Keys), `MATCH_GIT_URL`, `MATCH_GIT_BASIC_AUTHORIZATION` (Base64 `user:PAT` fürs Match-Repo), `MATCH_PASSWORD`, plus die Vite-Env-Vars `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_GOOGLE_MAPS_API_KEY`. Optional Repo-Variable `APP_IDENTIFIER` (Default `app.oikos.mobile`).

**Workflow starten:** GitHub → Actions → „iOS TestFlight Release" → „Run workflow" (manueller Trigger, `workflow_dispatch`).

**Offen/manuell (kann nicht von Claude erledigt werden):** App-ID + App-Store-Connect-App-Eintrag anlegen, API-Key erzeugen, Match-Repo anlegen, echtes App-Icon (`ios/App/App/Assets.xcassets/AppIcon.appiconset`, aktuell Capacitor-Platzhalter) + Store-Listing (Screenshots, Beschreibung, Datenschutzerklärung, Altersfreigabe) sowie die finale Einreichung zur Review in App Store Connect.

**Lektion:** Ein fehlender Mac blockiert nicht den gesamten iOS-Release-Weg – `fastlane match` mit App-Store-Connect-API-Key-Auth plus ein macOS-GitHub-Actions-Runner deckt Signierung, Build und Upload vollständig ab, ohne dass irgendwo eine interaktive Apple-ID-Anmeldung nötig wird.

## Mobil weiterhin langsam trotz weniger Requests: Home zog heimlich den Google-Maps-Loader mit

**Problem:** Nach den Request-Reduzierungen (siehe Eintrag unten) fühlte sich die App auf dem Handy trotzdem noch langsam an. Ursache war kein Netzwerk-/Query-Problem mehr, sondern Bundle-Gewicht: `HomeCommunityTab.jsx` (**statisch** von der eagerly geladenen `Home.jsx` importiert) importierte `{ CreateCommunitySheet, JoinCommunityModal }` **statisch** aus `pages/FriendsView.jsx` – einer 2200-Zeilen-Datei mit Feed/Chat/Community-Logik. Ein statischer Import zwingt den Browser, das komplette Zielmodul zu laden und auszuführen, *bevor* das importierende Modul fertig ist – unabhängig davon, ob `lazy()`/`Suspense` irgendwo anders in der Kette verwendet wird. Da `CreateCommunitySheet` zusätzlich `AddressAutocomplete` (→ `@react-google-maps/api`, ~161 kB / 37 kB gzip) einbindet, lud **jeder** App-Start diesen kompletten Google-Maps-Loader mit – obwohl der Community-Tab auf Home gar nicht der Standard-Tab ist und die Sheets nur nach einem Tap auf "Erstellen"/"Beitreten" gebraucht werden. Ein vorheriger Fix-Versuch (`preloadLandingRoute` in `vite.config.js`) hatte das Symptom schon dokumentiert, aber nur die *Preload-Priorität* entschärft – am eigentlichen Zwangsimport änderte das nichts.

**Fix:**
- `CreateCommunitySheet`/`JoinCommunityModal` aus `FriendsView.jsx` in eine eigene Datei `src/components/community/CommunitySheets.jsx` ausgelagert (dedupliziert `FriendsView.jsx` gleich mit).
- `HomeCommunityTab.jsx` lädt beide jetzt über `lazy(() => import(...))` + `<Suspense>` – der Google-Maps-Loader wird erst angefordert, wenn eines der beiden Sheets tatsächlich öffnet.
- `Home.jsx` lädt `HomeCommunityTab` selbst jetzt ebenfalls lazy (vorher statischer Import, obwohl der Community-Tab beim ersten Render meist gar nicht sichtbar ist).
- Effekt: Home-Chunk 27,6 kB → 19,1 kB gzip; `AddressAutocomplete`/Google-Maps-Bundle (161 kB / 37 kB gzip) komplett aus Homes kritischem Pfad entfernt.

**Lektion:**
- Ein Component-Baum, der teilweise `lazy()` nutzt, ist **nicht automatisch leichtgewichtig** – ein einziger *statischer* Import irgendwo in der Kette (auch tief verschachtelt) zieht das Zielmodul trotzdem eager mit rein. Bei Bundle-Untersuchungen nach genau solchen Querimporten suchen: `grep -rn "from '.*/pages/" src/components`.
- Named Exports aus einer Seiten-Datei (`pages/*.jsx`) heraus an anderer Stelle zu importieren ist ein Warnsignal – wenn ein Unterkomponente wie ein Sheet/Modal auch von woanders gebraucht wird, gehört sie in eine eigene Datei außerhalb von `pages/`, nicht als Named Export einer Route.
- `npm run build` und die Chunk-Größen in der Ausgabe sind der schnellste Weg, sowas zu entdecken – ein unerwartet großer oder unerwartet in einem Chunk gelandeter Import (hier: Google Maps im `Home`-Chunk) fällt dort sofort auf.

## Home-Dashboard: 28+ Requests durch serverseitige Views/RPCs auf ~5 reduziert

**Problem:** Auch nach dem RLS-Fix (siehe Eintrag unten) lud die Home-Seite beim ersten Rendern noch 28+ einzelne Supabase-Requests: `usePrayerGoals` lief als 2 Vorab-Queries (Community-/Freundschafts-IDs) + 5 parallele visibility-Queries (public/mine/specific/community/siblings) = 7 Requests; `useConversations` – auf Home nur für ein `hasUnread`-Badge genutzt – lud bis zu 9 Requests (Mitgliedschaften → Konversationen je Typ → Nachrichten/Gegenüber/Community-Mitgliedschaften → Profile); `TopPrayerToday` brauchte 3 Requests (2 parallele Ranking-Queries, dann eine dritte, vom Ranking abhängige Kandidaten-Query); die Profil-Vervollständigungs-Karte zog über `useProfile` (4 Requests) + `useFriendships` (2 Requests) weitere 6 Requests nur für ein paar Booleans/Zahlen.

**Fix (`supabase/phase64_home_dashboard_rpcs.sql`):** Die Visibility-/Ranking-Logik dorthin verlagert, wo sie ohnehin schon existiert oder klar serverseitig gehört:
- `my_prayer_goals` – eine View (`security_invoker = true`, damit die bestehende RLS-Policy "Read prayer_goals" weiter pro Nutzer greift) mit einem `bucket`-Label (`mine`/`public`/`community`/`shared`) statt 5 einzelner visibility-Queries. Die RLS-Policy implementierte exakt dieselbe OR-Logik ohnehin schon – ein ungefilterter Select auf der View liefert dieselbe Ergebnismenge in einem Request.
- `get_my_conversations()` – eine RPC mit LATERAL JOINs, die pro Konversation letzte Nachricht, Gegenüber/Community/Aktivität und ein fertig berechnetes `unread` liefert.
- `has_unread_conversations()` – eine eigene, sehr leichte RPC (`select bool_or(unread) from get_my_conversations()`) für Home, das nur das Badge-Bit braucht, nicht Nachrichteninhalte/Profile/Community-Namen.
- `get_top_prayer_today()` – Ranking (Logs+Kommentare von heute) und Kandidatenauswahl in einer Query statt 2+1 Requests mit echter Abhängigkeit dazwischen.
- `get_profile_completion_status()` – Bio/Avatar/Standort/People-Count/Freundschaftsstatus in einer RPC statt `useProfile` + `useFriendships` (6 Requests) zu kombinieren.

**Lektion:**
- Wenn eine RLS-Policy schon die komplette Sichtbarkeits-Logik (eigene ODER public ODER Community-Mitglied ODER ...) abbildet, braucht der Client dieselbe Logik **nicht noch einmal** über mehrere gefilterte Queries nachzubauen – ein einzelner ungefilterter Select (ggf. über eine dünne View mit `security_invoker = true`) reicht.
- Prüfen, ob eine Seite wirklich die volle Datenform eines geteilten Hooks braucht, oder nur ein einzelnes Bit (Beispiel: Home brauchte für's Chat-Badge nur `hasUnread`, nicht die komplette Konversationsliste mit Nachrichteninhalten – dafür lohnt sich eine eigene, schlanke RPC statt des vollen Hooks).
- Mehrstufige Abhängigkeiten (Query A liefert IDs für Query B) lassen sich oft in eine einzige SQL-Funktion mit CTEs/LATERAL JOINs verlagern, statt sie als sequenzielle Client-Requests nachzubilden.

## Langsamer erster Seitenaufbau: RLS-Policies waren die Hauptursache, nicht Vercel/Supabase-Plan

**Problem (bis Aug. 2026):** Die App fühlte sich beim ersten Öffnen sehr langsam an, unabhängig davon, wie viel client-seitiges Caching/Parallelisieren in den Hooks schon gemacht wurde (siehe `useAuth`-Eintrag unten). Der Supabase Performance Advisor zeigte den eigentlichen Grund: **152 RLS-Policies** riefen `auth.uid()` direkt in `USING`/`WITH CHECK` auf, statt es als `(select auth.uid())` zu wrappen. Postgres wertet einen nackten Funktionsaufruf dort für **jede geprüfte Zeile neu** aus, statt ihn einmal pro Query zu cachen (InitPlan). Dazu kamen **225 Fälle von mehreren permissiven Policies** auf derselben Tabelle/Aktion (u.a. exakte Duplikate wie `notif_select` + `select own notifications` auf `notifications`) – Postgres muss dann alle davon pro Zeile auswerten – sowie **83 fehlende Indizes auf Foreign-Key-Spalten** (`community_members.user_id`, `messages.sender_id`, `friendships.addressee_id`, `personal_prayer_requests.owner_id`, ...), die genau die Spalten sind, über die die App-Hooks filtern/joinen.

Das betraf praktisch jede Tabelle, die beim App-Start oder Navigieren angefasst wird (profiles, friendships, notifications, conversations, messages, community_members, prayer_goals, personal_prayer_requests, world_map_activities, ...). Bei ~15–25 Supabase-Abfragen pro Seitenaufbau addierte sich das zu spürbaren Sekunden – **nicht** der Supabase-Free-Plan oder Vercel als Hosting waren die Ursache, und es gibt keine YouVersion-Bible-API-Anbindung im Code (nur DB-Spalten `bible_reference`/`bible_verse`, keine externen Fetches).

**Fix:** `supabase/phase62_rls_performance_initplan.sql` (alle `auth.uid()` → `(select auth.uid())`, Duplikat-Policies entfernt) und `supabase/phase63_missing_fk_indexes.sql` (fehlende FK-Indizes). Beide idempotent, im Supabase SQL-Editor ausführbar.

**Lektion:**
- Bei "die App ist langsam" **zuerst den Supabase Performance Advisor prüfen** (`get_advisors` mit `type: "performance"` bzw. Dashboard → Advisors), bevor man Client-Code optimiert. Client-seitiges Query-Batching/Caching (Modul-Caches, `Promise.all` statt serieller Waterfalls) hilft, behebt aber nicht das Grundproblem, wenn jede einzelne Query durch ineffiziente RLS langsam ist.
- Jede neue RLS-Policy mit `(select auth.uid())` statt nacktem `auth.uid()` schreiben.
- Vor dem Anlegen einer neuen Policy prüfen, ob für dieselbe Tabelle/Aktion schon eine passende existiert – nicht einfach eine weitere permissive Policy stapeln.
- Bei neuen Foreign-Key-Spalten direkt einen Index mitanlegen, wenn die Spalte in `.eq()`/`.in()`/`.or()`-Filtern verwendet wird.

## KRITISCH: Supabase-Spalten müssen vor Nutzung existieren

**Problem:** Wenn eine Spalte in einem `supabase.from('table').update({...})` Payload enthalten ist, die in der Datenbank **nicht existiert**, schlägt das **gesamte Update fehl** – alle anderen Felder werden ebenfalls nicht gespeichert. Der Fehler lautet:

```
Could not find the 'column_name' column of 'table' in the schema cache
```

**Ursache im Oktober 2025:** `birthday`, `show_birthday`, `gender`, `church_name` wurden im Frontend (ProfileView.jsx) als Formularfelder implementiert, aber **nie als Migration in der Datenbank angelegt**. Dadurch scheiterte jedes Profil-Speichern.

**Lektion:**
- Bevor ein neues Feld in einem Supabase `update()` / `insert()` Payload ergänzt wird, prüfen, ob die Spalte in den Migration-Dateien unter `supabase/` existiert.
- Migration-Dateien sind in `supabase/phase*.sql`.
- Neue Spalten → neue Migration anlegen (z.B. `supabase/phase22_missing_profile_columns.sql`) und im Supabase SQL-Editor ausführen.
- Niemals Frontend-Felder und DB-Spalten auseinanderlaufen lassen.

**Fix:** `supabase/phase22_missing_profile_columns.sql` anlegen und im Supabase Dashboard (SQL Editor) ausführen.

---

## Git-Strategie: Feature-Branch nach Squash-Merge

Wenn ein Feature-Branch per Squash-Merge in `main` gelandet ist und der Branch danach weiterentwickelt wurde, kann `git rebase` oder `git push` fehlschlagen, weil die Commit-Historien divergieren.

**Lösung:** Geänderte Dateien cherry-picken statt rebasen:
```bash
git checkout origin/main -b temp-fix
git checkout feature-branch -- src/path/to/changed/file.jsx
git commit -m "..."
git push -u origin temp-fix:main
```

---

## Deployment

- Vercel deployed automatisch von `main` → https://oikosapp.net/ (die alte Adresse oikos-app-tau.vercel.app bleibt für Bestandsnutzer aktiv, wird aber nie mehr als Link-Ziel erzeugt: `publicOrigin()` in `src/lib/platform.js` liefert immer `oikosapp.net`)
- Feature-Branches haben eigene Preview-URLs (Vercel Dashboard → Deployments)
- Alle Änderungen direkt auf `main` pushen (die App hat noch keine aktiven User)

---

## Supabase Migrations ausführen

**Dauerregel (Nov. 2026): Claude spielt Migrationen selbst über den Supabase-MCP ein** (`apply_migration`, Projekt „OIKOS APP“) – nicht mehr den Nutzer bitten, sie im SQL-Editor auszuführen. Ablauf:
1. Datei `supabase/phaseNNN_….sql` im Repo anlegen (idempotent: `if not exists`, `create or replace`, `drop policy if exists`) **und** per `apply_migration` live einspielen – Migration vor dem Client-Code, der die Spalte/Funktion braucht.
2. Live prüfen (`information_schema`/`pg_proc`/`pg_policies`), bei neuen RLS-Policies einen Test-Insert als `authenticated` (mit `rollback`) machen und `query_logs` (postgres) auf Fehler ansehen.
3. In `CLAUDE.md` „live eingespielt“ vermerken. DDL nie parallel absetzen; `DROP FUNCTION/TRIGGER` hing per MCP schon (Timeout) → `create or replace`/neuer Name.
Der SQL-Editor bleibt nur Fallback.

---

## Performance: `useAuth` ist ein geteilter Store – nicht wieder aufsplitten

**Problem (bis Aug. 2026):** `useAuth()` legte pro Aufrufstelle eigenen State an, rief `supabase.auth.getSession()` auf und registrierte einen eigenen `onAuthStateChange`-Listener. Bei ~80 Aufrufstellen: ~80 Session-Abfragen + ~80 Listener pro Seitenaufbau. Schlimmer noch: jede Instanz startete mit `user = null`, also lief **jeder** abhängige Hook (`useEffect(..., [user?.id])`) zweimal – einmal ins Leere, einmal mit User. Das verdoppelte praktisch alle Datenabfragen und war die Hauptursache für den langsamen Start.

**Jetzt:** `src/hooks/useAuth.js` ist ein Modul-Store mit `useSyncExternalStore` – eine Session-Abfrage, ein Listener, ein geteilter Zustand. Die API (`{ user, session, loading, login, register, logout, resendVerificationEmail }`) ist unverändert, alle Aufrufstellen bleiben gleich.

**Nebeneffekt:** Weil `App` das Rendern bis `loading === false` blockiert, sehen alle Kind-Komponenten den User jetzt **sofort beim ersten Render**. Der Crash-Typ „Cannot read properties of null (reading 'id')" bei Mount-Effekten ist damit strukturell weg.

**Lektion:** Hooks, die dieselben Daten für viele Komponenten laden (`useCommunities`, `useNotifications`, …), brauchen einen Modul-Cache mit In-Flight-Dedupe – sonst feuert jede Instanz dieselbe Query erneut.

---

## Realtime-Kanäle brauchen eindeutige Namen

`supabase.channel('conversations-realtime')` mit **festem** Namen in einem Hook, der mehrfach gemountet wird: die Instanzen teilen sich einen Kanal, und der erste Unmount (`removeChannel`) killt das Abo für alle noch gemounteten. Kanalnamen deshalb pro Instanz eindeutig machen (`...-${Math.random().toString(36).slice(2)}`). Reloads aus Realtime-Events außerdem debouncen – sonst läuft bei einem Schwall Inserts die komplette Query-Kette pro Event.

---

## `preventDefault()` in Touch-/Wheel-Handlern: native Listener nötig

**Konsolen-Warnung:** `Unable to preventDefault inside passive event listener invocation.`

**Ursache:** React hängt `touchstart`, `touchmove` und `wheel` **passiv** an den Root-Container. `e.preventDefault()` in `onTouchMove` / `onWheel` ist dort wirkungslos und erzeugt nur die Warnung.

**Lösung (siehe `MapCanvas.jsx`):** Handler per `addEventListener(..., { passive: false })` direkt am Element registrieren. Damit der Listener nur einmal registriert wird und trotzdem aktuellen State sieht, den Handler über eine Ref lesen:

```js
const gestureHandlers = useRef({})
gestureHandlers.current.touchMove = handleTouchMove   // jedes Render aktualisieren

useEffect(() => {
  const el = rootRef.current
  const onTouchMove = e => gestureHandlers.current.touchMove(e)
  el.addEventListener('touchmove', onTouchMove, { passive: false })
  return () => el.removeEventListener('touchmove', onTouchMove)
}, [])
```

**Alternative:** Wenn `preventDefault` nur das Scrollen verhindern soll, reicht oft `touch-action: none` im CSS – dann kann der `preventDefault`-Aufruf ganz entfallen (so gelöst beim Zoom-Slider in `WorldMapView.jsx`).

---

## Eingabeleisten/Chat: fix unten an der Bottom-Nav verankern

**Problem:** Eine Chat-Eingabeleiste als normales Flex-Kind (Seite `h-full`/`100dvh` + `flex flex-col`, Leiste als letztes Kind) hängt von der Höhen-Mathematik des Containers ab. Folge: eine **schwarze Lücke** über der Bottom-Nav und die Leiste **verschiebt sich** (z. B. wenn das Textfeld mehrzeilig wird oder die Tastatur aufgeht). Trat zuerst im Chat (`ConversationView`) auf, später erneut auf der Community-Detailseite (`CommunityDetail`).

**Lösung (bewährt, in `ConversationView` + `CommunityDetail`):**
1. Seite muss eine **full-screen route** sein → in `src/App.jsx` zu `isFullScreenRoute` hinzufügen (sonst greift `.mobile-nav-padding` zusätzlich und erzeugt die Lücke).
2. Root-Container: `style={{ height: '100%' }}` + `flex flex-col`, **kein** Nav-Padding am Root. **Nie `100dvh` innerhalb der App-Shell** – der App-Container hat oben `padding: env(safe-area-inset-top)`, eine weitere volle Viewport-Höhe ragt in der iOS-App um die Notch-Höhe (~59pt) unten aus dem Bildschirm (im Browser ist der Wert 0 → Bug nur in TestFlight sichtbar).
3. Eingabeleiste bekommt `className="chat-input-bar"` → `position: fixed; bottom: calc(68px + safe-area)` (genau über der Nav), zentriert, `max-width: 42rem`, `z-index: 35`. Definiert in `src/index.css` (`.chat-input-bar`). Dadurch klebt sie unten und bewegt sich nie.
4. Scrollbare Nachrichtenliste: `paddingBottom: calc(132px + env(safe-area-inset-bottom, 0px))`, damit die letzte Nachricht nicht hinter Leiste + Nav verschwindet.
5. Weitere scrollbare Tabs derselben Seite (ohne fixe Leiste): `paddingBottom: calc(~84px + env(safe-area-inset-bottom, 0px))` für Nav-Freiraum.

**Wiederverwendbare CSS:** `.chat-input-bar` und `.chat-nav-clearance` in `src/index.css`. Referenz-Implementierung: `src/pages/ConversationView.jsx`.

**⚠️ iOS-Safari-Caveat (wichtig!):** `position: fixed`-Leisten können auf iOS Safari beim **Unmount einer SPA-Route** eine schwarze Compositing-Geister-Fläche unten hinterlassen, die **auch auf anderen Seiten bleibt, bis man neu lädt**. Das tritt v. a. auf, wenn die Leiste **bedingt** (in einem Tab) gemountet wird – wie auf der Community-Detailseite (`CommunityDetail`). **Lösung dort:** KEINE fixed-Leiste, sondern Eingabeleiste **im Fluss** (Flex-Kind) + Root-Container `style={{ height: '100dvh', paddingBottom: 'var(--bottom-nav-h, 64px)' }}`.

**Exakte Nav-Höhe:** `BottomNav.jsx` misst die echte Nav-Höhe (inkl. Safe-Area) per `ResizeObserver` und schreibt sie als CSS-Variable **`--bottom-nav-h`** auf `document.documentElement`. Für Bottom-Insets (z. B. Chat-Seiten ohne fixe Leiste) `var(--bottom-nav-h, 64px)` nutzen – so bleibt in Dark Mode keine schwarze Rest-Lücke. (Die fixe `.chat-input-bar` ist weiterhin okay für **dedizierte Vollbild-Chatseiten** wie `ConversationView`, die selten unmounten.)

---

## Gebete: EIN Modell, EINE Karte (ab Phase 57)

**Vorher:** Gebete wurden an fünf Stellen unterschiedlich gerendert und an drei Stellen unterschiedlich gespeichert. Community-Gebete waren gar keine Gebete, sondern Chat-Nachrichten (`messages.type='prayer_request'`) mit einem Zähler im **localStorage** – also pro Gerät, maximal ein Gebet, für niemanden sonst sichtbar.

**Jetzt:**
- `src/lib/prayerModel.js` normalisiert beide Tabellen zu einem Objekt (`kind: 'oikos' | 'personal'`) und liefert die Tabellen-/Spaltenwahl (`logTable`, `logColumn`, `listColumn`, `noteColumn`). **Nie wieder** `request.person_id ? … : …` an einzelnen Aufrufstellen ausschreiben.
- `src/components/prayer/PrayerCard.jsx` ist die einzige Gebets-Karte (Design: Oikos-Map). `PrayerCardList.jsx` verdrahtet Beten/Kommentar/Liste/Weiterleiten und mountet die Sheets einmal pro Liste.
- Logs + Kommentare kommen gesammelt aus `usePrayerEngagement(prayers)` – nicht pro Karte einzeln nachladen.
- Community-Gebete sind `personal_prayer_requests` mit `visibility='community'` + `visibility_community_id`; zusätzlich wird eine Chat-Nachricht mit `personal_prayer_request_id` gepostet, damit das Gebet im Chat sichtbar bleibt und denselben Zähler bedient.

**Wichtig:** `visibility` hatte einen Check-Constraint auf `('public','siblings','communities','private')`, das Frontend schrieb aber seit jeher `'community'` (Singular). Jedes Community-Gebet scheiterte still am Constraint. Seit `phase57_community_prayers.sql` ist `'community'` der gültige Wert.

**Merksatz:** Zustand, den mehrere Nutzer sehen sollen (Gebets-Zähler, Kommentare), gehört **nie** in den localStorage.

## YouVersion-Rückkehr in die App & Update-Hinweis (Dez. 2026, phase121)

- **Rückkehr:** Der „aus der App“-Merker (Brückenseite → Callback) liegt jetzt in localStorage **und** in einem Cookie auf der Hauptdomain (`markYouVersionFromApp`/`consumeYouVersionFromApp`), weil localStorage pro Origin gilt (Wechsel apex ↔ www/andere Domain verlor ihn → Anmeldung im Browser). Fehlt der Merker auf einem Handy-Browser, fragt `YouVersionCallback` („In der Oikos-App öffnen“ / „Im Browser weitermachen“). Wirkt auch für bereits installierte Apps (Web-Code). Ursache-Verdacht: GitHub-Variable `VITE_PUBLIC_APP_URL` im iOS-Workflow prüfen (muss leer/`https://app.oikosconnect.net` sein).
- **Update-Hinweis:** Tabelle `app_update_config` (pro `ios`/`android`: `latest_version`, `min_version`, `message_de/en`, `store_url`), Komponente `AppUpdatePrompt` (in `GlobalHosts`) vergleicht mit `App.getInfo().version`. Bei jedem Release `latest_version` + Text per SQL anheben. Greift erst in Builds ab der Version mit diesem Code; ältere Apps haben keinen Mechanismus (Notlösung: Aktuelles-„Update“-Karte). **phase121 noch nicht live** (MCP-Freigabe ausstehend).
