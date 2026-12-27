// Gebetskette als Glieder: volle Glieder = gebetete Tage, das nächste Glied
// pulsiert, solange heute noch niemand gebetet hat. Mehr als 7 Tage → mehrere Reihen.
// `fresh`: gerade geschlossenes Glied (springt kurz auf).
export default function ChainLinks({ total, done, todayOpen, fresh = -1, size = 34 }) {
  const rows = []
  for (let i = 0; i < total; i += 7) rows.push(Array.from({ length: Math.min(7, total - i) }, (_, k) => i + k))
  return (
    <div className="chain" style={{ '--link': `${size}px` }} role="img" aria-label={`${done}/${total}`}>
      {rows.map(row => (
        <div key={row[0]} className="chain-row">
          {row.map(i => (
            <span key={i} className={`chain-link${i < done ? ' done' : ''}${i === done && todayOpen ? ' next' : ''}${i === fresh ? ' fresh' : ''}`} style={{ zIndex: i % 2 ? 1 : 2, animationDelay: `${(i % 7) * 60}ms` }}>
              <b>{i + 1}</b>
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}
