import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'

// Kurze Vibration für wichtige Handgriffe (Aufnahme starten, senden, verwerfen).
// App: Taptic Engine bzw. Android-Vibration. Browser: navigator.vibrate (Android;
// iPhone-Browser können nicht vibrieren, dort passiert einfach nichts).
// Auf iOS schweigt die Taptic Engine, solange das Mikrofon läuft – deshalb immer
// VOR dem Öffnen bzw. NACH dem Schließen des Mikrofons auslösen.
const WEB = { light: 10, medium: 18, heavy: 30, success: [12, 40, 18], warning: [20, 50, 20] }

export function haptic(kind = 'light') {
  try {
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('Haptics')) {
      const p = kind === 'success' || kind === 'warning'
        ? Haptics.notification({ type: kind === 'success' ? NotificationType.Success : NotificationType.Warning })
        : Haptics.impact({ style: kind === 'heavy' ? ImpactStyle.Heavy : kind === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light })
      p?.catch?.(() => {})
      return
    }
    navigator.vibrate?.(WEB[kind] ?? WEB.light)
  } catch { /* Vibration ist nur ein Extra */ }
}
