import { useId } from 'react'
import { ClipboardCheck, FileText, HandHeart, Home, MessageCircle, Mic, Phone, Play, Video } from 'lucide-react'
import { useT, getLocale } from '../../../i18n'
import { BLUE, Badge, Face, Lines, Stack, Txt, Wave } from './kit'
import './welcome.css'

// Je Funktion ein kleines Bild, das zeigt, was man dort tut. Bewegung läuft nur,
// solange die Karte aktiv ist (Klasse „on“ am Karten-Element).

const DUSK = { study: ['#0C2B4E', '#1C5C8C'], bible: ['#4A2A18', '#B0713A'], creeds: ['#2A1657', '#7B3FA0'], map: ['#0A1630', '#23407A'], mode: ['#08353A', '#1C8278'], live: ['#0A0F2C', '#2B1D52'], goals: ['#3D2508', '#B9822A'], streak: ['#3A1212', '#B4472A'], widgets: ['#1B2A63', '#7A5AA8'], community: ['#12324A', '#2A7F9E'], feed: ['#3B1440', '#B0447A'], chat: ['#0B2740', '#176A94'], world: ['#CFE6D2', '#E9F0DC'], events: ['#4B1530', '#D9653B'] }

function Frame({ kind, children }) {
  const id = `ws${useId().replace(/:/g, '')}`
  const [a, b] = DUSK[kind]
  return (
    <svg className="ws" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>
      </defs>
      <rect width="320" height="200" fill={`url(#${id})`} />
      {children}
    </svg>
  )
}

// ─── Bibelstudium: Videokacheln + dieselbe Stelle für alle ───
function Study() {
  const { t } = useT()
  const tiles = [['mia', 18, 34, '#7A3350'], ['ben', 92, 34, '#24507C'], ['amara', 18, 94, '#7A5320'], ['jonas', 92, 94, '#1F6348']]
  return (
    <Frame kind="study">
      {tiles.map(([who, x, y, bg], i) => (
        <g key={who}>
          <clipPath id={`tile-${who}`}><rect x={x} y={y} width="68" height="54" rx="10" /></clipPath>
          <rect x={x} y={y} width="68" height="54" rx="10" fill={bg} />
          <g clipPath={`url(#tile-${who})`}><Face who={who} x={x + 34} y={y + 32} r={23} bare /></g>
          {i === 1 && <rect className="ws-ring" x={x} y={y} width="68" height="54" rx="10" fill="none" stroke={BLUE} strokeWidth="2.5" />}
        </g>
      ))}
      <g transform="translate(43 157)">
        {[[Mic, '#ffffff2e'], [Video, '#ffffff2e'], [Phone, '#FF453A']].map(([Icon, bg], i) => (
          <g key={i} transform={`translate(${i * 33} 0)`}>
            <circle cx="13" cy="13" r="13" fill={bg} />
            <Icon x={6.5} y={6.5} width={13} height={13} color="#fff" strokeWidth={2.2} style={i === 2 ? { transform: 'rotate(135deg)', transformOrigin: '13px 13px', transformBox: 'view-box' } : undefined} />
          </g>
        ))}
      </g>
      <g transform="translate(174 22)">
        <rect width="128" height="160" rx="14" fill="#FFFDF7" />
        <Txt x="14" y="28" size="13" weight="700" fill="#14202B">{t('Psalm 23')}</Txt>
        <rect className="ws-mark" x="8" y="40" width="113" height="56" rx="6" fill="#A9E2FB" />
        <Lines text={t('Der HERR ist mein|Hirte, mir wird|nichts mangeln.')} x="14" y="55" lh={17} size="11.5" weight="500" fill="#14202B" serif />
        {[[96, 108], [84, 120], [100, 132], [56, 144]].map(([w, y]) => <rect key={y} x="14" y={y} width={w} height="4.5" rx="2.2" fill="#DDD8CB" />)}
      </g>
      <Badge x={250} y={13} w={52}>LIVE</Badge>
    </Frame>
  )
}

