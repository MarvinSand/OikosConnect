// Nächster scrollbarer Vorfahre (die App scrollt in sich, nicht das Dokument)
export function scrollParent(el) {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p
  }
  return document.scrollingElement
}
