const BLOCKED = 'script,style,iframe,object,embed,link,meta,base,form,input,button,textarea,select,svg,math,template,noscript,img,video,audio,source'
const ALLOWED_ATTRS = new Set(['class', 'v', 'data-verse'])

// Fremdes HTML (Bibel-API) entschärfen: keine aktiven Elemente, nur harmlose Attribute (kein on…, style, href).
function sanitizeDoc(doc) {
  doc.querySelectorAll(BLOCKED).forEach(el => el.remove())
  doc.body.querySelectorAll('*').forEach(el => {
    for (const { name } of [...el.attributes]) if (!ALLOWED_ATTRS.has(name)) el.removeAttribute(name)
  })
}

// YouVersion liefert Kapitel-HTML im Format:
//   <div class="p">
//     <span class="yv-v" v="1"></span><span class="yv-vlbl">1</span>Verstext…
//     <span class="yv-v" v="2"></span><span class="yv-vlbl">2</span>Verstext…
//   </div>
// Die Versgrenze ist nur durch den leeren "yv-v"-Marker gegeben, der Text
// selbst hängt lose daneben. Für Tap-Auswahl + Markierungs-Overlay wird jeder
// Vers hier in einen eigenen <span data-verse="N" class="bible-verse">
// gewrappt – danach lässt sich Vers N direkt per closest('[data-verse]')
// treffen und farblich hinterlegen.
//
// Das Ergebnis landet in dangerouslySetInnerHTML → sanitizeDoc() lässt nur Text-Markup durch.
//
// Poesie (Psalmen etc.) verteilt EINEN Vers über mehrere Zeilen-<div>s
// (class="q1"/"q2"/…) - nur die ERSTE Zeile enthält den "yv-v"-Marker, die
// Fortsetzungszeile(n) haben gar keinen eigenen Marker. `currentVerse` läuft
// deshalb über alle Container hinweg weiter (statt pro Container neu bei
// null zu starten), sonst bleiben Fortsetzungszeilen nach einem Komma/
// Zeilenumbruch unmarkiert und lassen sich nicht mit auswählen.
export function wrapVersesInHtml(html) {
  if (!html) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  sanitizeDoc(doc)
  let currentVerse = null

  doc.querySelectorAll('div.p, div.m, div.q, div.q1, div.q2, div.li, div.li1').forEach(container => {
    const children = Array.from(container.childNodes)
    let currentWrapper = null

    for (const node of children) {
      if (node.nodeType === 1 && node.classList?.contains('yv-v')) {
        currentVerse = node.getAttribute('v')
        currentWrapper = doc.createElement('span')
        currentWrapper.className = 'bible-verse'
        currentWrapper.setAttribute('data-verse', currentVerse)
        container.insertBefore(currentWrapper, node)
        currentWrapper.appendChild(node)
        continue
      }
      if (!currentWrapper && currentVerse != null) {
        currentWrapper = doc.createElement('span')
        currentWrapper.className = 'bible-verse'
        currentWrapper.setAttribute('data-verse', currentVerse)
        container.insertBefore(currentWrapper, node)
      }
      if (currentWrapper) {
        currentWrapper.appendChild(node)
      }
    }
  })

  return doc.body.innerHTML
}

// Die YouVersion-API akzeptiert Vers-Bereiche als eigene Passage-ID
// (z.B. "LUK.15.11-LUK.15.32") nicht - liefert dafür 404. Einzelverse
// ("LUK.15.11") funktionieren. Deshalb wird immer das ganze Kapitel
// geladen (wrapVersesInHtml oben) und hier client-seitig auf den
// gewünschten Versbereich zugeschnitten: alle [data-verse]-Spans außerhalb
// [verseStart, verseEnd] werden entfernt.
export function extractVerseRange(html, verseStart, verseEnd) {
  if (!html || verseStart == null) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const end = verseEnd ?? verseStart

  doc.querySelectorAll('[data-verse]').forEach(el => {
    const num = parseInt(el.getAttribute('data-verse'), 10)
    if (isNaN(num) || num < verseStart || num > end) el.remove()
  })

  return doc.body.innerHTML
}

// Extrahiert den reinen Verstext für die angegebenen Versnummern direkt aus
// dem bereits gerenderten DOM (kein zweiter API-Call nötig) - z.B. für ein
// Zitat beim Teilen als Feed-Post. Erwartet die von wrapVersesInHtml erzeugte
// Struktur ([data-verse="N"] enthält den .yv-v-Marker + die .yv-vlbl-
// Versnummer-Anzeige + den eigentlichen Text).
export function verseTextFromContainer(container, verseNums) {
  if (!container || !verseNums?.length) return ''
  return verseNums
    .map(n => {
      // Ein Vers kann (Poesie, siehe wrapVersesInHtml) über mehrere
      // Zeilen-Container verteilt sein - also ALLE Spans mit dieser
      // Versnummer sammeln, nicht nur die erste (querySelector).
      const els = container.querySelectorAll(`[data-verse="${n}"]`)
      if (!els.length) return ''
      return Array.from(els)
        .map(el => {
          const clone = el.cloneNode(true)
          clone.querySelectorAll('.yv-v, .yv-vlbl').forEach(m => m.remove())
          return clone.textContent.trim()
        })
        .filter(Boolean)
        .join(' ')
    })
    .filter(Boolean)
    .join(' ')
}
