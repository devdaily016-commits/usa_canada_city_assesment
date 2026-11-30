import { readFileSync } from 'node:fs';
import { normalizeSearchText } from '../normalize-search-text.js';
import { parseGeonames } from './parse-geonames.js';

const HEADER = 'id\tname\tlat\tlong\tcountry\tadmin1\tpopulation';

const parseRow = (row: string) => parseGeonames(`${HEADER}\n${row}\n`);

describe('parseGeonames', () => {
  it('reads a row and translates the Canadian province code', () => {
    expect(
      parseRow('6174041\tVictoria\t48.43294\t-123.3693\tCA\t02\t289625'),
    ).toEqual([
      {
        id: 6174041,
        name: 'Victoria',
        country: 'CA',
        region: 'BC',
        latitude: 48.43294,
        longitude: -123.3693,
        population: 289625,
      },
    ]);
  });

  it('treats a double quote as an ordinary character', () => {
    const [city] = parseRow('1\tThe "City"\t1\t2\tUS\tTX\t6000');
    expect(city.name).toBe('The "City"');
  });

  it.each([
    ['country', '1\tA\t1\t2\tMX\tTX\t6000'],
    ['admin1', '1\tA\t1\t2\tCA\t06\t6000'],
    ['name', '1\t \t1\t2\tUS\tTX\t6000'],
    ['lat', '1\tA\t\t2\tUS\tTX\t6000'],
    ['population', '1\tA\t1\t2\tUS\tTX\tmany'],
  ])('rejects an invalid %s and names the line', (column, row) => {
    expect(() => parseRow(row)).toThrow(`Line 2: invalid ${column}`);
  });

  it('rejects a row with the wrong number of fields', () => {
    expect(() => parseRow('1\tA\t1')).toThrow('Line 2: expected 7 fields');
  });

  it('rejects a file without the required columns', () => {
    expect(() => parseGeonames('id\tname\n')).toThrow('missing columns');
  });

  it('reads every row of the shipped data set', () => {
    const cities = parseGeonames(
      readFileSync('data/cities_canada-usa.tsv', 'utf8'),
    );

    expect(cities).toHaveLength(7237);
    expect(new Set(cities.map((city) => city.id)).size).toBe(7237);
    expect(cities.filter((city) => city.country === 'CA')).toHaveLength(416);
    expect(cities.every((city) => normalizeSearchText(city.name) !== '')).toBe(
      true,
    );
  });
});