// ─── Bibel: markierter Vers mit Farben und Querverweisen ─────
function Bible() {
  const { t } = useT()
  return (
    <Frame kind="bible">
      <rect x="20" y="18" width="172" height="200" rx="16" fill="#FFFBF1" />
      <Txt x="36" y="43" size="13" weight="700" fill="#3A2414">{t('Johannes 3')}</Txt>
      {[[140, 54], [118, 65]].map(([w, y]) => <rect key={y} x="36" y={y} width={w} height="4.5" rx="2.2" fill="#E6DCC6" />)}
      <rect className="ws-mark" x="29" y="78" width="154" height="58" rx="7" fill="#FFE08A" />
      <Lines text={t('Also hat Gott die Welt|geliebt, dass er seinen|Sohn gab')} x="36" y="94" lh={17.5} size="12.5" weight="500" fill="#3A2414" serif />
      {[[134, 146], [142, 157], [96, 168], [128, 179], [110, 190]].map(([w, y]) => <rect key={y} x="36" y={y} width={w} height="4.5" rx="2.2" fill="#E6DCC6" />)}
      <g fill="none" stroke="#FFE08A" strokeWidth="2" strokeDasharray="3 5" strokeLinecap="round" className="ws-dash">
        <path d="M183 98C200 92 200 66 212 62" /><path d="M183 110C200 112 200 116 212 117" />
      </g>
      {[[t('Römer 5,8'), 44], [t('1. Joh 4,9'), 99]].map(([label, y]) => (
        <g key={y}>
          <rect x="212" y={y} width="92" height="36" rx="12" fill="#fff" fillOpacity=".95" />
          <Txt x="258" y={y + 22.5} size="12" weight="700" fill="#0A6C9C" textAnchor="middle">{label}</Txt>
        </g>
      ))}
      <g transform="translate(206 150)">
        <rect width="102" height="30" rx="15" fill="#1C1C1E" />
        {['#FFD84D', '#FF9DB8', '#8FE0AE', '#8CCBFF'].map((c, i) => <circle key={c} cx={18 + i * 22} cy="15" r="7.5" fill={c} stroke="#fff" strokeWidth={i ? 0 : 2} />)}
      </g>
    </Frame>
  )
}

// ─── Bekenntnisse: Vorlesen und Mitlesen ─────────────────────
function Creeds() {
  const { t } = useT()
  return (
    <Frame kind="creeds">
      <circle cx="262" cy="30" r="90" fill="#FFB36B" opacity=".16" />
      <Txt x="26" y="44" size="16" weight="700" fill="#fff" fillOpacity=".38">{t('Mir ist vergeben.')}</Txt>
      <Txt x="26" y="80" size="21" weight="800" className="ws-glow">{t('Ich bin Gottes Kind.')}</Txt>
      <Txt x="26" y="112" size="16" weight="700" fill="#fff" fillOpacity=".38">{t('Ich bin nie allein.')}</Txt>
      <g transform="translate(20 136)">
        <rect width="280" height="46" rx="23" fill="#fff" fillOpacity=".16" />
        <circle cx="25" cy="23" r="16" fill="#fff" />
        <Play x={18.5} y={16} width={14} height={14} color="#4B2380" fill="#4B2380" />
        <Wave x={54} y={23} n={41} gap={5.2} color="#fff" dim="#ffffff66" played={0.4} h={22} />
      </g>
    </Frame>
  )
}

