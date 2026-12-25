// Gemeinsamer Rahmen für alle Feed-Karten (Post, Kommentar, fokussierter
// Beitrag). Hält Rahmenlinien und die Thread-Linie in der Avatar-Spalte an
// einer Stelle, damit alle Ansichten pixelgenau gleich aussehen.

// Avatar (40px) + linker Rand (16px) + Abstand (10px) → Textspalte startet bei 66px.
export const AVATAR_SIZE = 40
export const CONTENT_INSET = 66
// Mittelachse des Avatars: 16 (Rand) + 20 (halber Avatar) − 1 (halbe Linienbreite)
const LINE_X = 35
const LINE_W = 2
// Der Avatar sitzt im Header zwischen diesen beiden Y-Werten.
const AVATAR_TOP = 12
const AVATAR_BOTTOM = AVATAR_TOP + AVATAR_SIZE

export default function FeedCardFrame({ threadLineBefore, threadLineAfter, children, style }) {
  return (
    <div
      // Links/rechts-Rand nur auf dem Desktop (siehe .feed-card-frame in index.css) –
      // in der Handyansicht sollen Posts randlos, volle Breite wirken.
      className="feed-card-frame"
      style={{
        position: 'relative',
        backgroundColor: 'var(--color-bg)',
        // Innerhalb einer Thread-Kette entfällt der Trennstrich, damit die
        // Linie ohne Unterbrechung in die nächste Karte weiterläuft.
        borderBottom: threadLineAfter ? 'none' : '1px solid var(--color-warm-3)',
        ...style,
      }}
    >
      {/* Linie von der Oberkante bis zum Avatar (Anschluss an die Karte darüber) */}
      {threadLineBefore && (
        <div style={{
          position: 'absolute', left: LINE_X, top: 0, height: AVATAR_TOP,
          width: LINE_W, backgroundColor: 'var(--color-warm-3)',
        }} />
      )}

      {/* Linie vom Avatar bis zur Unterkante (Anschluss an die Karte darunter) */}
      {threadLineAfter && (
        <div style={{
          position: 'absolute', left: LINE_X, top: AVATAR_BOTTOM, bottom: 0,
          width: LINE_W, backgroundColor: 'var(--color-warm-3)',
        }} />
      )}

      {children}
    </div>
  )
}
