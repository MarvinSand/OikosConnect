import { useState, useRef } from 'react'
import { Globe, UserCheck, Home as HomeIcon, Users, X } from 'lucide-react'
import { useCommunities } from '../../hooks/useCommunities'
import { useToast } from '../../context/ToastContext'
import { PRAYER_TOPICS } from '../../lib/feedKinds'
import { insertVerseIntoText, setVerseQuoteInText, removeVerseFromText } from '../../lib/bibleLink'
import BibleReferenceChip from '../bible/BibleReferenceChip'
import VersePickerSheet from '../bible/VersePickerSheet'
import SheetHandle from '../common/SheetHandle'
import SiblingPicker from './SiblingPicker'
import { useT, tr } from '../../i18n'

const VISIBILITY_OPTIONS = [
  { key: 'public',   get label() { return tr('Öffentlich') },            icon: Globe },
  { key: 'community',get label() { return tr('Community') },              icon: HomeIcon },
  { key: 'siblings', get label() { return tr('Meine Geschwister') },      icon: UserCheck },
  { key: 'specific', get label() { return tr('Ausgewählte Geschwister') }, icon: Users },
]

const GOAL_TYPES = [
  { val: 'people', get label() { return tr('Personen') },   get hint() { return tr('beten mit') },  placeholder: '100' },
  { val: 'hours',  get label() { return tr('Stunden') },    get hint() { return tr('Gebetszeit') }, placeholder: '1000' },
  { val: 'days',   get label() { return tr('Tage') },       get hint() { return tr('am Stück') },   placeholder: '30' },
  { val: 'custom', get label() { return tr('Individuell') }, get hint() { return tr('frei') },      placeholder: '' },
]