// ─── Oikos Map: du in der Mitte, dein Umfeld drumherum ───────
function OikosMap() {
  const { t } = useT()
  const net = [['mia', 78, 50, '#FF7A9E'], ['ben', 60, 128, '#FF7A9E'], ['lea', 134, 168, '#FFC24D'], ['jonas', 214, 158, '#5FD38D'], ['amara', 264, 98, '#5FD38D'], ['sam', 226, 38, '#5AC8FA']]
  return (
    <Frame kind="map">
      {[48, 84].map(r => <circle key={r} cx="160" cy="100" r={r} fill="none" stroke="#fff" strokeOpacity=".09" />)}
      {net.map(([who, x, y, c]) => <line key={who} x1="160" y1="100" x2={x} y2={y} stroke={c} strokeOpacity=".75" strokeWidth="2" />)}
      <circle className="ws-pulse" cx="160" cy="100" r="27" fill={BLUE} fillOpacity=".5" />
      <circle cx="160" cy="100" r="27" fill="#fff" />
      <Txt x="160" y="105.5" size="15" weight="800" fill="#0A1630" textAnchor="middle">{t('Du')}</Txt>
      {net.map(([who, x, y, c], i) => <Face key={who} who={who} x={x} y={y} r={19} ring={c} className={i % 2 ? 'ws-float' : 'ws-float late'} />)}
      <g transform="translate(282 80)"><circle r="12" fill="#FFC24D" /><text y="4.6" fontSize="13" textAnchor="middle">🙏</text></g>
    </Frame>
  )
}

// ─── Gebetsmodus: ein Anliegen nach dem anderen ──────────────
function PrayerMode() {
  const { t } = useT()
  return (
    <Frame kind="mode">
      <g transform="translate(92 14)">{[0, 1, 2, 3].map(i => <rect key={i} x={i * 35} width="30" height="4" rx="2" fill="#fff" fillOpacity={i < 2 ? 1 : 0.3} />)}</g>
      <rect x="62" y="44" width="196" height="136" rx="20" fill="#fff" fillOpacity=".16" transform="rotate(6 160 112)" />
      <rect x="62" y="38" width="196" height="136" rx="20" fill="#fff" fillOpacity=".28" transform="rotate(-4 160 106)" />
      <g className="ws-float">
        <rect x="62" y="32" width="196" height="144" rx="20" fill="#fff" />
        <Face who="ben" x={160} y={63} r={21} />
        <Txt x="160" y="103" size="16" weight="800" fill="#0B2E30" textAnchor="middle">{t('Für Ben')}</Txt>
        <Txt x="160" y="120" size="11.5" weight="500" fill="#4D6A6B" textAnchor="middle">{t('Kraft für die Prüfung')}</Txt>
        <rect x="104" y="133" width="112" height="30" rx="15" fill="#128277" />
        <Txt x="160" y="152.5" size="13" weight="700" textAnchor="middle">🙏 {t('Amen')}</Txt>
      </g>
    </Frame>
  )
}

// ─── Live-Gebet: Lichter rund um die Welt ────────────────────
const LIGHTS = [[118, 74], [150, 58], [186, 80], [206, 108], [128, 116], [164, 100], [178, 134], [140, 146], [200, 66]]
function Live() {
  const id = `gl${useId().replace(/:/g, '')}`
  return (
    <Frame kind="live">
      <defs><radialGradient id={id} cx=".35" cy=".3" r=".9"><stop offset="0" stopColor="#3E6BD0" /><stop offset=".55" stopColor="#1C2F78" /><stop offset="1" stopColor="#0B1238" /></radialGradient></defs>
      {[[30, 30], [62, 84], [24, 150], [290, 40], [268, 160], [300, 110], [84, 22], [250, 18]].map(([x, y], i) => <circle key={i} className="ws-blink" style={{ animationDelay: `${i * -0.4}s` }} cx={x} cy={y} r={i % 3 ? 1.3 : 2} fill="#FFE7B0" />)}
      <circle cx="160" cy="104" r="84" fill="#5C86FF" opacity=".14" />
      <circle cx="160" cy="104" r="72" fill={`url(#${id})`} />
      <g fill="none" stroke="#fff" strokeOpacity=".14">
        <ellipse cx="160" cy="104" rx="26" ry="72" /><ellipse cx="160" cy="104" rx="54" ry="72" /><path d="M88 104h144M98 68h124M98 140h124" />
      </g>
      {LIGHTS.map(([x, y], i) => (
        <g key={i}>
          <circle className="ws-pulse" style={{ animationDelay: `${i * -0.37}s` }} cx={x} cy={y} r="6" fill="#FFD27A" fillOpacity=".7" />
          <circle cx={x} cy={y} r="3.4" fill="#FFF1CF" />
        </g>
      ))}
      <Face who="mia" x={64} y={122} r={19} ring="#FFD27A" className="ws-float" />
      <Face who="sam" x={258} y={78} r={19} ring="#FFD27A" className="ws-float late" />
      <Face who="lea" x={244} y={152} r={16} ring="#FFD27A" className="ws-float" />
      <Badge x={16} y={14} w={52}>LIVE</Badge>
      <g fontSize="17" textAnchor="middle"><text className="ws-rise" x="90" y="98">🙏</text><text className="ws-rise late" x="284" y="62">🙏</text></g>
    </Frame>
  )
}

