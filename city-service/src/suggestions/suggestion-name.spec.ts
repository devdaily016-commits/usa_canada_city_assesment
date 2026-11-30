import {
  displayName,
  distinctNames,
  type NamedPlace,
} from './suggestion-name.js';

const place = (overrides: Partial<NamedPlace> = {}): NamedPlace => ({
  id: 1,
  name: 'Langley',
  region: 'BC',
  country: 'CA',
  latitude: 49.10107,
  longitude: -122.65883,
  ...overrides,
});

describe('displayName', () => {
  it('names the region and country', () => {
    expect(displayName(place())).toBe('Langley, BC, Canada');
    expect(displayName(place({ region: 'WA', country: 'US' }))).toBe(
      'Langley, WA, USA',
    );
  });

  it('leaves out a missing region', () => {
    expect(displayName(place({ region: null }))).toBe('Langley, Canada');
  });
});

describe('distinctNames', () => {
  it('keeps names that already differ', () => {
    expect(
      distinctNames([place(), place({ id: 2, region: 'WA', country: 'US' })]),
    ).toEqual(['Langley, BC, Canada', 'Langley, WA, USA']);
  });

  it('adds coordinates when two places share a name', () => {
    expect(
      distinctNames([
        place(),
        place({ id: 2, latitude: 49.08297, longitude: -122.5859 }),
        place({ id: 3, name: 'Surrey' }),
      ]),
    ).toEqual([
      'Langley, BC, Canada (49.101, -122.659)',
      'Langley, BC, Canada (49.083, -122.586)',
      'Surrey, BC, Canada',
    ]);
  });

  it('adds the id when the coordinates match too', () => {
    expect(distinctNames([place(), place({ id: 2 })])).toEqual([
      'Langley, BC, Canada (49.101, -122.659) #1',
      'Langley, BC, Canada (49.101, -122.659) #2',
    ]);
  });
});