// Erstellen-Sheet: alles in EINER Ansicht (Anliegen -> Kategorie -> Gebetsziel
// -> Sichtbarkeit), danach eine Übersicht und "Gebet erstellen".
export default function CreatePrayerSheet({ onClose, onCreate, onCreateGoal, onDone }) {
  const { t } = useT()
  const { myCommunities } = useCommunities()
  const { showToast } = useToast()
  const [phase, setPhase] = useState('form') // 'form' | 'review'
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [category, setCategory] = useState(null)
  const [visibility, setVisibility] = useState('siblings') // Standard: „Meine Geschwister"
  const [selectedCommunity, setSelectedCommunity] = useState(null)
  const [selectedSiblings, setSelectedSiblings] = useState([])
  const [goalEnabled, setGoalEnabled] = useState(false)
  const [goalType, setGoalType] = useState('people')
  const [goalTarget, setGoalTarget] = useState('')
  const [goalCustom, setGoalCustom] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // Mehrere Stellen: { att, quote } – ein Zitat steht als Text direkt hinter dem Stellennamen im Gebet.
  const [verses, setVerses] = useState([])
  const [showVersePicker, setShowVersePicker] = useState(false)
  const textRef = useRef(null)
  const cursorRef = useRef(null) // letzte Cursorposition (der Picker ist ein Vollbild-Overlay)

  function attachVerse(att) {
    if (verses.some(v => v.att.referenceLabel === att.referenceLabel)) return
    setVerses(prev => [...prev, { att, quote: false }])
    setText(prev => insertVerseIntoText(prev, att, { quote: false, pos: cursorRef.current ?? prev.length }))
  }
  function toggleQuote(i) {
    const v = verses[i]
    const quote = !v.quote
    setVerses(prev => prev.map((x, j) => j === i ? { ...x, quote } : x))
    setText(prev => setVerseQuoteInText(prev, v.att, quote))
  }
  function detachVerse(i) {
    const v = verses[i]
    setVerses(prev => prev.filter((_, j) => j !== i))
    setText(prev => removeVerseFromText(prev, v.att))
  }

  const isCustomGoalType = goalType === 'custom'
  const goalTargetNum = parseInt(goalTarget, 10)
  const goalOk = !goalEnabled || (isCustomGoalType ? goalCustom.trim().length > 0 : goalTargetNum > 0)
  const visOk =
    (visibility !== 'community' || selectedCommunity) &&
    (visibility !== 'specific' || selectedSiblings.length > 0)
  const formValid = text.trim().length > 0 && visOk && goalOk

  const effectiveTitle = title.trim() || (PRAYER_TOPICS.find(c => c.key === category)?.label || tr('Gebet'))
  const catObj = PRAYER_TOPICS.find(c => c.key === category)
  const visObj = VISIBILITY_OPTIONS.find(v => v.key === visibility)
  const goalTypeObj = GOAL_TYPES.find(g => g.val === goalType)

  async function handleFinalCreate() {
    if (submitting) return
    setSubmitting(true)
    try {
      const created = await onCreate({
        title: effectiveTitle,
        description: text.trim(),
        visibility: visibility === 'specific' ? 'siblings' : visibility,
        category,
        visibility_community_id: visibility === 'community' ? selectedCommunity : null,
        visibility_user_ids: visibility === 'specific' ? selectedSiblings : [],
        bibleVerses: verses.map(v => v.att),
      })
      if (goalEnabled && goalOk) {
        await onCreateGoal({
          // Individuelles Ziel: der frei geschriebene Text ist der Ziel-Titel.
          title: isCustomGoalType ? goalCustom.trim() : effectiveTitle,
          description: text.trim() || null,
          goalType,
          targetValue: isCustomGoalType ? 1 : goalTargetNum,
          visibility,
          communityId: visibility === 'community' ? selectedCommunity : null,
          visibilityUserIds: visibility === 'specific' ? selectedSiblings : [],
        }, created)
      }
      onDone()
    } catch (e) {
      console.error('[CreatePrayer] Fehler beim Erstellen:', e)
      showToast(t('Fehler beim Erstellen: {msg}', { msg: e?.message || t('unbekannt') }), 'error')
      setSubmitting(false)
    }
  }

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 60, backgroundColor: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'flex-end' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div style={{
        width: '100%', maxWidth: 448, margin: '0 auto',
        backgroundColor: 'var(--color-bg)', borderRadius: '20px 20px 0 0',
        maxHeight: '92dvh', overflowY: 'auto',
      }}>
        {/* Header */}
        <div style={{ position: 'sticky', top: 0, zIndex: 1, paddingTop: 10, backgroundColor: 'var(--color-bg)' }}>
          <SheetHandle onClose={onClose} margin="0 auto" />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 16px 12px' }}>
            <p style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--color-text)' }}>
              {phase === 'review' ? t('Übersicht') : t('Neues Gebet')}
            </p>
            <button onClick={onClose} style={{ width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'var(--color-bg-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-secondary)' }}>
              <X size={16} />
            </button>
          </div>
        </div>

        {phase === 'form' ? (
          <div style={{ padding: '0 16px 28px' }}>
            {/* 1) Anliegen */}
            <p style={secTitle}>{t('1 · Dein Anliegen')}</p>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder={t('Überschrift (optional)')}
              style={{ ...field, fontWeight: 600, marginBottom: 8 }}
            />
            <textarea
              ref={textRef}
              value={text}
              onChange={e => { cursorRef.current = e.target.selectionStart; setText(e.target.value) }}
              onSelect={e => { cursorRef.current = e.target.selectionStart }}
              onBlur={e => { cursorRef.current = e.target.selectionStart }}
              placeholder={t('Schreibe dein Anliegen…')}
              rows={4}
              style={{ ...field, lineHeight: 1.6, resize: 'vertical' }}
            />

            {/* Bibelstellen: Name (und Zitat) stehen im Text; blau + antippbar im Gebet */}
            {verses.map((v, i) => (
              <div key={v.att.referenceLabel} style={{ marginTop: 10 }}>
                <BibleReferenceChip attachment={v.att} variant="block" showVerse={false} onRemove={() => detachVerse(i)} />
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 4 }}>
                  <input type="checkbox" checked={v.quote} onChange={() => toggleQuote(i)} style={{ accentColor: 'var(--color-accent)' }} />{t('Vers im Gebet zitieren')}</label>
                <p style={{ margin: '2px 0 0 26px', fontSize: 11, color: 'var(--color-text-tertiary)', lineHeight: 1.4 }}>
                  {v.quote ? t('Der Vers wird im Text direkt hinter der Stelle zitiert.') : t('Der Vers erscheint erst, wenn jemand auf die blaue Stelle im Text tippt.')}
                </p>
              </div>
            ))}
            <button onClick={() => setShowVersePicker(true)}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 14px', borderRadius: 10, border: '1px dashed var(--color-border)', background: 'var(--color-bg-secondary)', cursor: 'pointer', marginTop: 10, width: '100%' }}
            >
              <span style={{ fontSize: 16 }}>📖</span>
              <span style={{ fontSize: 13, color: 'var(--color-text-secondary)', fontWeight: 500 }}>{verses.length ? t('Weitere Bibelstelle hinzufügen') : t('Bibelstelle verknüpfen')}</span>
            </button>

            {/* 2) Kategorie */}
            <p style={secTitle}>{t('2 · Kategorie')}</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              {PRAYER_TOPICS.map(c => (
                <button key={c.key} onClick={() => setCategory(category === c.key ? null : c.key)} style={chip(category === c.key)}>
                  <span style={{ fontSize: 20 }}>{c.emoji}</span>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{c.label}</span>
                </button>
              ))}
            </div>

            {/* 3) Gebetsziel */}
            <p style={secTitle}>{t('3 · Gebetsziel (optional)')}</p>
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', borderRadius: 12, border: '1px solid var(--color-border)', cursor: 'pointer' }}>
              <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>{t('🎯 Ziel hinzufügen')}</span>
              <input type="checkbox" checked={goalEnabled} onChange={e => setGoalEnabled(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--color-accent)' }} />
            </label>
            {goalEnabled && (
              <div style={{ marginTop: 10 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                  {GOAL_TYPES.map(t => (
                    <button key={t.val} onClick={() => setGoalType(t.val)} style={{ ...chip(goalType === t.val) }}>
                      <span style={{ fontSize: 13, fontWeight: 700 }}>{t.label}</span>
                      <span style={{ fontSize: 10, color: 'var(--color-text-tertiary)' }}>{t.hint}</span>
                    </button>
                  ))}
                </div>
                {isCustomGoalType ? (
                  <input
                    type="text"
                    value={goalCustom}
                    onChange={e => setGoalCustom(e.target.value)}
                    placeholder={t('Dein eigenes Ziel, z. B. Jeden Morgen beten')}
                    style={field}
                  />
                ) : (
                  <input
                    type="number" inputMode="numeric" min="1"
                    value={goalTarget}
                    onChange={e => setGoalTarget(e.target.value)}
                    placeholder={t('Zielwert (z. B. {placeholder})', { placeholder: goalTypeObj?.placeholder })}
                    style={field}
                  />
                )}
              </div>
            )}

            {/* 4) Sichtbarkeit */}
            <p style={secTitle}>{t('4 · Wer soll es sehen?')}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {VISIBILITY_OPTIONS.map(o => {
                const Icon = o.icon
                const active = visibility === o.key
                return (
                  <button key={o.key} onClick={() => setVisibility(o.key)} style={row(active)}>
                    <Icon size={18} color={active ? 'var(--color-accent-dark)' : 'var(--color-text-secondary)'} />
                    <span style={{ flex: 1, fontSize: 14, fontWeight: 600, color: active ? 'var(--color-accent-dark)' : 'var(--color-text)' }}>{o.label}</span>
                  </button>
                )
              })}
            </div>
            {visibility === 'community' && (
              myCommunities.length === 0 ? (
                <p style={hint}>{t('Du bist noch in keiner Community.')}</p>
              ) : (
                <select value={selectedCommunity || ''} onChange={e => setSelectedCommunity(e.target.value || null)} style={{ ...field, marginTop: 8, appearance: 'none' }}>
                  <option value="">{t('— Community auswählen —')}</option>
                  {myCommunities.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )
            )}
            {visibility === 'specific' && (
              <div style={{ marginTop: 8 }}>
                <SiblingPicker selected={selectedSiblings} onChange={setSelectedSiblings} />
              </div>
            )}

            <button
              onClick={() => setPhase('review')}
              disabled={!formValid}
              style={{ ...primaryBtn(formValid), marginTop: 22 }}
            >{t('Weiter zur Übersicht')}</button>
          </div>
        ) : (
          <div style={{ padding: '0 16px 28px' }}>
            {/* Übersicht */}
            <div style={{ background: 'var(--color-bg-secondary)', borderRadius: 14, padding: '14px 16px', marginBottom: 14 }}>
              <p style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 800, color: 'var(--color-text)' }}>{effectiveTitle}</p>
              {text.trim() && <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text.trim()}</p>}
            </div>
            <SummaryRow label={t('Kategorie')} value={catObj ? `${catObj.emoji} ${catObj.label}` : '—'} />
            <SummaryRow label={t('Bibelstelle')} value={verses.length ? verses.map(v => v.att.referenceLabel).join(', ') : '—'} />
            <SummaryRow label={t('Gebetsziel')} value={!goalEnabled || !goalOk ? tr('Keins') : isCustomGoalType ? goalCustom.trim() : `${goalTarget} ${goalTypeObj?.label}`} />
            <SummaryRow label={t('Sichtbarkeit')} value={
              visibility === 'community'
                ? `${visObj?.label} · ${myCommunities.find(c => c.id === selectedCommunity)?.name || ''}`
                : visibility === 'specific'
                ? t('{label} · {n} ausgewählt', { label: visObj?.label, n: selectedSiblings.length })
                : (visObj?.label || '')
            } />

            <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
              <button onClick={() => setPhase('form')} disabled={submitting} style={{ padding: '13px 18px', borderRadius: 12, border: '1.5px solid var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text-secondary)', fontSize: 14, fontWeight: 600, cursor: submitting ? 'default' : 'pointer' }}>{t('← Zurück')}</button>
              <button onClick={handleFinalCreate} disabled={submitting} style={{ ...primaryBtn(!submitting), flex: 1 }}>
                {submitting ? t('Erstellt…') : t('🙏 Gebet erstellen')}
              </button>
            </div>
          </div>
        )}
      </div>

      {showVersePicker && (
        <VersePickerSheet
          onClose={() => setShowVersePicker(false)}
          onSelect={(att) => { attachVerse(att); setShowVersePicker(false) }}
        />
      )}
    </div>
  )
}

