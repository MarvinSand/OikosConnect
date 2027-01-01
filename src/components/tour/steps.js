import { tr } from '../../i18n'
import { getFeatures, ref } from '../../lib/features'

// Stationen der App-Tour. Die Seite ist immer ganz zu sehen und lässt sich scrollen.
//   path    Seite dahinter            tab    Knopf in der Navigation, der mitleuchtet
//   go      vorher selbst auf `tab` tippen (nur vorwärts)
//   target  hervorgehobenes Element, der Rest wird dunkler; `page` = nur dorthin scrollen
//   pan     fährt die Seite einmal von selbst ab
//   hint    Zeile „Probier es aus“
//   task    'map' = eigenes Fenster (TourMapTask), 'verse' = Vers antippen; danach gilt `done`
//   lift    Karte höher, damit die Knöpfe der Weltkarte darunter frei bleiben
//   free    was sich auf der Seite wirklich antippen lässt (sonst nur scrollen)
// Vision und Bibelstellen kommen aus lib/features.js.
export function getSteps() {
  const f = Object.fromEntries(getFeatures().map(x => [x.key, x]))
  return [
    {
      key: 'home', path: '/', tab: '/', pan: true, title: tr('Deine Startseite'),
      text: tr('Hier siehst du, was heute wichtig ist: deine Gebetsserie, die Frage des Tages und Neuigkeiten.'),
      vision: tr('Oikos Connect soll dich nicht festhalten, sondern losschicken: ins Gebet, in Gottes Wort und zu Menschen. Deshalb beginnt dein Tag hier mit dem Wesentlichen.'),
      why: tr('Jesus sagt, worauf wir zuerst schauen sollen. Alles andere ordnet sich dahinter ein.'),
      verse: { ...ref('MAT', 6, 33), text: tr('Trachtet am ersten nach dem Reich Gottes und nach seiner Gerechtigkeit, so wird euch solches alles zufallen.') },
    },
    { ...f.live, path: '/', tab: '/', target: '[data-tour="live"]', text: tr('Jede Minute beten alle für dasselbe Anliegen. Du kannst jederzeit dazukommen.') },
    { ...f.chat, path: '/', target: '[data-tour="chats"]', text: tr('Hier findest du deine Nachrichten. Schreibe Geschwistern oder schicke eine Sprachnachricht.') },
    { ...f.community, path: '/?tab=community', tab: '/', pan: true, text: tr('Finde Geschwister und Gruppen oder gründe eine eigene, zum Beispiel für deinen Hauskreis.') },
    { ...f.feed, path: '/friends?tab=feed', tab: '/friends', go: true, pan: true, text: tr('Gebete, Zeugnisse, Fragen und Bibelverse von Geschwistern, alles in einem Feed. Du bestimmst selbst, was hier erscheint.') },
    { ...f.mode, path: '/prayers', tab: '/friends', title: tr('Gebete'), text: tr('Teile, was dich bewegt, und bete für andere. Im Gebetsmodus geht das ganz ohne Ablenkung.') },
    { ...f.world, path: '/worldmap', tab: '/worldmap', go: true, lift: true, text: tr('Entdecke Geschwister, Events und Gemeinden. Du entscheidest, ob und wie genau man dich sieht.'), hint: tr('Verschiebe die Karte und sieh dich um.') },
    {
      ...f.bible, path: '/bible', tab: '/bible', go: true, text: tr('Lies in vielen Übersetzungen, markiere Verse und finde verwandte Stellen.'),
      task: 'verse', free: '[data-verse], .verse-action-bar', hint: tr('Probier es aus: Tippe auf einen Vers.'),
      done: { title: tr('Genau so!'), text: tr('Wähle eine Farbe, wenn du den Vers markieren möchtest. Dort kannst du ihn auch teilen oder eine Notiz schreiben.'), chip: tr('Vers ausgewählt') },
    },
    { ...f.study, path: '/bible?tab=studies', tab: '/bible', text: tr('Gleich nebenan: Trefft euch per Video, lest dieselbe Stelle und tauscht euch in kleinen Gruppen aus.') },
    {
      ...f.map, path: '/profile', tab: '/profile', go: true, target: '[data-tour="profile-tabs"]', page: true,
      text: tr('Das Herz der App: Du zeichnest die Menschen aus deinem Umfeld ein und betest gezielt für sie.'),
      task: 'map',
      done: { title: tr('Das ist deine Oikos Map'), text: tr('Du in der Mitte, um dich herum die Menschen, für die du betest.'), chip: tr('Menschen eingetragen') },
    },
    { ...f.creeds, path: '/profile?tab=creeds', tab: '/profile', target: '[data-tour="profile-tabs"]', page: true, text: tr('Sprich jeden Tag aus, wer du in Christus bist. Du kannst dir alles vorlesen lassen und Zeile für Zeile mitlesen.') },
  ]
}

export const getWelcome = () => ({
  text: tr('Oikos ist griechisch und heißt Haus und Familie. Genau das sind wir: Menschen, die zu Jesus gehören, füreinander beten und das Evangelium weitergeben.'),
  verse: { ...ref('EPH', 2, 19), text: tr('So seid ihr nun nicht mehr Gäste und Fremdlinge, sondern Bürger mit den Heiligen und Gottes Hausgenossen.') },
})
export const getEnd = () => ({
  text: tr('Jetzt kennst du alle Bereiche. Fang klein an: ein Mensch, ein Gebet, ein Vers.'),
  verse: { ...ref('MAT', 28, 20), text: tr('Und siehe, ich bin bei euch alle Tage bis an der Welt Ende.') },
})
