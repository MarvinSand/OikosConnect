// Supabase lehnt zu schwache und aus Datenlecks bekannte Passwörter mit „weak_password“ ab, der Text
// dazu ist englisch. Liefert den deutschen Text (= i18n-Schlüssel) oder null bei anderen Fehlern.
export function passwordError(err) {
  if (err?.code !== 'weak_password') return null
  return err.reasons?.includes('pwned')
    ? 'Dieses Passwort ist aus einem Datenleck bekannt. Bitte wähle ein anderes.'
    : 'Dieses Passwort ist zu unsicher. Bitte wähle ein längeres.'
}
