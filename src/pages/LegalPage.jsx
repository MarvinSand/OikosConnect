import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { LEGAL } from '../lib/legal'
import { useT } from '../i18n'

// Nutzungsbedingungen (inkl. Community-Richtlinien mit Null-Toleranz für
// anstößige Inhalte – App-Store-Richtlinie 1.2) und Datenschutzerklärung
// (Richtlinie 5.1.1 + DSGVO). Öffentlich erreichbar (/terms, /privacy), damit
// dieselben URLs in App Store Connect hinterlegt werden können.

function Operator() {
  const { operatorName, operatorAddress, contactEmail } = LEGAL
  return (
    <p>
      {operatorName || 'Betreiber von Oikos Connect'}
      {operatorAddress && <><br />{operatorAddress}</>}
      {contactEmail && <><br />E-Mail: <a href={`mailto:${contactEmail}`}>{contactEmail}</a></>}
    </p>
  )
}

function ContactLine() {
  return LEGAL.contactEmail
    ? <>per E-Mail an <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a> oder über die Melden-Funktion in der App</>
    : <>über die Melden-Funktion in der App</>
}

function Imprint() {
  const { operatorName, operatorAddress, contactEmail, phone, extra } = LEGAL
  return (
    <>
      <h1>Impressum</h1>

      <h2>Angaben gemäß § 5 DDG</h2>
      <p>
        {operatorName || 'Betreiber von Oikos Connect'}
        {operatorAddress && <><br />{operatorAddress}</>}
        {extra.map(line => <span key={line}><br />{line}</span>)}
      </p>

      <h2>Kontakt</h2>
      <p>
        {contactEmail ? <>E-Mail: <a href={`mailto:${contactEmail}`}>{contactEmail}</a></> : 'Kontakt über die Melden-Funktion in der App'}
        {phone && <><br />Telefon: <a href={`tel:${phone.replace(/\s+/g, '')}`}>{phone}</a></>}
      </p>

      <h2>Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV</h2>
      <p>
        {operatorName || 'Betreiber von Oikos Connect'}
        {operatorAddress && <><br />{operatorAddress}</>}
      </p>

      <h2>Streitbeilegung</h2>
      <p>
        Wir sind nicht bereit und nicht verpflichtet, an Streitbeilegungsverfahren vor einer
        Verbraucherschlichtungsstelle teilzunehmen.
      </p>

      <h2>Inhalte von Nutzerinnen und Nutzern</h2>
      <p>
        Beiträge, Gebetsanliegen, Kommentare, Nachrichten und Profile werden von Nutzern erstellt und
        sind fremde Inhalte. Wir prüfen sie nicht vorab, entfernen rechtswidrige oder gegen unsere
        Richtlinien verstoßende Inhalte aber nach Kenntnis unverzüglich. Inhalte kannst du in der App
        über „Melden“ oder per E-Mail an uns melden.
      </p>

      <h2>Haftung für Inhalte</h2>
      <p>
        Als Diensteanbieter sind wir für eigene Inhalte auf diesen Seiten nach den allgemeinen Gesetzen
        verantwortlich. Wir sind jedoch nicht verpflichtet, übermittelte oder gespeicherte fremde
        Informationen zu überwachen oder nach Umständen zu forschen, die auf eine rechtswidrige
        Tätigkeit hinweisen. Verpflichtungen zur Entfernung oder Sperrung der Nutzung von Informationen
        nach den allgemeinen Gesetzen bleiben unberührt.
      </p>

      <h2>Haftung für Links</h2>
      <p>
        Unser Angebot enthält Links zu externen Webseiten Dritter, auf deren Inhalte wir keinen Einfluss
        haben. Für diese fremden Inhalte übernehmen wir keine Gewähr. Für die Inhalte der verlinkten
        Seiten ist stets der jeweilige Anbieter verantwortlich.
      </p>

      <h2>Urheberrecht</h2>
      <p>
        Die durch uns erstellten Inhalte und Werke auf diesen Seiten unterliegen dem deutschen
        Urheberrecht. Bilder auf der Startseite sind KI-generierte Illustrationen. Beiträge von
        Nutzern bleiben deren Eigentum.
      </p>

      <h2>Rechtliches</h2>
      <p>
        <a href="/privacy">Datenschutzerklärung</a> · <a href="/terms">Nutzungsbedingungen</a> · <a href="/support">Support</a>
      </p>
    </>
  )
}

