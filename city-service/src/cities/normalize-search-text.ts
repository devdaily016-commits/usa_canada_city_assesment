/**
 * Turns a city name or a search term into the form used for matching, so that
 * case, accents and punctuation do not matter. Stored names and search terms
 * must both go through this function.
 */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '') // accents: "Montréal" -> "Montreal"
    .toLowerCase()
    .replace(/['‘’ʼ`]/g, '') // apostrophes join: "John's" -> "johns"
    .replace(/[^\p{L}\p{N}]+/gu, ' ') // other punctuation separates words
    .trim();
}
