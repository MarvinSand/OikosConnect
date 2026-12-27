// Supabase meldet abgelehnte Passwörter und Codes auf Englisch. Liefert den deutschen Text
// (= i18n-Schlüssel) oder null bei anderen Fehlern.
export function passwordError(err) {
  switch (err?.code) {
    case 'weak_password':
      return err.reasons?.includes('pwned')
        ? 'Dieses Passwort ist aus einem Datenleck bekannt. Bitte wähle ein anderes.'
        : 'Dieses Passwort ist zu unsicher. Bitte wähle ein längeres.'
    case 'same_password':
      return 'Das ist schon dein aktuelles Passwort.'
    case 'otp_expired':
    case 'reauthentication_not_valid':
      return 'Der Code ist ungültig oder abgelaufen.'
    default:
      return null
  }
}
