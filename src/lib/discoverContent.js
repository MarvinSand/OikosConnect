// Inhalte für den Bereich „Entdecke Jesus“ (Home → dritter Tab).
// Deutsch ist Quellsprache (wie überall in der App, siehe i18n). Bibeltexte
// stehen NICHT hier: `verses` sind nur Verweise, der Text kommt über die
// App-Bibel in der gewählten Übersetzung.
//
// Neue Einheit: Objekt unten ergänzen, `id` nie ändern (steht in der DB).
// `audioUrl` ist für später vorgesehen (Audio-Einführung), aktuell null.

export const DISCOVER_PATHS = [
  {
    id: 'entdecke',
    title: 'Entdecke Jesus',
    subtitle: 'Für alle, die Jesus kennenlernen und ehrliche Fragen stellen wollen.',
    emoji: '🔍',
    available: true,
  },
  {
    id: 'mehr_als_sonntag',
    title: 'Mehr als Sonntag',
    subtitle: 'Für alle, die im Glauben aufgewachsen sind und Jüngerschaft und Mission wirklich leben möchten.',
    emoji: '🔥',
    available: false,
  },
]

const v = (book, chapter, verseStart, verseEnd, label) => ({ book, chapter, verseStart, verseEnd, label })

export const ENTDECKE_UNITS = [
  {
    id: 'u1',
    title: 'Gibt es Gott?',
    teaser: 'Spuren, die auf einen Schöpfer hinweisen.',
    minutes: 5,
    intro: 'Viele fragen sich irgendwann: Ist da mehr als das, was ich sehe? Du musst das nicht sofort glauben. Schau dir einfach an, was die Bibel dazu sagt und ob es zu deiner Erfahrung passt.',
    verses: [v('PSA', 19, 2, 5, 'Psalm 19,2-5'), v('ROM', 1, 20, 20, 'Römer 1,20')],
    answer: 'Die Bibel beweist Gott nicht mit einer Formel, sie zeigt auf Spuren: Die Schönheit der Schöpfung, unser Gewissen und die Sehnsucht nach Sinn deuten über uns hinaus. Glaube bedeutet nicht, den Verstand abzugeben. Er ist eine Antwort auf diese Spuren und ein Vertrauen, das wachsen darf. Gott lädt dich ein, ehrlich zu suchen. Wer sucht, wird finden, sagt Jesus.',
    question: 'Wann hast du zuletzt gedacht, dass es mehr geben muss als das, was du siehst? Was hat dich dahin gebracht?',
    prayer: 'Gott, wenn es dich gibt, dann zeig dich mir. Ich möchte ehrlich suchen. Hilf mir, dich zu erkennen. Amen.',
  },
  {
    id: 'u2',
    title: 'Wer ist Jesus?',
    teaser: 'Mehr als ein Lehrer: Gott kommt zu uns.',
    minutes: 5,
    intro: 'Fast alle kennen den Namen Jesus. Aber wer war er wirklich? Ein guter Mensch, ein Prophet oder mehr? Das Johannesevangelium beginnt mit einer klaren Aussage.',
    verses: [v('JHN', 1, 1, 14, 'Johannes 1,1-14')],
    answer: 'Johannes nennt Jesus „das Wort“. Er war von Anfang an bei Gott, er war Gott und wurde Mensch. Jesus hat nicht nur über Gott geredet, er hat ihn sichtbar gemacht. In ihm kommt Gott uns nahe, mit Liebe, Wahrheit und Vergebung. Deshalb ist er mehr als ein Vorbild: Er ist der, der uns zu Gott bringt.',
    question: 'Was hast du bisher über Jesus gehört oder gedacht? Was davon möchtest du genauer prüfen?',
    prayer: 'Jesus, ich möchte dich wirklich kennenlernen, nicht nur das, was andere über dich sagen. Zeig mir, wer du bist. Amen.',
  },
  {
    id: 'u3',
    title: 'Warum lässt Gott Leid zu?',
    teaser: 'Eine ehrliche Antwort auf die schwerste Frage.',
    minutes: 6,
    intro: 'Krankheit, Krieg, Verlust: Diese Frage ist berechtigt, und niemand muss sie kleinreden. Die Bibel weicht ihr nicht aus.',
    verses: [v('JHN', 16, 33, 33, 'Johannes 16,33')],
    answer: 'Die Bibel sagt: Die Welt ist nicht, wie Gott sie gewollt hat. Leid gehört zu einer Welt, in der Menschen sich von Gott abgewendet haben. Eine vollständige Erklärung für jedes Leid gibt es nicht. Aber Gott bleibt nicht fern: In Jesus hat er selbst gelitten und ist mitten im Schmerz bei uns. Er verspricht, dass das Leid nicht das letzte Wort hat. Du darfst ihm deine Wut und deine Fragen ehrlich sagen.',
    question: 'Welches Leid beschäftigt dich oder jemanden, der dir wichtig ist? Was würdest du Gott gern dazu sagen?',
    prayer: 'Gott, ich verstehe vieles nicht und bin manchmal wütend oder traurig. Ich bringe dir meinen Schmerz. Sei bei mir. Amen.',
  },
  {
    id: 'u4',
    title: 'Ist die Bibel verlässlich?',
    teaser: 'Wie die Bibel entstanden ist und warum man ihr vertrauen kann.',
    minutes: 5,
    intro: 'Die Bibel ist alt. Kann man sich auf sie verlassen? Eine faire Frage, und du darfst sie prüfen.',
    verses: [v('2TI', 3, 16, 17, '2. Timotheus 3,16-17')],
    answer: 'Die Bibel besteht aus 66 Schriften von vielen Autoren über rund 1500 Jahre. Von den Evangelien gibt es außergewöhnlich viele frühe Abschriften, mehr als von jedem anderen antiken Text. Sie wurde sorgfältig weitergegeben. Christen glauben, dass Gott durch Menschen gesprochen hat. Der beste Test ist: Lies selbst, zum Beispiel das Johannesevangelium, und beobachte, was mit dir passiert.',
    question: 'Was hält dich bisher davon ab, in der Bibel zu lesen? Was wäre ein kleiner erster Schritt?',
    prayer: 'Gott, wenn die Bibel wirklich dein Wort ist, dann sprich durch sie zu mir. Öffne mir Herz und Verstand. Amen.',
  },
  {
    id: 'u5',
    title: 'Was bringt mir der Glaube im Alltag?',
    teaser: 'Leben in Fülle: was sich verändern kann.',
    minutes: 5,
    intro: 'Glaube soll nicht nur Sonntagssache sein. Was verändert es konkret, mit Jesus zu leben?',
    verses: [v('JHN', 10, 10, 10, 'Johannes 10,10')],
    answer: 'Jesus verspricht „Leben in Fülle“. Das heißt nicht, dass nichts Schweres mehr passiert. Es heißt: Du bist nicht allein, du bekommst Frieden, Hoffnung und eine Richtung. Du darfst mit Gott reden wie mit einem Vater, du gehörst zu einer Familie, und dein Leben hat einen Sinn über dich selbst hinaus.',
    question: 'Wo in deinem Alltag wünschst du dir mehr Frieden, Halt oder Richtung?',
    prayer: 'Jesus, ich wünsche mir ein Leben, das trägt. Zeig mir, wie es aussieht, mit dir zu leben, ganz praktisch in meinem Alltag. Amen.',
  },
  {
    id: 'u6',
    title: 'Vergebung und Neuanfang',
    teaser: 'Schuld loswerden und neu beginnen.',
    minutes: 5,
    intro: 'Jeder hat Dinge getan, auf die er nicht stolz ist. Was passiert mit Schuld? Und kann man wirklich neu anfangen?',
    verses: [v('1JN', 1, 9, 9, '1. Johannes 1,9')],
    answer: 'Die gute Nachricht: Jesus ist am Kreuz für unsere Schuld gestorben und auferstanden. Wer sie ehrlich vor Gott bringt, bekommt Vergebung, nicht weil er sie verdient, sondern aus Gnade. Das ist ein echter Neuanfang. Du musst nicht erst besser werden, du darfst so kommen, wie du bist.',
    question: 'Was möchtest du loswerden oder hinter dir lassen? Was würde sich ändern, wenn es vergeben wäre?',
    prayer: 'Gott, ich bringe dir, was mich belastet. Bitte vergib mir und schenke mir einen Neuanfang. Danke, dass du das möglich gemacht hast. Amen.',
  },
  {
    id: 'u7',
    title: 'Wie fange ich an?',
    teaser: 'Dein nächster Schritt mit Jesus.',
    minutes: 6,
    intro: 'Du hast sechs Fragen angeschaut. Jetzt geht es um die Frage, die nur du beantworten kannst: Möchtest du Jesus folgen?',
    verses: [v('JHN', 3, 16, 16, 'Johannes 3,16'), v('ROM', 10, 9, 10, 'Römer 10,9-10')],
    answer: 'Christ wird man nicht durch Leistung, sondern durch Vertrauen: Du glaubst, dass Jesus für dich gestorben und auferstanden ist, und du gibst ihm dein Leben. Dazu brauchst du keine perfekten Worte, ein ehrliches Gebet reicht. Danach beginnt der Weg: in der Bibel lesen, beten und Gemeinschaft mit anderen Christen haben. Du musst ihn nicht allein gehen.',
    question: 'Wo stehst du gerade mit Jesus? Was ist dein nächster Schritt?',
    prayer: 'Jesus, ich glaube, dass du für mich gestorben und auferstanden bist. Ich möchte dir folgen. Vergib mir, komm in mein Leben und führe mich. Amen.',
    decision: true,
  },
]

export const UNITS_BY_PATH = {
  entdecke: ENTDECKE_UNITS,
  mehr_als_sonntag: [],
}
