import { tr } from '../../i18n'
import { getFeatures, ref } from '../../lib/features'

// Stationen der App-Tour. `path` = Seite dahinter, `target` = hervorgehobenes Element
// (sonst die ganze Seite), `tab` = Knopf in der Navigation, der mitleuchtet,
// `top` = Seite vorher nach oben rollen.
// Vision und Bibelstellen kommen aus lib/features.js (`feature`).
export function getSteps() {
  const f = Object.fromEntries(getFeatures().map(x => [x.key, x]))
  return [
    {
      key: 'home', path: '/', tab: '/', top: true, title: tr('Deine Startseite'),
      text: tr('Hier siehst du auf einen Blick, was heute wichtig ist: deine Gebetsserie, die Frage des Tages, Neuigkeiten und Events.'),
      vision: tr('Oikos Connect soll dich nicht festhalten, sondern losschicken: ins Gebet, in Gottes Wort und zu Menschen. Deshalb beginnt dein Tag hier mit dem Wesentlichen.'),
      why: tr('Jesus sagt, worauf wir zuerst schauen sollen. Alles andere ordnet sich dahinter ein.'),
      verse: { ...ref('MAT', 6, 33), text: tr('Trachtet am ersten nach dem Reich Gottes und nach seiner Gerechtigkeit, so wird euch solches alles zufallen.') },
    },
    { ...f.map, path: '/profile', tab: '/profile', target: '[data-tour="profile-tabs"]', page: true, text: tr('Das Herz der App. In deinem Profil zeichnest du die Menschen aus deinem Umfeld ein und betest gezielt für sie.') },
    { ...f.mode, path: '/prayers', tab: '/friends', title: tr('Gebete'), text: tr('Teile, was dich bewegt, und bete für andere. Im Gebetsmodus gehst du Anliegen für Anliegen durch, ganz ohne Ablenkung.') },
    { ...f.live, path: '/', tab: '/', target: '[data-tour="live"]', text: tr('Hier beten wir zur selben Zeit. Jede Minute beten alle für dasselbe Anliegen, und du kannst jederzeit dazukommen.') },
    { ...f.bible, path: '/bible', tab: '/bible', text: tr('Lies in vielen Übersetzungen. Tippe auf einen Vers, um ihn zu markieren, zu teilen oder verwandte Stellen zu finden.') },
    { ...f.study, path: '/bible?tab=studies', tab: '/bible', text: tr('Gleich nebenan: Trefft euch per Video, lest dieselbe Stelle und tauscht euch in kleinen Gruppen aus.') },
    { ...f.creeds, path: '/profile?tab=creeds', tab: '/profile', target: '[data-tour="profile-tabs"]', page: true, text: tr('Sprich jeden Tag aus, wer du in Christus bist. Du kannst dir alles vorlesen lassen und Zeile für Zeile mitlesen.') },
    { ...f.community, path: '/?tab=community', tab: '/', text: tr('Finde Geschwister und Gruppen oder gründe eine eigene, mit Chat, Gebeten, Dokumenten und Challenges.') },
    { ...f.feed, path: '/friends?tab=feed', tab: '/friends', text: tr('Zeugnisse, Fragen und Bibelverse von Geschwistern. Erzähle, was Gott in deinem Leben tut.') },
    { ...f.chat, path: '/', target: '[data-tour="chats"]', text: tr('Oben rechts findest du deine Nachrichten. Schreibe Geschwistern, schicke Sprachnachrichten oder teile ein Gebet.') },
    { ...f.world, path: '/worldmap', tab: '/worldmap', text: tr('Entdecke Geschwister, Events und Gemeinden in deiner Nähe. Du entscheidest selbst, ob und wie genau man dich sieht.') },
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
