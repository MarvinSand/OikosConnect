// Bibelverweis (USFM-Buchcode). Der Text kommt immer aus der App-Bibel, nie aus dem Code.
export const v = (book, chapter, verseStart, verseEnd = verseStart) => ({ book, chapter, verseStart, verseEnd })
