import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  MapPin, HandHeart, ListChecks, Target, Users, Globe,
  Newspaper, MessageCircle, Moon, ChevronRight, ChevronDown, ChevronUp,
} from 'lucide-react'
import { useT, tr } from '../../i18n'

// Alle Kernfunktionen der App – eine Karte, ein Überblick, direkt navigierbar.
const FEATURES = [
  { icon: MapPin,      get title() { return tr('Oikos Map') },                   get text() { return tr('Begleite Menschen aus deinem Umfeld im Gebet – dein persönliches Beziehungsnetz.') }, target: '/profile' },
  { icon: HandHeart,   get title() { return tr('Geführter Gebetsmodus') },        get text() { return tr('Bete fokussiert durch Listen, Ziele & die Oikos Map.') }, target: '/prayers?open=mode' },
  { icon: ListChecks,  get title() { return tr('Gebetslisten') },                 get text() { return tr('Anliegen merken und in eigenen Listen sammeln.') }, target: '/prayers?open=lists' },
  { icon: Target,      get title() { return tr('Gebetsziele & Gruppengebete') },  get text() { return tr('Setzt euch gemeinsame Ziele und betet miteinander.') }, target: '/prayers?view=goals' },
  { icon: Users,       get title() { return tr('Community') },                    get text() { return tr('Finde Geschwister, tritt Communities bei und betet gemeinsam.') }, target: '/?tab=community' },
  { icon: Globe,       get title() { return tr('Weltkarte') },                    get text() { return tr('Sieh Events und wo deine Geschwister weltweit unterwegs sind.') }, target: '/worldmap' },
  { icon: Newspaper,   get title() { return tr('For-You-Feed') },                 get text() { return tr('Anliegen teilen, kommentieren, reagieren & weiterleiten.') }, target: '/friends?tab=feed' },
  { icon: MessageCircle, get title() { return tr('Chats & Benachrichtigungen') }, get text() { return tr('Direkt mit Geschwistern austauschen und nichts verpassen.') }, target: '/chats' },
  { icon: Moon,        get title() { return tr('Dark Mode') },                    get text() { return tr('Augenschonendes dunkles Design, umschaltbar in den Einstellungen.') }, target: '/settings' },
]

const INITIAL_COUNT = 4

// Dauerhaft eingeblendete Willkommens- & Funktionsübersicht auf der Home-Startseite.
export default function WelcomeBanner() {
  const { t } = useT()
  const navigate = useNavigate()
  const [expanded, setExpanded] = useState(false)
  const visible = expanded ? FEATURES : FEATURES.slice(0, INITIAL_COUNT)
  const hiddenCount = FEATURES.length - INITIAL_COUNT

  return (
    <div
      style={{
        position: 'relative',
        borderRadius: 20,
        padding: 18,
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        overflow: 'hidden',
      }}
    >
      <p style={{ fontFamily: 'var(--font-ui)', fontSize: 17, fontWeight: 700, letterSpacing: '-0.2px', color: 'var(--color-text)', margin: '0 0 4px' }}>{t('Willkommen bei Oikos Connect! 🌱')}</p>
      <p style={{ fontFamily: 'var(--font-ui)', fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.5, margin: '0 0 14px' }}>{t('Schön, dass du da bist. Das kannst du hier entdecken:')}</p>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {visible.map(({ icon: Icon, title, text, target }) => (
          <button
            key={title}
            onClick={() => navigate(target)}
            aria-label={t('{title} öffnen', { title })}
            style={{
              display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left',
              padding: 6, margin: -6, borderRadius: 12, border: 'none', background: 'none',
              cursor: 'pointer', transition: 'background-color 0.15s',
            }}
            onMouseDown={e => { e.currentTarget.style.backgroundColor = 'rgba(0,0,0,0.04)' }}
            onMouseUp={e => { e.currentTarget.style.backgroundColor = 'transparent' }}
            onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent' }}
          >
            <div style={{
              width: 40, height: 40, borderRadius: 12, flexShrink: 0,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'var(--color-accent-light)',
              color: 'var(--color-accent-dark)',
            }}>
              <Icon size={19} strokeWidth={2.1} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 14, fontWeight: 600, color: 'var(--color-text)', margin: '0 0 1px' }}>
                {title}
              </p>
              <p style={{ fontFamily: 'var(--font-ui)', fontSize: 12, color: 'var(--color-text-muted)', lineHeight: 1.45, margin: 0 }}>
                {text}
              </p>
            </div>
            <ChevronRight size={16} color="var(--color-text-tertiary)" style={{ flexShrink: 0 }} />
          </button>
        ))}
      </div>

      {hiddenCount > 0 && (
        <button
          onClick={() => setExpanded(v => !v)}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
            width: '100%', marginTop: 12, padding: '8px 0', borderRadius: 10,
            border: 'none', background: 'none', cursor: 'pointer',
            fontFamily: 'var(--font-ui)', fontSize: 13, fontWeight: 600, color: 'var(--color-accent-dark)',
          }}
        >
          {expanded ? <>{t('Weniger anzeigen')}{' '}<ChevronUp size={15} /></> : <>{t('Alle Funktionen anzeigen')}{' '}<ChevronDown size={15} /></>}
        </button>
      )}
    </div>
  )
}
