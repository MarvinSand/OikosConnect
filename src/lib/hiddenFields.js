// „Öffentlich anzeigen“ gilt überall: Ort, Gemeinde und Bio anderer Personen aus Listen,
// Filtern und Suchergebnissen entfernen, wenn sie dort ausgeblendet sind. Die Abfrage muss
// die passenden Schalter (show_city, show_church, show_bio) mitlesen.
export function withoutHidden(p) {
  if (!p) return p
  const out = { ...p }
  if (p.show_city === false) { out.city = null; out.country = null }
  if (p.show_church === false) out.church_name = null
  if (p.show_bio === false) { out.bio = null; out.bio_text = null }
  return out
}
