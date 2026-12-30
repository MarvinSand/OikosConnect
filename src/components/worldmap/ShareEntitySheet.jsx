import CommonShareSheet from '../common/ShareSheet'

// Teilen-Fenster für Events/Gemeinden (gemeinsames ShareSheet).
export default function ShareEntitySheet({ title, heading, text, url, emoji, subtitle, design, onClose }) {
  return (
    <CommonShareSheet
      heading={heading}
      preview={{ title, subtitle, emoji: emoji || '📍' }}
      url={url}
      text={text}
      design={design}
      onClose={onClose}
    />
  )
}
