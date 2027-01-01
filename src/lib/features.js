import { tr } from '../i18n'
import { formatReferenceLabel } from './bibleLink'
import { widgetsAvailable } from './widgets'

// Alle Bereiche der App mit Kurztext, Vision und biblischem Hintergrund.
// EINE Quelle für den Bereich „Willkommen“ (components/home/WelcomeBanner), das
// Fenster „Mehr lesen“ (components/home/welcome/FeatureSheet) und die App-Tour
// (components/tour/AppTour). Neue Funktion = Eintrag hier + Bild in welcome/scenes.jsx.
// Bibeltext: Luther 1912 bzw. King James (gemeinfrei, wörtlich).

export const ref = (book, chapter, verseStart, verseEnd = null) => ({ book, chapter, verseStart, verseEnd })
export const refLabel = r => formatReferenceLabel(r)

export const GROUPS = [
  { key: 'bible', get label() { return tr('Bibel') } },
  { key: 'pray', get label() { return tr('Beten') } },
  { key: 'together', get label() { return tr('Gemeinschaft') } },
  { key: 'world', get label() { return tr('Weltweit') } },
]

const NEW_UNTIL = Date.UTC(2027, 2, 1) // danach verschwindet „Neu“ von selbst
export const isNew = f => !!f.fresh && Date.now() < NEW_UNTIL