// ─── Gebetsziele: gemeinsam ein Ziel vollbeten ───────────────
function Goals() {
  const { t } = useT()
  const c = 2 * Math.PI * 58
  return (
    <Frame kind="goals">
      <circle cx="112" cy="100" r="58" fill="#00000030" stroke="#fff" strokeOpacity=".18" strokeWidth="13" />
      <g transform="rotate(-90 112 100)"><circle className="ws-goal" cx="112" cy="100" r="58" fill="none" stroke="#FFD37A" strokeWidth="13" strokeLinecap="round" strokeDasharray={`${c * 0.7} ${c}`} /></g>
      <Txt x="112" y="105" size="32" weight="800" textAnchor="middle" letterSpacing="-1">21</Txt>
      <Txt x="112" y="122" size="12" weight="600" fillOpacity=".8" textAnchor="middle">{t('von 30 Tagen')}</Txt>
      {[['amara', 218, 50], ['jonas', 268, 82], ['mia', 218, 112], ['sam', 268, 146]].map(([who, x, y], i) => (
        <g key={who}>
          <Face who={who} x={x} y={y} r={20} ring="#FFD37A" />
          <g transform={`translate(${x + 15} ${y + 14})`}><g className={i % 2 ? 'ws-pop' : 'ws-pop late'}><circle r="8" fill="#2FB567" stroke="#fff" strokeWidth="1.5" /><path d="M-3.5.2l2.5 2.5 4.5-5" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></g></g>
        </g>
      ))}
    </Frame>
  )
}

// ─── Gebetsserie: Flamme und Woche ───────────────────────────
const FLAME = ['M31.6 3.4c2.2 9.6-3.6 15-8.7 21.2C17.6 31 12 36.2 12 44.2 12 55.3 20.9 62 32 62s20-6.9 20-18c0-7.9-3.7-13.6-7.3-18.5-.5 4.1-2.2 6.9-5 8.5C41.9 22.2 39.9 9.8 31.6 3.4Z', 'M32.6 33.2c.7 5.3-9.6 8.3-9.6 16.2 0 6 4 9.6 9 9.6s9-3.4 9-9.2c0-4-1.9-6.6-3.6-8.9-.4 1.9-1.1 3-2.3 3.8.6-4.7-.3-8.9-2.5-11.5Z']
function Streak() {
  const { t } = useT()
  const day = new Intl.DateTimeFormat(getLocale(), { weekday: 'short', timeZone: 'UTC' })
  return (
    <Frame kind="streak">
      <circle cx="100" cy="72" r="58" fill="#FFB22E" opacity=".2" />
      <g transform="translate(54 14) scale(1.55)"><g className="ws-flame"><path d={FLAME[0]} fill="#FF7A1E" /><path d={FLAME[1]} fill="#FFE08A" /></g></g>
      <Txt x="172" y="80" size="54" weight="800" letterSpacing="-2">12</Txt>
      <Txt x="174" y="102" size="14" weight="700" fillOpacity=".88">{t('Tage in Folge')}</Txt>
      <g transform="translate(16 130)">
        <rect width="288" height="54" rx="18" fill="#000" fillOpacity=".24" />
        {Array.from({ length: 7 }, (_, i) => (
          <g key={i} transform={`translate(${27 + i * 39} 0)`}>
            <Txt y="17" size="10.5" weight="700" fillOpacity=".8" textAnchor="middle">{day.format(Date.UTC(2024, 0, 1 + i)).replace('.', '').slice(0, 3)}</Txt>
            <circle cy="34" r="11" fill={i < 5 ? '#FFB22E' : 'none'} stroke={i < 5 ? 'none' : '#fff'} strokeOpacity=".4" strokeWidth="1.8" strokeDasharray={i === 5 ? 'none' : '3 3'} />
            {i < 5 && <path d="M-4.5 34.3l3.2 3.2 6-6.5" fill="none" stroke="#4A1B08" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}
          </g>
        ))}
      </g>
    </Frame>
  )
}

