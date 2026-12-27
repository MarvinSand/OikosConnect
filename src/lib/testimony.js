import { offerPrompt, openEngage } from './engage'
import { tr } from '../i18n'

// Nach „Gebet erhört“ einladen, davon zu erzählen (Beitrag „Zeugnis“, vorausgefüllt).
// Den Titel nur übernehmen, wenn das Anliegen ohnehin öffentlich war.
export function offerTestimony({ title, isPublic } = {}) {
  const intro = isPublic && title ? tr('Mein Gebet „{title}“ wurde erhört! 🙌', { title }) : tr('Gott hat eines meiner Gebete erhört! 🙌')
  offerPrompt({
    emoji: '🎉', title: tr('Gott hat gehört!'), text: tr('Erzähl den Geschwistern davon, das macht Mut.'), cta: tr('Zeugnis teilen'),
    onAct: () => openEngage('post', { initialCategory: 'zeugnis', initialBody: `${intro}\n\n` }),
  }, 2600)
}
