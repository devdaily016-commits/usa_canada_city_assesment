import type { Country } from '../cities/regions.js';

const COUNTRY_NAMES: Readonly<Record<Country, string>> = {
  CA: 'Canada',
  US: 'USA',
};

export interface NamedPlace {
  id: number;
  name: string;
  region: string | null;
  country: Country;
  latitude: number;
  longitude: number;
}

/** For example "Victoria, BC, Canada". */
export function displayName(place: NamedPlace): string {
  return [place.name, place.region, COUNTRY_NAMES[place.country]]
    .filter(Boolean)
    .join(', ');
}

/**
 * Display names that are all different within one list. Some distinct places
 * share name, region and country, so those also get their coordinates, and the
 * id if even the coordinates match.
 */
export function distinctNames(places: NamedPlace[]): string[] {
  let names = places.map(displayName);
  const suffixes = [
    (place: NamedPlace) =>
      `(${place.latitude.toFixed(3)}, ${place.longitude.toFixed(3)})`,
    (place: NamedPlace) => `#${place.id}`,
  ];
  for (const suffix of suffixes) {
    const repeated = duplicates(names);
    names = names.map((name, index) =>
      repeated.has(name) ? `${name} ${suffix(places[index])}` : name,
    );
  }
  return names;
}

function duplicates(values: string[]): Set<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const value of values) {
    (seen.has(value) ? repeated : seen).add(value);
  }
  return repeated;
}