function SummaryRow({ label, value }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '11px 2px', borderBottom: '1px solid var(--color-border)' }}>
      <span style={{ fontSize: 13, color: 'var(--color-text-tertiary)' }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text)', textAlign: 'right' }}>{value}</span>
    </div>
  )
}

const secTitle = { margin: '20px 0 10px', fontSize: 13, fontWeight: 700, color: 'var(--color-text)', textTransform: 'uppercase', letterSpacing: '0.4px' }
const field = { width: '100%', padding: '11px 12px', borderRadius: 10, fontSize: 14, border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg)', color: 'var(--color-text)', outline: 'none', boxSizing: 'border-box', display: 'block' }
const hint = { fontSize: 13, color: 'var(--color-text-tertiary)', margin: '8px 0 0' }
function chip(active) {
  return {
    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5,
    padding: '12px 6px', borderRadius: 12, cursor: 'pointer',
    border: `1.5px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`,
    background: active ? 'var(--color-bg-secondary)' : 'var(--color-bg)',
    color: active ? 'var(--color-accent-dark)' : 'var(--color-text)',
  }
}
function row(active) {
  return {
    display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 14,
    border: `1.5px solid ${active ? 'var(--color-accent)' : 'var(--color-border)'}`,
    background: active ? 'var(--color-bg-secondary)' : 'var(--color-bg)',
    cursor: 'pointer', textAlign: 'left', width: '100%',
  }
}
function primaryBtn(enabled) {
  return {
    width: '100%', padding: '14px', borderRadius: 12, border: 'none',
    background: enabled ? 'var(--color-accent)' : 'var(--color-border)',
    color: enabled ? 'var(--color-on-accent)' : 'var(--color-text-tertiary)', fontSize: 15, fontWeight: 700,
    cursor: enabled ? 'pointer' : 'default',
  }
}