// ─── Widgets: Handy mit Anliegen, Serie und Bekenntnis ───────
function Widgets() {
  const { t } = useT()
  return (
    <Frame kind="widgets">
      <circle cx="270" cy="30" r="80" fill="#FFB08A" opacity=".2" />
      <rect x="76" y="16" width="168" height="210" rx="30" fill="#060D20" stroke="#fff" strokeOpacity=".28" strokeWidth="2" />
      <g className="ws-float">
        <rect x="88" y="30" width="144" height="62" rx="17" fill="#17336A" />
        <Txt x="101" y="48" size="9.5" weight="700" fill={BLUE}>{t('Gebetsanliegen')}</Txt>
        <Lines text={t('Bitte betet für|meine Prüfung')} x={101} y={64} lh={15} size={12.5} weight={700} />
        <Face who="mia" x={212} y={72} r={11} />
      </g>
      <rect x="88" y="100" width="68" height="68" rx="17" fill="#17336A" />
      <g transform="translate(97 110) scale(.42)"><path d={FLAME[0]} fill="#FF7A1E" /><path d={FLAME[1]} fill="#FFE08A" /></g>
      <Txt x="126" y="131" size="21" weight="800">12</Txt>
      <Txt x="98" y="156" size="8.2" weight="600" fillOpacity=".8">{t('Tage in Folge')}</Txt>
      <rect x="164" y="100" width="68" height="68" rx="17" fill="#8C4C6C" />
      <Lines text={t('Jesus|ist mein|Herr')} x={175} y={121} lh={16} size={12.5} serif />
    </Frame>
  )
}

// ─── Communities: alles an einem Ort ─────────────────────────
function Community() {
  const { t } = useT()
  const tiles = [[MessageCircle, 'Chat', '#5AC8FA'], [HandHeart, t('Gebete'), '#FFC24D'], [FileText, t('Dokumente'), '#8FE0AE'], [ClipboardCheck, t('Challenges'), '#FF9DB8']]
  return (
    <Frame kind="community">
      <g transform="translate(20 18)">
        <rect width="280" height="58" rx="18" fill="#fff" />
        <rect x="10" y="10" width="38" height="38" rx="12" fill="#1F7FA6" />
        <Home x={19} y={19} width={20} height={20} color="#fff" strokeWidth={2.2} />
        <Txt x="60" y="35" size="16" weight="800" fill="#10293A">{t('Hauskreis')}</Txt>
        <Stack people={['mia', 'sam', 'lea', 'jonas']} x={196} y={29} r={14} />
      </g>
      {tiles.map(([Icon, label, c], i) => (
        <g key={i} transform={`translate(${20 + (i % 2) * 144} ${88 + (i > 1 ? 50 : 0)})`}>
          <rect width="136" height="42" rx="14" fill="#fff" fillOpacity=".15" />
          <circle cx="23" cy="21" r="13" fill={c} />
          <Icon x={16} y={14} width={14} height={14} color="#10293A" strokeWidth={2.3} />
          <Txt x="44" y="25.5" size="12.5" weight="700">{label}</Txt>
          {i === 0 && <g transform="translate(118 21)"><g className="ws-pop"><circle r="9" fill="#FF453A" /><Txt y="4" size="11" weight="800" textAnchor="middle">3</Txt></g></g>}
        </g>
      ))}
    </Frame>
  )
}

