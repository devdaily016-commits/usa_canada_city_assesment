import { normalizeSearchText } from './normalize-search-text.js';

describe('normalizeSearchText', () => {
  it.each([
    ['Victoria', 'victoria'],
    ['Montréal', 'montreal'],
    ['MONTRÉAL', 'montreal'],
    ["St. John's", 'st johns'],
    ['St. John’s', 'st johns'],
    ['Saint-Jérôme', 'saint jerome'],
    ["L'Île-Perrot", 'lile perrot'],
    ['  New   York  ', 'new york'],
    ['Washington, D. C.', 'washington d c'],
  ])('turns %j into %j', (input, expected) => {
    expect(normalizeSearchText(input)).toBe(expected);
  });

  it.each(['', '   ', '---', '%_'])(
    'returns nothing for %j, which has no letters or digits',
    (input) => {
      expect(normalizeSearchText(input)).toBe('');
    },
  );
});
