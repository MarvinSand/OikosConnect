import { Capacitor } from '@capacitor/core'
import { isNativeApp } from './platform'

// Fertiges Bild (Verskarte, Monatsrückblick) an andere Apps geben oder speichern.
// App: @capacitor/share + @capacitor/filesystem (Android-WebView kennt kein
// navigator.share, erst ab dem Store-Build mit diesen Plugins). Browser: Web Share
// mit Datei, sonst Herunterladen. Nur das Bild teilen, nie zusätzlich Text: sonst
// bietet iOS Instagram nicht mehr als Ziel an.
const hasNativeShare = () => isNativeApp && Capacitor.isPluginAvailable('Share') && Capacitor.isPluginAvailable('Filesystem')
const toFile = (blob, name) => new File([blob], name, { type: blob.type || 'image/jpeg' })

export function canShareImage() {
  if (hasNativeShare()) return true
  try {
    return !!navigator.canShare?.({ files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] })
  } catch { return false }
}
// In der App führt „Speichern“ über das Teilen-Fenster („Bild sichern“)
export const canSaveImage = () => !isNativeApp

const base64 = blob => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).split(',')[1])
  r.onerror = () => reject(r.error)
  r.readAsDataURL(blob)
})

// → true, wenn das Teilen-Fenster nicht abgebrochen wurde
export async function shareImage(blob, name) {
  try {
    if (hasNativeShare()) {
      const [{ Share }, { Filesystem, Directory }] = await Promise.all([import('@capacitor/share'), import('@capacitor/filesystem')])
      const { uri } = await Filesystem.writeFile({ path: name, data: await base64(blob), directory: Directory.Cache })
      await Share.share({ files: [uri] })
    } else {
      await navigator.share({ files: [toFile(blob, name)] })
    }
    return true
  } catch (e) {
    if (e?.name !== 'AbortError' && !/cancel/i.test(e?.message || '')) throw e
    return false
  }
}

export function saveImage(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
