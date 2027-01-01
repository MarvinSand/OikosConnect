// Startzeit (Sekunden) jeder Zeile in den mitgelieferten Vorlese-Audios, gemessen an der
// Aufnahme (Wort-Zeitstempel). Ändert sich Text oder Audio, neu messen.
// "§ " am Anfang = Abschnittstitel.
const GLAUBENSBEKENNTNIS = [
  [2.84, "§ Jesus Christus ist mein Herr"],
  [5.54, "Heute bin ich mir bewusst, dass ich nicht mehr selbst lebe, sondern Christus mein Leben ist."],
  [11.72, "Ich definiere mich nur noch über das, was Christus gemacht hat, und lebe durch seine Kraft."],
  [18.28, "Jesus Christus ist mein König, dem ich mich in jedem Lebensbereich unterordne."],
  [23.6, "§ Der Herr ist mein Leben"],
  [25.72, "Sein Leben ist mein Leben geworden."],
  [29.1, "Heute gehört mir alles, was in ihm ist: jede geistliche Segnung der Himmelswelt."],
  [35.26, "Er wird sich mir immer mehr zeigen, wie er ist. Ich erfreue mich an seinem Wesen."],
  [41.54, "Ich weiß, dass er mich bedingungslos liebt und mich annimmt, egal was passiert."],
  [47.9, "Ich kann mit derselben Liebe andere lieben, mit der er mich liebt."],
  [52.28, "§ Der Herr hat mir seinen Geist gegeben"],
  [55.16, "Ich habe die Salbung von dem heiligen Gott."],
  [58.24, "Heute füllt er mich mit Kraft und führt mich in alle Wahrheit."],
  [62.92, "Ich widerstehe dem Teufel, und er flieht von mir."],
  [66.6, "Ich überwinde ihn durch das Blut des Lammes und durch das Wort meines Zeugnisses."],
  [72.12, "„Durch Christus habe ich Autorität und lebe in Freiheit, denn der Feind hat keine Macht über mich."],
  [79.54, "Ich habe keine Angst vor dem Teufel, sondern er vor mir."],
  [83.44, "§ Der Herr ist mein Friede"],
  [85.66, "Heute brauche ich mich um nichts zu sorgen."],
  [88.72, "Ich trage seine Ruhe in mir und gebe alles bei ihm ab, denn er will für mich sorgen."],
  [95.18, "Er wird mich niemals verlassen oder aufgeben."],
  [98.62, "Heute geht seine Gegenwart mit mir und gibt mir Ruhe."],
  [102.4, "§ Die Freude am Herrn ist meine Stärke"],
  [105.6, "Heute werde ich mich in ihm freuen und in allen Umständen dankbar sein."],
  [110.9, "Sein Lobpreis wird auf meinen Lippen sein."],
  [113.96, "Ich liebe meinen Ehepartner und andere Menschen so, wie Gott mich liebt.“"],
  [118.94, "§ Der Herr ist mein Arzt"],
  [121.06, "Durch seine Striemen bin ich geheilt, denn er hat meine Schwachheiten und Krankheiten getragen."],
  [127.26, "Er ist meine Gesundheit und mein Heil. Deshalb spreche ich heute seine Gesundheit und seine Heilung über mein Leben aus."],
  [136.28, "In seinem Namen widerstehe ich aller Krankheit."],
  [140.3, "Ich habe keine Angst mehr, sondern vertraue Gott, dass er sich um mich kümmert."],
  [145.54, "§ Der Herr ist mein Versorger"],
  [147.76, "Er ist mein Hirte und mir wird nichts mangeln."],
  [151.42, "Heute lässt er seine Gnade auf mich überfließen, sodass ich jederzeit alles habe, was ich brauche und noch mehr, sodass mein Umfeld dies merkt und davon abbekommt."],
  [162.74, "Der Herr füllt jedes Bedürfnis in mir aus. Dadurch bewirkt er göttliche Werke durch mich, die nicht mehr von meiner menschlichen Kraft abhängig sind."],
  [172.42, "Heute erlebe ich, wo der Herr auf mich wartet, was er vorbereitet hat, damit ich dort hineintreten kann."],
  [179.26, "§ Der Herr ist mein Sieg"],
  [181.5, "Er führt mich allezeit im Triumphzug in Christus umher."],
  [185.7, "Heute werde ich als Überwinder leben. Angst, Stolz, Wut und Selbstgerechtigkeit haben in meinem Leben keinen Platz mehr. Stattdessen regiert die Freude, die Liebe, die Geduld und der Friede durch den Heiligen Geist in mir."],
  [203.18, "Auch in alltäglichen Lebensbereichen überwinde ich: Hunger, Müdigkeit."],
  [208.66, "§ Der Herr ist meine Gerechtigkeit"],
  [211.54, "Durch sein Blut hat er mich von meinen Sünden gereinigt und mich in seinen Augen vollkommen annehmbar gemacht."],
  [219.44, "Heute werde ich nicht mehr auf die Sünde schauen, sondern auf den Vater im Himmel."],
  [225.24, "Die Gerechtigkeit ist nicht abhängig von meinen Taten, sondern von dem, was der Herr getan hat. Das sind unverdiente Geschenke, Gnade, die ich gerne annehme und anwende."],
]

const CUES = {
  '/audio/glaubensbekenntnis.mp3': GLAUBENSBEKENNTNIS,
}

export const lineKey = body => String(body || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

const cache = new Map()

// Aus [[Sekunde, Text], …] die Zeilen für den Mitlese-Player:
// { items: [{ i, start, end, section, label, key, isTitle }], sections, total }.
export function buildCues(raw, duration) {
  const sections = []
  const items = raw.map(([start, text], i) => {
    const isTitle = text.startsWith('§ ')
    const label = text.replace(/^§\s*/, '')
    if (isTitle) sections.push({ label, start, first: i })
    return { i, start, end: raw[i + 1]?.[0] ?? duration ?? start + 8, section: sections.length - 1, label, key: lineKey(text), isTitle }
  })
  return { items, sections, total: items[items.length - 1].end }
}

// Zeiten eines mitgelieferten Audios oder null.
export function creedCues(path, duration) {
  const raw = CUES[path]
  if (!raw) return null
  if (!cache.has(path)) cache.set(path, buildCues(raw, duration))
  return cache.get(path)
}

// Index der Zeile, die bei Sekunde `sec` gesprochen wird (-1 = Titel davor).
export function cueAt(items, sec) {
  let found = -1
  for (const it of items) { if (it.start - 0.2 <= sec) found = it.i; else break }
  return found
}