function Terms() {
  return (
    <>
      <h1>Nutzungsbedingungen &amp; Community-Richtlinien</h1>
      <p className="legal-meta">Stand: {LEGAL.lastUpdated}</p>

      <h2>1. Worum es geht</h2>
      <p>
        Oikos Connect ist eine christliche Community-App, um füreinander zu beten, sich zu vernetzen und
        Glaubensinhalte zu teilen. Mit der Registrierung akzeptierst du diese Bedingungen.
      </p>

      <h2>2. Dein Konto</h2>
      <p>
        Du musst mindestens 16 Jahre alt sein. Deine Angaben müssen wahr sein, dein Passwort
        hältst du geheim. Du kannst dein Konto jederzeit unter Einstellungen → Account löschen
        entfernen; dabei werden deine Daten gelöscht.
      </p>

      <h2>3. Null Toleranz für anstößige Inhalte und missbräuchliches Verhalten</h2>
      <p>In Beiträgen, Kommentaren, Gebeten, Nachrichten, Profilen und Communities ist verboten:</p>
      <ul>
        <li>Belästigung, Mobbing, Drohungen oder Einschüchterung</li>
        <li>Hassrede oder Diskriminierung (z. B. wegen Herkunft, Geschlecht, Behinderung, Religion)</li>
        <li>sexuelle, pornografische oder gewaltverherrlichende Inhalte</li>
        <li>Spam, Werbung, Betrug oder Phishing</li>
        <li>rechtswidrige Inhalte und Urheberrechtsverletzungen</li>
        <li>das Veröffentlichen privater Daten anderer ohne deren Zustimmung</li>
        <li>das Vortäuschen einer fremden Identität</li>
      </ul>
      <p>
        Verstöße führen zur Entfernung der Inhalte und – je nach Schwere – zur Sperrung oder
        Löschung des Kontos.
      </p>

      <h2>4. Melden und Blockieren</h2>
      <p>
        Über das Menü (⋯) an Beiträgen, Kommentaren, Gebeten, Nachrichten und Profilen kannst du
        Inhalte melden und Personen blockieren. Blockierte Personen und du seht gegenseitig keine
        Inhalte mehr und könnt euch nicht mehr direkt schreiben. Wir prüfen jede Meldung innerhalb
        von 24 Stunden und entfernen unzulässige Inhalte.
      </p>

      <h2>5. Angaben über andere Personen</h2>
      <p>
        In deinen Oikos Maps kannst du Menschen aus deinem Umfeld eintragen, für die du betest.
        Trage dort nur so viel ein, wie du brauchst (z. B. Vornamen), und teile Angaben über andere
        nur, wenn diese damit einverstanden wären.
      </p>

      <h2>6. Deine Inhalte</h2>
      <p>
        Die Rechte an deinen Inhalten bleiben bei dir. Du erlaubst uns, sie im Rahmen der von dir
        gewählten Sichtbarkeit in der App anzuzeigen. Mit dem Löschen eines Inhalts oder deines
        Kontos endet diese Erlaubnis.
      </p>

      <h2>7. Verfügbarkeit und Haftung</h2>
      <p>
        Wir bemühen uns um einen störungsfreien Betrieb, können ihn aber nicht garantieren. Für
        Inhalte anderer Nutzer sind diese selbst verantwortlich. Wir haften unbeschränkt nur bei
        Vorsatz und grober Fahrlässigkeit sowie nach zwingenden gesetzlichen Vorschriften.
      </p>

      <h2>8. Änderungen</h2>
      <p>
        Wir können diese Bedingungen anpassen und informieren dich in der App über wesentliche
        Änderungen.
      </p>

      <h2>9. Kontakt</h2>
      <Operator />
      <p>Fragen und Hinweise erreichen uns <ContactLine />.</p>
    </>
  )
}

