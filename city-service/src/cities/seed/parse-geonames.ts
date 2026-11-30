/** A city as read from the GeoNames data set. */
export interface SeedCity {
  id: number;
  name: string;
  country: 'CA' | 'US';
  region: string;
  latitude: number;
  longitude: number;
  population: number;
}

// GeoNames identifies Canadian provinces by number and US states by postal code.
const CANADIAN_PROVINCES: Readonly<Record<string, string>> = {
  '01': 'AB',
  '02': 'BC',
  '03': 'MB',
  '04': 'NB',
  '05': 'NL',
  '07': 'NS',
  '08': 'ON',
  '09': 'PE',
  '10': 'QC',
  '11': 'SK',
  '12': 'YT',
  '13': 'NT',
  '14': 'NU',
};

const REQUIRED_COLUMNS = [
  'id',
  'name',
  'lat',
  'long',
  'country',
  'admin1',
  'population',
] as const;

type Column = (typeof REQUIRED_COLUMNS)[number];

/**
 * Parses the tab-separated GeoNames export. The format has no quoting: a double
 * quote is an ordinary character. Throws on the first invalid row.
 */
export function parseGeonames(content: string): SeedCity[] {
  const [header = '', ...lines] = content.split(/\r?\n/);
  const columns = header.split('\t');
  const missing = REQUIRED_COLUMNS.filter((name) => !columns.includes(name));
  if (missing.length > 0) {
    throw new Error(`Data set is missing columns: ${missing.join(', ')}`);
  }

  return lines.flatMap((line, index) => {
    if (line === '') return [];

    const lineNumber = index + 2;
    const fields = line.split('\t');
    if (fields.length !== columns.length) {
      throw new Error(
        `Line ${lineNumber}: expected ${columns.length} fields, found ${fields.length}`,
      );
    }
    const field = (name: Column): string => fields[columns.indexOf(name)];

    return [toCity(field, lineNumber)];
  });
}

function toCity(field: (name: Column) => string, lineNumber: number): SeedCity {
  const fail = (column: Column): never => {
    throw new Error(`Line ${lineNumber}: invalid ${column} "${field(column)}"`);
  };
  const number = (column: Column): number => {
    const text = field(column);
    const value = Number(text);
    return text.trim() !== '' && Number.isFinite(value) ? value : fail(column);
  };

  const country = field('country');
  if (country !== 'CA' && country !== 'US') return fail('country');

  const admin1 = field('admin1');
  const region = country === 'CA' ? CANADIAN_PROVINCES[admin1] : admin1;
  if (!region || !/^[A-Z]{2}$/.test(region)) return fail('admin1');

  const name = field('name');
  if (name.trim() === '') return fail('name');

  return {
    id: number('id'),
    name,
    country,
    region,
    latitude: number('lat'),
    longitude: number('long'),
    population: number('population'),
  };
}
