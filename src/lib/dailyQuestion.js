import { getLang } from '../i18n'

// Die Frage wechselt um Mitternacht deutscher Zeit (ensure_daily_question, phase153)
export const questionDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date())
export const questionText = q => (q ? (getLang() === 'de' ? q.de : q.en) : '')