function Privacy() {
  return (
    <>
      <h1>Datenschutzerklärung</h1>
      <p className="legal-meta">Stand: {LEGAL.lastUpdated}</p>

      <h2>1. Verantwortlicher</h2>
      <Operator />

      <h2>2. Welche Daten wir verarbeiten</h2>
      <ul>
        <li><strong>Konto:</strong> E-Mail-Adresse, Name, Benutzername, Passwort (nur verschlüsselt gespeichert).</li>
        <li><strong>Profil (freiwillig):</strong> Profilbild, Bio, Geschlecht, Geburtstag, Stadt/Land, Gemeinde, Angabe zum Glauben.</li>
        <li><strong>Standort (freiwillig):</strong> Adresse bzw. Koordinaten, wenn du sie für die Weltkarte oder ein Event angibst. Die Genauigkeit für Freunde und andere bestimmst du selbst.</li>
        <li><strong>Inhalte:</strong> Beiträge, Kommentare, Gebetsanliegen, Chat-Nachrichten und Fotos, Oikos Maps (inkl. der dort eingetragenen Personen), Community-Mitgliedschaften.</li>
        <li><strong>Mikrofon (freiwillig):</strong> Sprachnachrichten und Aufnahmen speichern wir nur, wenn du sie sendest oder speicherst. Bei „Laut bekennen“ erkennt dein Gerät deine Worte selbst, der Ton wird dafür nicht übertragen. Eine behaltene Aufnahme eines Bekenntnisses kannst nur du anhören und jederzeit löschen.</li>
        <li><strong>Technische Daten:</strong> Zeitpunkt der letzten Aktivität, Push-Token deines Geräts (wenn du Mitteilungen erlaubst), Meldungen und Blockierungen.</li>
      </ul>
      <p>
        Angaben zu deinem Glauben sind besonders geschützte Daten (Art. 9 DSGVO). Wir verarbeiten
        sie nur, weil und soweit du sie selbst freiwillig angibst (Einwilligung, Art. 9 Abs. 2
        lit. a DSGVO); du kannst sie jederzeit ändern oder löschen.
      </p>

      <h2>3. Zwecke und Rechtsgrundlagen</h2>
      <ul>
        <li>Bereitstellung der App und ihrer Funktionen (Art. 6 Abs. 1 lit. b DSGVO).</li>
        <li>Sicherheit, Missbrauchsbekämpfung und Moderation gemeldeter Inhalte (Art. 6 Abs. 1 lit. f DSGVO).</li>
        <li>Push-Mitteilungen und Standort nur nach deiner Zustimmung im Betriebssystem (Art. 6 Abs. 1 lit. a DSGVO).</li>
      </ul>
      <p>Wir verkaufen keine Daten, zeigen keine Werbung und betreiben kein Tracking.</p>

      <h2>4. Dienstleister</h2>
      <ul>
        <li><strong>Supabase</strong> (Datenbank, Anmeldung, Dateispeicher) – Serverstandort EU (Irland).</li>
        <li><strong>Google Maps Platform</strong> (Karten und Adresssuche) – Google Ireland Ltd.; dabei kann deine IP-Adresse an Google übermittelt werden.</li>
        <li><strong>YouVersion</strong> (Bibeltexte, abgerufen über unseren Server; optional Verknüpfung deines YouVersion-Kontos).</li>
        <li><strong>Apple Push Notification Service</strong> (Zustellung von Mitteilungen auf iPhones).</li>
        <li><strong>Vercel</strong> (Hosting der Web-Version inkl. cookieloser Reichweitenmessung – nur im Browser, nicht in der iOS-App).</li>
        <li><strong>Resend</strong> (Versand von E-Mail-Benachrichtigungen, sofern aktiviert).</li>
      </ul>
      <p>
        Soweit Daten in die USA gelangen, erfolgt dies auf Grundlage des EU-US Data Privacy
        Framework bzw. von EU-Standardvertragsklauseln.
      </p>

      <h2>5. Speicherdauer</h2>
      <p>
        Wir speichern deine Daten, solange dein Konto besteht. Löschst du dein Konto
        (Einstellungen → Account löschen), werden deine Daten gelöscht. Gelesene Benachrichtigungen
        werden nach einem Monat automatisch entfernt.
      </p>

      <h2>6. Speicherung auf deinem Gerät</h2>
      <p>
        Die App speichert deine Anmeldung, Einstellungen und zuletzt geladene Inhalte lokal auf
        deinem Gerät, damit sie schneller startet. Beim Abmelden werden die zwischengespeicherten
        Inhalte gelöscht. Es werden keine Tracking- oder Werbe-Cookies verwendet.
      </p>

      <h2>7. Deine Rechte</h2>
      <p>
        Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung,
        Datenübertragbarkeit und Widerspruch sowie auf Widerruf erteilter Einwilligungen mit Wirkung
        für die Zukunft. Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren.
        Wende dich dazu <ContactLine />.
      </p>
    </>
  )
}

