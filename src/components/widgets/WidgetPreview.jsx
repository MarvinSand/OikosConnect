import { BookOpen, CalendarDays, Flame, HandHeart, Heart, MessageCircleQuestion, Quote, Radio } from 'lucide-react'
import { useT } from '../../i18n'
import './widgets.css'

// Nachgebautes Widget als Vorschau. Farben und Aufbau wie nativ
// (iOS: WidgetViews.swift, Android: WidgetRenderer.java), deshalb fest statt Theme-Variablen.
const ICONS = { prayers: HandHeart, creeds: Quote, streak: Flame, people: Heart, verse: BookOpen, question: MessageCircleQuestion, next: CalendarDays }

function samples(t) {
  return {
    prayers: { label: t('Gebetsanliegen'), title: t('Bitte betet für meine Prüfung am Freitag'), foot: 'Anna' },
    creeds: { label: t('Bekenntnis'), title: t('Jesus Christus ist mein König, dem ich mich in jedem Lebensbereich unterordne.'), foot: t('Psalm 47,8') },
    people: { label: t('Heute beten für'), title: 'Jonas', foot: t('Dass er Jesus kennenlernt und neue Hoffnung findet.') },
    verse: { label: t('Vers des Tages'), title: t('Dein Wort ist meines Fußes Leuchte und ein Licht auf meinem Wege.'), foot: t('Psalm 119,105') },
    question: { label: t('Frage des Tages'), title: t('Wofür bist du Gott heute dankbar?'), foot: t('Jetzt antworten') },
    next: { label: t('Als Nächstes'), title: t('Johannes lesen'), foot: t('Morgen, 19:00 Uhr') },
  }
}

export default function WidgetPreview({ kind }) {
  const { t } = useT()
  const look = kind === 'verse' ? 'dawn' : 'night'
  if (kind === 'quick') {
    const tiles = [[HandHeart, t('Beten')], [Radio, t('Live')], [BookOpen, t('Bibel')], [Quote, t('Bekennen')]]
    return (
      <div className="wg wg-night wg-quick" aria-hidden="true">
        {tiles.map(([Icon, text]) => <span key={text}><Icon size={20} />{text}</span>)}
      </div>
    )
  }
  if (kind === 'streak') {
    return (
      <div className="wg wg-night wg-streak" aria-hidden="true">
        <div><Flame size={34} fill="currentColor" /><b>12</b><span>{t('Tage in Folge')}</span></div>
        <p>{[1, 1, 1, 0, 0, 0, 0].map((on, i) => <i key={i} className={on ? 'on' : ''} />)}</p>
      </div>
    )
  }
  const s = samples(t)[kind]
  const Icon = ICONS[kind]
  return (
    <div className={`wg wg-${look}`} aria-hidden="true">
      <small><Icon size={13} />{s.label}</small>
      <b className={kind === 'creeds' || kind === 'verse' ? 'serif' : ''}>{s.title}</b>
      <span>{s.foot}</span>
    </div>
  )
}
