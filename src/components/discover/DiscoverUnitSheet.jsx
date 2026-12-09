import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { X, Check, HandHeart, MessageCircle, Clock } from 'lucide-react'
import BodyPortal from '../common/BodyPortal'
import BibleReferenceChip from '../bible/BibleReferenceChip'
import { formatReferenceLabel } from '../../lib/bibleLink'
import { useToast } from '../../context/ToastContext'
import { useT } from '../../i18n'

const label = { fontFamily: 'Lora, serif', fontSize: 11, fontWeight: 700, letterSpacing: '0.5px', textTransform: 'uppercase', color: 'var(--color-text-muted)', margin: '0 0 8px' }
const body = { fontFamily: 'Lora, serif', fontSize: 15.5, lineHeight: 1.65, color: 'var(--color-text)', margin: 0 }
const card = { backgroundColor: 'var(--color-bg-secondary)', borderRadius: 16, padding: 16 }

const DECISIONS = [
  { key: 'yes', text: 'Ja, ich möchte Jesus folgen' },
  { key: 'talk', text: 'Ich möchte mit jemandem reden' },
  { key: 'not_yet', text: 'Noch nicht, ich suche weiter' },
]

// Eine Einheit als Vollbild: Einstieg → Bibelstelle → Antwort → Frage + Notiz →
// Gebet → Abschließen. Notiz/Entscheidung sind privat (nur der Nutzer selbst).
export default function DiscoverUnitSheet({ unit, index, total, done, saved, onSave, onClose, onNext }) {
  const { t } = useT()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [note, setNote] = useState(saved?.note || '')
  const [decision, setDecision] = useState(saved?.decision || null)
  const [busy, setBusy] = useState(false)

  const needsDecision = !!unit.decision

  async function finish() {
    if (needsDecision && !decision) { showToast(t('Bitte wähle eine Antwort aus.'), 'info'); return }
    setBusy(true)
    const ok = await onSave(unit.id, { note, decision })
    setBusy(false)
    if (!ok) { showToast(t('Konnte nicht gespeichert werden. Bitte versuche es erneut.'), 'error'); return }
    showToast(done ? t('Gespeichert') : t('Einheit abgeschlossen 🎉'))
    if (decision === 'talk' || decision === 'yes') {
      // Nächster Schritt: Menschen und Communities finden
      onClose()
      navigate('/?tab=community')
      return
    }
    if (onNext) onNext()
    else onClose()
  }

  return (
    <BodyPortal>
      <div
        style={{
          position: 'fixed', inset: 0, zIndex: 70, backgroundColor: 'var(--color-bg)',
          display: 'flex', flexDirection: 'column', maxWidth: 448, margin: '0 auto',
          paddingTop: 'env(safe-area-inset-top, 0px)',
        }}
      >
        {/* Kopf */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderBottom: '1px solid var(--color-bg-secondary)' }}>
          <button onClick={onClose} aria-label={t('Schließen')} style={{ background: 'none', border: 'none', padding: 4, cursor: 'pointer' }}>
            <X size={22} style={{ color: 'var(--color-text-secondary)' }} />
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ ...label, margin: 0 }}>{t('Einheit {n} von {m}', { n: index + 1, m: total })}</p>
          </div>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-muted)' }}>
            <Clock size={13} /> {t('{n} Min.', { n: unit.minutes })}
          </span>
        </div>

        {/* Inhalt */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '20px 16px calc(24px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div>
            <h1 style={{ fontFamily: 'Lora, serif', fontSize: 26, fontWeight: 700, lineHeight: 1.25, color: 'var(--color-text)', margin: '0 0 10px' }}>{t(unit.title)}</h1>
            <p style={{ ...body, color: 'var(--color-text-secondary)' }}>{t(unit.intro)}</p>
          </div>

          <div>
            <p style={label}>{t('Aus der Bibel')}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {unit.verses.map(vs => (
                <BibleReferenceChip
                  key={vs.label}
                  variant="chip"
                  openAsSheet
                  attachment={{ ...vs, referenceLabel: formatReferenceLabel(vs) }}
                />
              ))}
            </div>
            <p style={{ fontFamily: 'Lora, serif', fontSize: 12, color: 'var(--color-text-muted)', margin: '8px 0 0' }}>{t('Tippe auf eine Stelle, um den Text zu lesen.')}</p>
          </div>

          <div style={card}>
            <p style={label}>{t('Eine ehrliche Antwort')}</p>
            <p style={body}>{t(unit.answer)}</p>
          </div>

          <div>
            <p style={label}>{t('Zum Nachdenken')}</p>
            <p style={{ ...body, fontWeight: 600, marginBottom: 10 }}>{t(unit.question)}</p>
            <textarea
              value={note}
              onChange={e => setNote(e.target.value)}
              maxLength={4000}
              rows={4}
              placeholder={t('Deine Gedanken (nur für dich sichtbar)')}
              style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: 12, borderRadius: 12, border: '1px solid var(--color-bg-secondary)', backgroundColor: 'var(--color-bg)', color: 'var(--color-text)', fontFamily: 'Lora, serif', fontSize: 15, lineHeight: 1.5 }}
            />
          </div>

          <div style={{ ...card, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <HandHeart size={20} style={{ color: 'var(--color-accent)', flexShrink: 0, marginTop: 2 }} />
            <div>
              <p style={label}>{t('Ein Gebet (optional)')}</p>
              <p style={{ ...body, fontStyle: 'italic' }}>{t(unit.prayer)}</p>
            </div>
          </div>

          {needsDecision && (
            <div>
              <p style={label}>{t('Möchtest du Jesus folgen?')}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {DECISIONS.map(d => {
                  const on = decision === d.key
                  return (
                    <button
                      key={d.key}
                      onClick={() => setDecision(d.key)}
                      aria-pressed={on}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', padding: '13px 14px', borderRadius: 14, cursor: 'pointer',
                        border: `1.5px solid ${on ? 'var(--color-accent)' : 'var(--color-bg-secondary)'}`,
                        backgroundColor: on ? 'var(--color-accent-light)' : 'var(--color-bg)',
                        color: 'var(--color-text)', fontFamily: 'Lora, serif', fontSize: 15, fontWeight: on ? 700 : 500,
                      }}
                    >
                      {d.key === 'talk' ? <MessageCircle size={18} /> : on ? <Check size={18} /> : <span style={{ width: 18 }} />}
                      {t(d.text)}
                    </button>
                  )
                })}
              </div>
              <p style={{ fontFamily: 'Lora, serif', fontSize: 12.5, color: 'var(--color-text-muted)', margin: '10px 0 0', lineHeight: 1.5 }}>
                {t('Du musst nichts entscheiden. Bei „Ja“ oder „reden“ zeigen wir dir als Nächstes Communities und Geschwister in deiner Nähe.')}
              </p>
            </div>
          )}

          <button
            onClick={finish}
            disabled={busy}
            style={{ width: '100%', padding: '14px 0', border: 'none', borderRadius: 14, cursor: 'pointer', backgroundColor: 'var(--color-accent)', color: '#000', fontFamily: 'Lora, serif', fontSize: 15, fontWeight: 700, opacity: busy ? 0.6 : 1 }}
          >
            {done ? t('Speichern') : onNext ? t('Abschließen und weiter') : t('Abschließen')}
          </button>
        </div>
      </div>
    </BodyPortal>
  )
}
