// Einladungscode für private Communities: kryptografisch zufällig (Math.random ist vorhersagbar), 8 Zeichen,
// ohne verwechselbare Zeichen (0/O, 1/I/L). 31^8 ≈ 850 Mrd. Möglichkeiten; pathFromScan() akzeptiert 6–10 Zeichen.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export function newInviteCode(length = 8) {
  let out = ''
  while (out.length < length) {
    for (const b of crypto.getRandomValues(new Uint8Array(length * 2))) {
      if (b < 248 && out.length < length) out += ALPHABET[b % 31] // 248 = 8·31 → gleichverteilt
    }
  }
  return out
}