// ─── Feed: Zeugnis mit Reaktionen ────────────────────────────
function Feed() {
  const { t } = useT()
  return (
    <Frame kind="feed">
      <rect x="44" y="32" width="232" height="150" rx="20" fill="#fff" fillOpacity=".22" transform="rotate(4 160 100)" />
      <rect x="34" y="24" width="232" height="146" rx="20" fill="#fff" />
      <Face who="amara" x={62} y={53} r={16} />
      <Txt x="86" y="51" size="13.5" weight="800" fill="#24112A">Amara</Txt>
      <rect x="86" y="57.5" width="52" height="4.5" rx="2.2" fill="#E3D8E5" />
      <g transform="translate(174 42)"><rect width="78" height="22" rx="11" fill="#F6E3EE" /><Txt x="39" y="15" size="11" weight="700" fill="#A0316C" textAnchor="middle">{t('Zeugnis')}</Txt></g>
      <Lines text={t('Gott hat unser|Gebet erhört!')} x="50" y="98" lh={22} size="18" weight="800" fill="#24112A" letterSpacing="-.3" />
      <g transform="translate(50 134)">
        {[['❤️', '24'], ['🙏', '18'], ['💬', '7']].map(([e, n], i) => (
          <g key={e} transform={`translate(${i * 62} 0)`}><rect width="54" height="24" rx="12" fill="#F4EEF5" /><text x="10" y="17" fontSize="13">{e}</text><Txt x="30" y="16.5" size="12" weight="700" fill="#4A3350">{n}</Txt></g>
        ))}
      </g>
      <g fontSize="22" textAnchor="middle"><text className="ws-rise" x="286" y="118">❤️</text><text className="ws-rise late" x="296" y="78">🙏</text></g>
    </Frame>
  )
}

// ─── Chats: Text und Sprachnachricht ─────────────────────────
function Chat() {
  const { t } = useT()
  return (
    <Frame kind="chat">
      <Face who="lea" x={36} y={52} r={17} />
      <g transform="translate(62 28)">
        <path d="M18 0H172a18 18 0 0 1 18 18V26a18 18 0 0 1-18 18H6a6 6 0 0 1-6-6V18A18 18 0 0 1 18 0Z" fill="#fff" />
        <Txt x="16" y="27.5" size="14" weight="600" fill="#10293A">{t('Ich bete für dich')} 🙏</Txt>
      </g>
      <g transform="translate(92 86)">
        <path d="M20 0H190a20 20 0 0 1 20 20V44a6 6 0 0 1-6 6H20A20 20 0 0 1 0 30V20A20 20 0 0 1 20 0Z" fill={BLUE} />
        <circle cx="27" cy="25" r="15" fill="#04222F" />
        <Play x={21} y={18.5} width={13} height={13} color="#fff" fill="#fff" />
        <Wave x={52} y={25} n={22} gap={5.2} color="#04222F" dim="#04222F55" h={24} />
        <Txt x="196" y="29" size="11" weight="700" fill="#04222F" textAnchor="end">0:24</Txt>
      </g>
      <Face who="lea" x={36} y={164} r={17} />
      <g transform="translate(62 148)"><rect width="62" height="32" rx="16" fill="#fff" fillOpacity=".92" />{[0, 1, 2].map(i => <circle key={i} className="ws-type" style={{ animationDelay: `${i * 0.18}s` }} cx={18 + i * 13} cy="16" r="4" fill="#7C93A1" />)}</g>
    </Frame>
  )
}