// Als Funktion, damit die Texte immer in der gerade gewählten Sprache kommen
export const getFeatures = () => [
  {
    key: 'study', group: 'bible', fresh: true, to: '/bible?tab=studies',
    title: tr('Bibelstudium'),
    text: tr('Trefft euch per Video und lest gemeinsam dieselbe Stelle.'),
    cta: tr('Bibelstudien ansehen'),
    points: [tr('Per Video oder nur mit Stimme dabei sein'), tr('Alle sehen die Stelle, die die Leitung zeigt'), tr('Zum Austausch in kleine Gruppen aufteilen'), tr('Feste Termine mit Erinnerung')],
    vision: tr('Niemand soll allein über der Bibel sitzen, nur weil gerade kein Hauskreis in der Nähe ist. Wir möchten, dass ihr euch von überall treffen, Fragen stellen und voneinander lernen könnt.'),
    why: tr('Die Christen in Beröa hörten nicht nur zu. Sie prüften jeden Tag gemeinsam in der Schrift, ob es stimmt. Genau das ist Bibelstudium.'),
    verse: { ...ref('ACT', 17, 11), text: tr('… die nahmen das Wort auf ganz willig und forschten täglich in der Schrift, ob sich’s also verhielte.') },
    more: [ref('COL', 3, 16), ref('NEH', 8, 8)],
  },
  {
    key: 'bible', group: 'bible', to: '/bible',
    title: tr('Bibel lesen'),
    text: tr('Markiere Verse, schreibe Notizen und finde verwandte Stellen.'),
    cta: tr('Bibel öffnen'),
    points: [tr('Viele Übersetzungen und Sprachen'), tr('Kapitel anhören und Vers für Vers mitlesen'), tr('Querverweise zu jedem Vers'), tr('Farben, Notizen und Lesezeichen'), tr('Verse als schönes Bild teilen')],
    vision: tr('Alles in dieser App soll aus Gottes Wort kommen und wieder dorthin führen. Deshalb ist die Bibel immer nur einen Tipp entfernt, egal wo du gerade bist.'),
    why: tr('Gottes Wort zeigt uns, wer er ist und wohin der nächste Schritt geht. Es ist Licht für den Alltag, nicht nur für den Sonntag.'),
    verse: { ...ref('PSA', 119, 105), text: tr('Dein Wort ist meines Fußes Leuchte und ein Licht auf meinem Wege.') },
    more: [ref('MAT', 4, 4), ref('JOS', 1, 8), ref('2TI', 3, 16, 17)],
  },
  {
    key: 'creeds', group: 'bible', fresh: true, to: '/profile?tab=creeds',
    title: tr('Bekenntnisse'),
    text: tr('Sprich jeden Tag aus, wer du in Christus bist. Auch zum Anhören.'),
    cta: tr('Bekenntnisse öffnen'),
    points: [tr('Laut bekennen: Deine Stimme hakt jede Zeile ab'), tr('Vorlesen lassen und Zeile für Zeile mitlesen'), tr('Eigene Bekenntnisse schreiben und aufnehmen'), tr('Bekenntnisse von Geschwistern übernehmen')],
    vision: tr('Viele Christen glauben eher ihren Gefühlen als dem, was Gott über sie sagt. Wer seine Wahrheit regelmäßig ausspricht, prägt sie sich ein und kann sie anderen weitergeben.'),
    why: tr('In der Bibel gehören Herz und Mund zusammen: Was wir glauben, sprechen wir auch aus. Du bist ein Kind Gottes und eine neue Schöpfung, und das darfst du sagen.'),
    verse: { ...ref('ROM', 10, 10), text: tr('Denn so man von Herzen glaubt, so wird man gerecht; und so man mit dem Munde bekennt, so wird man selig.') },
    more: [ref('2CO', 5, 17), ref('JHN', 1, 12), ref('2CO', 4, 13)],
  },
  {
    key: 'map', group: 'pray', to: '/profile',
    title: tr('Oikos Map'),
    text: tr('Zeichne die Menschen aus deinem Umfeld ein und bete gezielt für sie.'),
    cta: tr('Zur Oikos Map'),
    points: [tr('Familie, Freunde und Kollegen auf einer Karte'), tr('Zu jeder Person Anliegen festhalten'), tr('Mehrere Karten, zum Beispiel für Familie und Arbeit')],
    vision: tr('Oikos ist griechisch und heißt Haus: deine Familie, deine Freunde, die Menschen, die du jede Woche siehst. Gott hat sie nicht zufällig in dein Leben gestellt. Die Karte hilft dir, keinen von ihnen zu vergessen.'),
    why: tr('Jesus schickte den Geheilten nicht zuerst in die Ferne, sondern nach Hause. Im griechischen Text steht hier das Wort Oikos. So verbreitete sich das Evangelium: von Haus zu Haus, von Mensch zu Mensch.'),
    verse: { ...ref('MRK', 5, 19), text: tr('Gehe hin in dein Haus und zu den Deinen und verkündige ihnen, wie große Wohltat dir der HERR getan und sich deiner erbarmt hat.') },
    more: [ref('ACT', 16, 31), ref('1TI', 2, 1, 4), ref('JHN', 1, 41, 42)],
  },
  {
    key: 'mode', group: 'pray', to: '/prayers?open=mode',
    title: tr('Gebetsmodus'),
    text: tr('Ein Anliegen nach dem anderen, ganz ohne Ablenkung.'),
    cta: tr('Gebetsmodus starten'),
    points: [tr('Aus Listen, Zielen und deiner Oikos Map'), tr('Gebet einsprechen und als Sprachnachricht schicken'), tr('Anliegen merken und eigene Notizen schreiben, die nur du siehst')],
    vision: tr('„Ich bete für dich“ ist schnell gesagt und schnell vergessen. Hier wird daraus ein Gebet, das wirklich stattfindet, und der andere sieht, dass jemand für ihn einsteht.'),
    why: tr('Gott lädt uns ein, füreinander einzutreten, und er verspricht, dass dieses Gebet etwas bewirkt.'),
    verse: { ...ref('JAS', 5, 16), text: tr('… betet füreinander, daß ihr gesund werdet. Des Gerechten Gebet vermag viel, wenn es ernstlich ist.') },
    more: [ref('1TH', 5, 17), ref('MAT', 6, 6), ref('PHP', 4, 6)],
  },
  {
    key: 'live', group: 'pray', fresh: true, to: '/live',
    title: tr('Live-Gebet'),
    text: tr('Jede Minute beten alle für dasselbe Anliegen, egal wo sie sind.'),
    cta: tr('Dabei sein'),
    points: [tr('Sehen, wer gerade mitbetet'), tr('Mit Amen und Chat ermutigen'), tr('Im Sprachraum laut zusammen beten')],
    vision: tr('Irgendwo auf der Welt betet immer jemand. Wir möchten, dass aus vielen einzelnen Gebeten ein gemeinsames wird, zu jeder Uhrzeit und über alle Grenzen hinweg.'),
    why: tr('Jesus hat dem gemeinsamen Gebet eine besondere Zusage gegeben: Er selbst ist dabei. Als Petrus im Gefängnis saß, betete die ganze Gemeinde für ihn, und Gott griff ein.'),
    verse: { ...ref('MAT', 18, 20), text: tr('Denn wo zwei oder drei versammelt sind in meinem Namen, da bin ich mitten unter ihnen.') },
    more: [ref('ACT', 12, 5), ref('MAT', 18, 19)],
  },
  {
    key: 'goals', group: 'pray', to: '/prayers?view=goals',
    title: tr('Gemeinsame Gebetsziele'),
    text: tr('Setzt euch ein Ziel und betet Tag für Tag zusammen darauf hin.'),
    cta: tr('Gebetsziele ansehen'),
    points: [tr('Ziele nach Tagen, Stunden oder Personen'), tr('Der Fortschritt ist für alle sichtbar'), tr('Gebetsketten mit deinen Geschwistern')],
    vision: tr('Allein hört man leicht auf. Zusammen bleibt man dran, trägt sich gegenseitig und freut sich am Ende gemeinsam über das, was Gott getan hat.'),
    why: tr('Vor Pfingsten blieben die ersten Jünger tagelang zusammen und beteten einmütig. Aus diesem Gebet heraus begann die Gemeinde.'),
    verse: { ...ref('ACT', 1, 14), text: tr('Diese alle waren stets beieinander einmütig mit Beten und Flehen …') },
    more: [ref('EPH', 6, 18), ref('ACT', 4, 31)],
  },
  {
    key: 'streak', group: 'pray', fresh: true, to: '/prayer/me',
    title: tr('Gebetsserie'),
    text: tr('Sieh, wie viele Tage in Folge du gebetet hast und für wen.'),
    cta: tr('Mein Gebet öffnen'),
    points: [tr('Ein Gebet am Tag genügt'), tr('Ein verpasster Tag pro Woche ist geschützt'), tr('Rückblick am Ende des Monats')],
    vision: tr('Die Serie ist keine Leistung und macht dich vor Gott nicht besser. Sie ist eine freundliche Erinnerung, damit Gebet zu einer guten Gewohnheit wird.'),
    why: tr('Die Bibel lädt uns ein, im Gebet dranzubleiben, wach und dankbar. Gott freut sich über jedes Gespräch mit dir, auch nach einer Pause.'),
    verse: { ...ref('COL', 4, 2), text: tr('Haltet an am Gebet und wachet in demselben mit Danksagung.') },
    more: [ref('LUK', 18, 1), ref('LAM', 3, 22, 23)],
  },
  // Nur in der App (ab dem Store-Build mit Widgets), im Browser gibt es keine
  ...(widgetsAvailable ? [{
    key: 'widgets', group: 'pray', fresh: true, to: '/settings/widgets',
    title: tr('Widgets'),
    text: tr('Gebete, Bekenntnisse und deine Serie auf Home- und Sperrbildschirm.'),
    cta: tr('Widgets ansehen'),
    points: [tr('Anliegen von allen, deiner Oikos Map oder Geschwistern'), tr('Jede Stunde ein neues Bekenntnis, wenn du magst'), tr('Serie, Vers und Frage des Tages auf einen Blick')],
    vision: tr('Wir schauen oft am Tag aufs Handy. Mit den Widgets erinnert dich genau dieser Blick an Gott und an Menschen, die gerade Gebet brauchen.'),
    why: tr('Gott sagte zu Israel, sie sollen seine Worte dort anbringen, wo sie jeden Tag vorbeikommen: an den Türen ihrer Häuser. Heute ist das oft der Bildschirm in der Hand.'),
    verse: { ...ref('DEU', 6, 9), text: tr('… und sollst sie über deines Hauses Pfosten schreiben und an die Tore.') },
    more: [ref('PSA', 119, 11), ref('JOS', 1, 8)],
  }] : []),
  {
    key: 'community', group: 'together', to: '/?tab=community',
    title: tr('Communities'),
    text: tr('Chat, Gebete, Dokumente und Challenges für euren Hauskreis oder eure Gemeinde.'),
    cta: tr('Communities entdecken'),
    points: [tr('Eigene Gruppe gründen, offen oder privat'), tr('Räume für Sprache und Video'), tr('Dokumente gemeinsam bearbeiten'), tr('Challenges, bei denen ihr euch anspornt')],
    vision: tr('Glaube wächst in Gemeinschaft. Die App ersetzt keine Gemeinde vor Ort. Sie hilft euch, auch zwischen den Treffen verbunden zu bleiben, und Menschen ohne Gemeinde, eine zu finden.'),
    why: tr('Die ersten Christen teilten Lehre, Gemeinschaft, Mahlzeiten und Gebet. Sie blieben beständig, nicht nur einmal in der Woche.'),
    verse: { ...ref('ACT', 2, 42), text: tr('Sie blieben aber beständig in der Apostel Lehre und in der Gemeinschaft und im Brotbrechen und im Gebet.') },
    more: [ref('HEB', 10, 24, 25), ref('JHN', 13, 35)],
  },
  {
    key: 'feed', group: 'together', to: '/friends?tab=feed',
    title: tr('Feed'),
    text: tr('Gebete, Zeugnisse, Fragen und Bibelverse an einem Ort.'),
    cta: tr('Zum Feed'),
    points: [tr('Selbst einstellen, was dich interessiert'), tr('Zeugnisse, Fotos, Videos und Sprachnachrichten'), tr('Mit Herz, Repost und Kommentaren reagieren')],
    vision: tr('Hier geht es nicht um Reichweite, sondern um Gott. Was er in deinem Leben tut, kann genau die Ermutigung sein, die jemand heute braucht.'),
    why: tr('Erzählen, was Gott getan hat, zieht sich durch die ganze Bibel. Zeugnisse stärken den Glauben, deinen eigenen und den der anderen.'),
    verse: { ...ref('PSA', 66, 16), text: tr('Kommet her, höret zu alle, die ihr Gott fürchtet; ich will erzählen, was er an meiner Seele getan hat.') },
    more: [ref('REV', 12, 11), ref('1TH', 5, 11)],
  },
  {
    key: 'chat', group: 'together', to: '/chats',
    title: tr('Nachrichten'),
    text: tr('Schreibe Geschwistern oder schicke eine Sprachnachricht.'),
    cta: tr('Nachrichten öffnen'),
    points: [tr('Sprachnachrichten, Fotos und Dateien'), tr('Gebete und Bibelverse direkt im Chat'), tr('Du bestimmst, wer dir schreiben darf')],
    vision: tr('Echte Beziehungen entstehen im persönlichen Gespräch. Frag nach, wie es jemandem geht, und bete gleich mit.'),
    why: tr('Wir sollen die Last des anderen mittragen. Das geht nur, wenn wir voneinander wissen.'),
    verse: { ...ref('GAL', 6, 2), text: tr('Einer trage des andern Last, so werdet ihr das Gesetz Christi erfüllen.') },
    more: [ref('HEB', 3, 13), ref('PRO', 27, 17)],
  },
  {
    key: 'world', group: 'world', to: '/worldmap',
    title: tr('Weltkarte'),
    text: tr('Entdecke Geschwister und Gemeinden in deiner Nähe und auf der ganzen Welt.'),
    cta: tr('Weltkarte öffnen'),
    points: [tr('Geschwister, Events und Gemeinden auf einen Blick'), tr('Nach Umkreis und Stadt filtern'), tr('Du entscheidest, ob und wie genau man dich sieht')],
    vision: tr('Du bist nicht der einzige Christ in deiner Stadt. Die Karte macht sichtbar, wie groß Gottes Familie ist, und hilft dir, Geschwister ganz in deiner Nähe kennenzulernen.'),
    why: tr('Gott sammelt Menschen aus allen Völkern und Sprachen. Schon jetzt gehören wir zusammen, auch wenn wir uns noch nicht kennen.'),
    verse: { ...ref('REV', 7, 9), text: tr('… eine große Schar, welche niemand zählen konnte, aus allen Heiden und Völkern und Sprachen …') },
    more: [ref('1CO', 12, 26, 27), ref('JHN', 17, 21)],
  },
  {
    key: 'events', group: 'world', to: '/worldmap',
    title: tr('Events'),
    text: tr('Finde Treffen, Lobpreis und Einsätze in deiner Nähe oder erstelle selbst eins.'),
    cta: tr('Events finden'),
    points: [tr('Zusagen und sehen, wer kommt'), tr('Eigener Chat für jedes Event'), tr('Einmalig, wöchentlich oder mit festen Terminen')],
    vision: tr('Am Ende soll dich diese App vom Bildschirm weg zu echten Menschen führen: an einen Tisch, in ein Gebet, auf die Straße.'),
    why: tr('Die ersten Christen trafen sich täglich und aßen miteinander in ihren Häusern. Auch hier steht im griechischen Text das Wort Oikos.'),
    verse: { ...ref('ACT', 2, 46), text: tr('Und sie waren täglich und stets beieinander einmütig im Tempel und brachen das Brot hin und her in Häusern …') },
    more: [ref('HEB', 10, 25), ref('MAT', 28, 19, 20)],
  },
]
