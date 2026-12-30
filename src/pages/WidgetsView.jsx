import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import PageHeader from '../components/layout/PageHeader'
import WidgetPreview from '../components/widgets/WidgetPreview'
import { useToast } from '../context/ToastContext'
import { getWidgetState, pinWidget, widgetsAvailable } from '../lib/widgets'
import { haptic } from '../lib/haptics'
import { useT } from '../i18n'

const Steps = ({ title, items }) => (
  <>
    <h3 className="set-title">{title}</h3>
    <div className="set-group"><ol className="wgp-steps">{items.map(s => <li key={s}>{s}</li>)}</ol></div>
  </>
)

// Einstellungen → Widgets: alle Widgets ansehen und hinzufügen. Android legt sie direkt aus
// der App ab, auf dem iPhone geht das nur von Hand (Anleitung). Eingestellt wird am Widget selbst.
export default function WidgetsView() {
  const { t } = useT()
  const { showToast } = useToast()
  const [canPin, setCanPin] = useState(false)
  const android = Capacitor.getPlatform() === 'android'

  useEffect(() => {
    if (widgetsAvailable) getWidgetState().then(s => setCanPin(!!s.canPin)).catch(() => {})
  }, [])

  const add = async kind => {
    haptic('light')
    const ok = await pinWidget(kind).catch(() => false)
    if (!ok) showToast(t('Das klappt auf diesem Handy nur von Hand. Die Schritte stehen unten.'), 'error')
  }

  const list = [
    ['prayers', t('Gebetsanliegen'), t('Von allen, deiner Oikos Map, Geschwistern oder Communities. Du wählst, wie oft es wechselt.')],
    ['creeds', t('Bekenntnis'), t('Ein neuer Satz, zum Beispiel jede Stunde. Aus deinen oder den offiziellen Bekenntnissen.')],
    ['streak', t('Gebetsserie'), t('Deine Tage in Folge und die ganze Woche.')],
    ['people', t('Heute beten für'), t('Jeden Tag ein Mensch von deiner Oikos Map.')],
    ['verse', t('Vers des Tages'), t('Ein Wort für den Tag. Tippen öffnet die Bibel.')],
    ['question', t('Frage des Tages'), t('Die Frage, über die heute alle sprechen.')],
    ['next', t('Als Nächstes'), t('Dein nächstes Bibelstudium oder Event.')],
    ['quick', t('Schnellzugriff'), t('Beten, Live-Gebet, Bibel und Bekennen mit einem Tipp.')],
  ]

  return (
    <div className="bg-bg min-h-full pb-24 md:pb-10 page-col">
      <PageHeader title={t('Widgets')} />
      <div style={{ padding: '18px 16px 0' }}>
        <p style={{ margin: '0 4px 20px', fontSize: 15, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
          {widgetsAvailable
            ? t('Gebet und Gottes Wort direkt auf deinem Home- und Sperrbildschirm.')
            : t('Widgets gibt es in der neuesten Version der App für iPhone und Android.')}
        </p>
        <ul className="wgp-list">
          {list.map(([kind, title, text]) => (
            <li key={kind}>
              <WidgetPreview kind={kind} />
              <div className="wgp-row">
                <p style={{ flex: 1, minWidth: 0 }}>{title}<small>{text}</small></p>
                {canPin && <button type="button" className="wgp-add press-scale" aria-label={t('{name} hinzufügen', { name: title })} onClick={() => add(kind)}>{t('Hinzufügen')}</button>}
              </div>
            </li>
          ))}
        </ul>

        {android ? (
          <>
            <Steps title={t('Von Hand hinzufügen')} items={[
              t('Halte eine freie Stelle auf dem Startbildschirm gedrückt.'),
              t('Tippe auf „Widgets“ und suche „Oikos Connect“.'),
              t('Halte ein Widget gedrückt und ziehe es an seinen Platz.'),
            ]} />
            <Steps title={t('Widget einstellen')} items={[
              t('Halte das Widget gedrückt und tippe auf den Stift oder das Zahnrad.'),
              t('Wähle, was es zeigt, wie oft es wechselt und wie es aussieht.'),
            ]} />
            <p style={{ margin: '12px 4px 0', fontSize: 13, lineHeight: 1.45, color: 'var(--color-text-secondary)' }}>
              {t('Widgets auf dem Sperrbildschirm gibt es nur auf manchen Android-Geräten. Du findest sie in den Einstellungen des Handys unter „Sperrbildschirm“.')}
            </p>
          </>
        ) : (
          <>
            <Steps title={t('Auf den Homescreen')} items={[
              t('Halte eine freie Stelle auf dem Homescreen gedrückt.'),
              t('Tippe oben links auf „Bearbeiten“ und dann auf „Widget hinzufügen“ (oder auf „+“).'),
              t('Suche „Oikos Connect“, wähle ein Widget und tippe auf „Widget hinzufügen“.'),
            ]} />
            <Steps title={t('Auf den Sperrbildschirm')} items={[
              t('Halte den Sperrbildschirm gedrückt und tippe auf „Anpassen“.'),
              t('Wähle den Sperrbildschirm und tippe auf das Feld unter der Uhr.'),
              t('Wähle „Oikos Connect“ und dein Widget.'),
            ]} />
            <Steps title={t('Widget einstellen')} items={[
              t('Halte das Widget gedrückt und tippe auf „Widget bearbeiten“. Auf dem Sperrbildschirm tippst du es unter „Anpassen“ an.'),
              t('Wähle, was es zeigt, wie oft es wechselt und wie es aussieht.'),
            ]} />
            <p style={{ margin: '12px 4px 0', fontSize: 13, lineHeight: 1.45, color: 'var(--color-text-secondary)' }}>{t('Widgets brauchen iOS 17 oder neuer.')}</p>
          </>
        )}
      </div>
    </div>
  )
}