// ─── Weltkarte: Geschwister und Gemeinden ────────────────────
const Church = ({ x, y }) => (
  <g transform={`translate(${x} ${y})`}><rect x="-16" y="-16" width="32" height="32" rx="10" fill={BLUE} stroke="#fff" strokeWidth="2.5" /><Home x={-8.5} y={-8.5} width={17} height={17} color="#04222F" strokeWidth={2.3} /></g>
)
function Roads() {
  return (
    <>
      <path d="M-10 150C50 120 80 170 140 150S240 90 330 120V210H-10Z" fill="#A9D3EE" />
      <path d="M190-10C200 40 260 40 330 34V-10Z" fill="#BCDDB4" />
      <g fill="none" stroke="#fff" strokeLinecap="round"><path d="M-10 70C70 50 110 90 180 70S270 60 330 80" strokeWidth="7" /><path d="M96-10C90 50 130 90 118 210" strokeWidth="5" /><path d="M236-10C226 60 260 110 244 210" strokeWidth="5" /><path d="M-10 26C40 34 70 20 96 24" strokeWidth="3.5" /></g>
    </>
  )
}
function World() {
  const { t } = useT()
  return (
    <Frame kind="world">
      <Roads />
      <Church x={52} y={114} />
      <Church x={214} y={150} />
      <Face who="jonas" x={62} y={44} r={18} ring={BLUE} />
      <Face who="amara" x={128} y={146} r={18} ring={BLUE} />
      <Face who="lea" x={214} y={38} r={18} ring={BLUE} />
      <Face who="sam" x={280} y={108} r={18} ring={BLUE} />
      <circle className="ws-pulse" cx="158" cy="86" r="24" fill="#0A84C6" fillOpacity=".45" />
      <Face who="mia" x={158} y={86} r={24} ring="#0A84C6" ringWidth={3} />
      <rect x="138" y="104" width="40" height="18" rx="9" fill="#0A84C6" stroke="#fff" strokeWidth="1.5" /><Txt x="158" y="117" size="11" weight="800" textAnchor="middle">{t('Du')}</Txt>
    </Frame>
  )
}

// ─── Events: Termin, Ort, wer kommt ──────────────────────────
function Events() {
  const { t } = useT()
  const month = new Intl.DateTimeFormat(getLocale(), { month: 'short', timeZone: 'UTC' }).format(Date.UTC(2024, 4, 24)).replace('.', '').toUpperCase()
  return (
    <Frame kind="events">
      <circle cx="286" cy="20" r="70" fill="#FFD37A" opacity=".22" />
      <g className="ws-float">
        <rect x="26" y="30" width="78" height="86" rx="18" fill="#fff" />
        <path d="M26 56V48a18 18 0 0 1 18-18H86a18 18 0 0 1 18 18V56Z" fill="#FF6B4A" />
        <Txt x="65" y="48" size="12" weight="800" textAnchor="middle" letterSpacing=".6">{month}</Txt>
        <Txt x="65" y="99" size="36" weight="800" fill="#3A1020" textAnchor="middle" letterSpacing="-1">28</Txt>
      </g>
      <Txt x="122" y="60" size="20" weight="800" letterSpacing="-.4">{t('Lobpreisabend')}</Txt>
      <Txt x="122" y="80" size="13" weight="600" fillOpacity=".85">{t('Freitag, 19:30 Uhr')}</Txt>
      <Stack people={['ben', 'mia', 'sam', 'lea', 'jonas']} x={135} y={104} r={13} />
      <g transform="translate(26 136)">
        <rect width="268" height="46" rx="16" fill="#fff" fillOpacity=".17" />
        <rect x="8" y="8" width="118" height="30" rx="15" fill="#fff" /><Txt x="67" y="27.5" size="13" weight="800" fill="#A2341F" textAnchor="middle">✓ {t('Ich bin dabei')}</Txt>
        <g className="ws-rise-soft" fontSize="20" textAnchor="middle"><text x="160" y="30">🎵</text><text x="198" y="30">🙌</text><text x="236" y="30">📍</text></g>
      </g>
    </Frame>
  )
}

export const SCENES = { study: Study, bible: Bible, creeds: Creeds, map: OikosMap, mode: PrayerMode, live: Live, goals: Goals, streak: Streak, widgets: Widgets, community: Community, feed: Feed, chat: Chat, world: World, events: Events }