function Support() {
  return (
    <>
      <h1>Support &amp; Hilfe</h1>
      <p>
        Hast du eine Frage zu Oikos Connect, ein Problem oder einen Verbesserungsvorschlag? Wir helfen dir gern.
      </p>

      <h2>Kontakt</h2>
      <Operator />
      <p>Wir antworten in der Regel innerhalb von 2 Werktagen.</p>

      <h2>Häufige Fragen</h2>
      <h3>Wie lösche ich mein Konto?</h3>
      <p>In der App unter Einstellungen → Account löschen. Dabei werden deine Daten gelöscht.</p>
      <h3>Wie melde ich einen Beitrag oder blockiere eine Person?</h3>
      <p>
        Tippe an Beiträgen, Kommentaren, Gebeten, Nachrichten oder Profilen auf das Menü (⋯) und
        wähle „Melden“ oder „Blockieren“. Wir prüfen Meldungen innerhalb von 24 Stunden.
      </p>
      <h3>Wer sieht meinen Standort?</h3>
      <p>
        Das bestimmst du selbst: In den Einstellungen der Weltkarte legst du fest, wie genau dein
        Standort für Freunde und andere Nutzer angezeigt wird – oder ob er ganz verborgen bleibt.
      </p>
      <h3>Ich bekomme keine Benachrichtigungen.</h3>
      <p>
        Prüfe in den iPhone-Einstellungen unter Mitteilungen → Oikos Connect, ob Mitteilungen erlaubt
        sind, und in der App unter Einstellungen → Benachrichtigungen, welche Arten aktiv sind.
      </p>
      <h3>Ich habe mein Passwort vergessen.</h3>
      <p>Tippe auf der Anmeldeseite auf „Passwort vergessen“. Du erhältst einen Link per E-Mail.</p>

      <h2>Rechtliches</h2>
      <p>
        <a href="/privacy">Datenschutzerklärung</a> · <a href="/terms">Nutzungsbedingungen</a> · <a href="/impressum">Impressum</a>
      </p>
    </>
  )
}

function ChildSafety() {
  return (
    <>
      <h1>Standards gegen sexuellen Missbrauch und sexuelle Ausbeutung von Kindern</h1>
      <p className="legal-meta">Stand: {LEGAL.lastUpdated}</p>

      <h2>Null-Toleranz</h2>
      <p>
        Oikos Connect duldet keinerlei Darstellung, Anbahnung oder Förderung von sexuellem Missbrauch
        und sexueller Ausbeutung von Kindern und Jugendlichen (CSAE/CSAM) – weder in Beiträgen,
        Gebeten, Kommentaren, Chats, Bildern noch in Profilen. Die App richtet sich an Personen ab
        16 Jahren.
      </p>

      <h2>Melden und Blockieren</h2>
      <p>
        An Beiträgen, Kommentaren, Gebeten, Chat-Nachrichten und Profilen gibt es das Menü (⋯) mit
        „Melden“ und „Blockieren“. Meldungen werden von uns geprüft, in der Regel innerhalb von
        24 Stunden. Blockierte Personen können dich nicht mehr kontaktieren und sehen deine Inhalte nicht.
      </p>

      <h2>Unser Vorgehen</h2>
      <ul>
        <li>Inhalte mit Bezug zu Kindesmissbrauch werden sofort entfernt.</li>
        <li>Die betreffenden Konten werden dauerhaft gesperrt.</li>
        <li>
          Wir melden entsprechende Fälle den zuständigen Stellen (Strafverfolgungsbehörden und
          Meldestellen, z. B. jugendschutz.net bzw. NCMEC), soweit das gesetzlich vorgesehen ist,
          und arbeiten mit Behörden zusammen.
        </li>
        <li>Wir verändern solche Inhalte nicht und geben sie nicht weiter, außer an Behörden.</li>
      </ul>

      <h2>Kontakt für Kinderschutz</h2>
      <p>
        Hinweise und Anfragen zum Kinderschutz bitte <ContactLine />.
      </p>
      <Operator />

      <h2>Rechtliches</h2>
      <p>
        <a href="/privacy">Datenschutzerklärung</a> · <a href="/terms">Nutzungsbedingungen</a> · <a href="/support">Support</a>
      </p>
    </>
  )
}

export default function LegalPage({ kind }) {
  const navigate = useNavigate()
  const { t } = useT()
  return (
    <div className="bg-bg h-full overflow-y-auto overflow-x-hidden" style={{ WebkitOverflowScrolling: "touch", overscrollBehavior: "contain", paddingBottom: 'calc(96px + env(safe-area-inset-bottom, 0px))' }}>
      <header
        className="flex items-center gap-2 px-4"
        style={{ height: 52, borderBottom: '1px solid var(--color-border)', position: 'sticky', top: 0, backgroundColor: 'var(--color-bg)', zIndex: 10 }}
      >
        <button
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
          aria-label={t('Zurück')}
          style={{ width: 40, height: 40, border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <ArrowLeft size={20} />
        </button>
        <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--color-text)' }}>
          {kind === 'privacy' ? t('Datenschutz') : kind === 'support' ? t('Support') : kind === 'imprint' ? t('Impressum') : kind === 'child-safety' ? t('Kinderschutz') : t('Nutzungsbedingungen')}
        </span>
      </header>
      <article className="legal-content" style={{ padding: '8px 20px', maxWidth: 680, margin: '0 auto' }}>
        {kind === 'privacy' ? <Privacy /> : kind === 'support' ? <Support /> : kind === 'imprint' ? <Imprint /> : kind === 'child-safety' ? <ChildSafety /> : <Terms />}
      </article>
    </div>
  )
}
