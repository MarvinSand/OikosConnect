// Leichte, lokale Spracherkennung (kein Netzwerk, keine Kosten) – nur um zu entscheiden,
// ob unter einem Nutzertext „Übersetzen“ erscheint. Liefert einen App-Sprachcode
// (siehe LANGUAGES in i18n) oder null, wenn unklar/zu kurz. Bewusst vorsichtig:
// Im Zweifel null → kein Knopf (lieber keiner als einer auf Text in der eigenen Sprache).

const SCRIPTS = [
  ['he', /[\u0590-\u05FF]/g],
  ['el', /[\u0370-\u03FF]/g],
  ['ko', /[\uAC00-\uD7AF\u1100-\u11FF]/g],
  ['ja', /[\u3040-\u30FF]/g],
  ['zh', /[\u4E00-\u9FFF]/g],
  ['hi', /[\u0900-\u097F]/g],
  ['ar', /[\u0600-\u06FF]/g],
  ['ru', /[\u0400-\u04FF]/g],
]

const W = s => new Set(s.split(' '))
const STOP = {
  de: W('der die das und ist nicht ich du wir ihr mit für auf von zu den dem ein eine einen aber auch wie was wenn dass noch nur sich bei nach über aus im als so mein dein haben hat sind war wird gott herr danke bitte'),
  en: W('the and is are was were you your not with for that this have has from they will would can what when which about just but all our out one more please thank god lord'),
  es: W('el la los las y es no que de en un una por con para su como más pero este esta mi tu te se lo al del muy dios señor gracias'),
  fr: W('le la les et est ne pas que de des du un une pour avec dans sur son mais ce cette mon ton vous nous je il elle qui au aux très dieu seigneur merci'),
  it: W('il lo la gli le e è non che di del della un una per con su come più ma questo questa mio tuo io tu noi voi sono dio signore grazie'),
  pt: W('o a os as e é não que de do da em um uma para com por como mais mas este esta meu seu eu você nós são deus senhor obrigado'),
  nl: W('de het een en is niet dat van voor met op te zijn maar ook ik je we jullie hebben heeft wordt naar om God Heer dank'),
  pl: W('i w nie na to się jest z że do jak ale co dla po przez ten ta mój twój ja ty my wy są był Bóg Pan dziękuję'),
  ru: W('и в не на что я с он как это но по из за то все мы вы они был Бог Господь спасибо'),
  uk: W('і в не на що я з він як це але по із за то все ми ви вони був Бог Господь дякую'),
  ro: W('și în nu de la cu pe că este sunt un o pentru mai dar acest această eu tu noi voi Dumnezeu Domnul mulțumesc'),
  cs: W('a v je se na že to s z do ale jak pro když jsem jsi jsme jsou byl Bůh Pán děkuji'),
  hu: W('a az és nem hogy egy van is meg de én te mi ti ő ez az Isten Úr köszönöm'),
  sv: W('och att det som en är på för med inte jag du vi ni har kan om men till av Gud Herren tack'),
  da: W('og at det som en er på for med ikke jeg du vi I har kan om men til af Gud Herren tak'),
  no: W('og at det som en er på for med ikke jeg du vi dere har kan om men til av Gud Herren takk'),
  fi: W('ja on ei että se oli kuin mutta tai minä sinä me te he Jumala Herra kiitos'),
  tr: W('ve bir bu da de için ile ben sen biz siz değil çok ama gibi daha Tanrı Rab teşekkürler'),
  id: W('dan yang di ke dari ini itu dengan untuk tidak saya kamu kami kita adalah akan pada Tuhan Allah terima kasih'),
  tl: W('ang ng sa na at ay mga ako ikaw kami kayo hindi para ito Diyos Panginoon salamat'),
  sw: W('na ya wa kwa ni za katika la hii huyo sisi wewe Mungu Bwana asante'),
}
// Sprachen, die sich nicht sicher trennen lassen → als eine Gruppe behandeln
const GROUP = { no: 'da', da: 'da', ru: 'ru', uk: 'ru' }

export function detectLang(text) {
  const s = String(text || '').replace(/https?:\/\/\S+|[@#]\w+|\[[^\]]*\]\([^)]*\)/g, ' ').trim()
  if (s.replace(/\s/g, '').length < 12) return null

  // Schrift-basiert (Nicht-Latein)
  const letters = s.replace(/[\s\d\p{P}\p{S}]/gu, '').length || 1
  for (const [code, re] of SCRIPTS) {
    const n = (s.match(re) || []).length
    if (n / letters > 0.4) {
      if (code === 'ar') return /[\u067E\u0686\u0698\u06AF]/.test(s) ? 'fa' : 'ar'
      if (code === 'zh' && /[\u3040-\u30FF]/.test(s)) return 'ja'
      if (code === 'ru') return /[іїєґІЇЄҐ]/.test(s) ? 'uk' : 'ru'
      return code
    }
  }

  // Wortlisten (Latein/Kyrillisch)
  const tokens = s.toLowerCase().match(/[\p{L}]+/gu) || []
  if (tokens.length < 3) return null
  const scores = {}
  for (const [code, set] of Object.entries(STOP)) {
    let n = 0
    for (const t of tokens) if (set.has(t) || set.has(t.charAt(0).toUpperCase() + t.slice(1))) n++
    scores[code] = n
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1])
  const [best, bn] = ranked[0]
  if (bn < 2) return null
  // nächstbeste Sprache außerhalb derselben Gruppe darf nicht fast gleichauf liegen
  const other = ranked.find(([c]) => c !== best && (GROUP[c] || c) !== (GROUP[best] || best))
  if (other && other[1] * 1.6 > bn) return null
  return best
}

// Gleiche Sprache bzw. nicht trennbare Verwandte (da/no, ru/uk)?
export function sameLang(a, b) {
  if (!a || !b) return false
  return a === b || (GROUP[a] && GROUP[a] === GROUP[b])
}
