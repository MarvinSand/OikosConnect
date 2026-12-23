import { publicOrigin } from './platform'

// Teilbarer Link zu einem Bibelstudium (Universal/App Link, öffnet sonst die Web-App).
export const studyUrl = id => `${publicOrigin()}/study/${id}`
