import { seedCities } from '../src/cities/seed/seed-cities.js';
import { runMigrations } from '../src/database/migrations.js';
import { createTestApp, type TestApp } from './support/test-app.js';

describe('Database setup', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(async () => {
    await testApp?.close();
  });

  const count = async (): Promise<number> => {
    const { rows } = await testApp.database.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM cities',
    );
    return rows[0].total;
  };

  const insertCity = (latitude: number) =>
    testApp.database.query<{ id: string }>(
      `INSERT INTO cities
         (name, search_name, country, latitude, longitude, population)
       VALUES ('Newtown', 'newtown', 'CA', $1, 0, 6000)
       RETURNING id`,
      [latitude],
    );

  it('loads the whole data set on first start', async () => {
    expect(await count()).toBe(7237);

    const { rows } = await testApp.database.query(
      `SELECT name, search_name, country, region
         FROM cities WHERE id = 6077243`,
    );
    expect(rows).toEqual([
      {
        name: 'Montréal',
        search_name: 'montreal',
        country: 'CA',
        region: 'QC',
      },
    ]);
  });

  it('keeps edits and permanent deletions when it runs again', async () => {
    await testApp.database.query('DELETE FROM cities WHERE id = 5881791');
    await testApp.database.query(
      'UPDATE cities SET population = 1 WHERE id = 6174041',
    );

    expect(await runMigrations(testApp.database)).toEqual([]);
    expect(await seedCities(testApp.database)).toBeNull();

    expect(await count()).toBe(7236);
    const { rows } = await testApp.database.query(
      'SELECT population::int AS population FROM cities WHERE id = 6174041',
    );
    expect(rows).toEqual([{ population: 1 }]);
  });

  it('loads the data once when several instances start together', async () => {
    await testApp.database.query(
      `DROP TABLE city_suggestion_counts, cities, data_seeds,
         schema_migrations`,
    );

    const migrations = await Promise.all(
      Array.from({ length: 4 }, () => runMigrations(testApp.database)),
    );
    const seeds = await Promise.all(
      Array.from({ length: 4 }, () => seedCities(testApp.database)),
    );

    expect(migrations.flat()).toEqual([
      '0001_create_cities.sql',
      '0002_create_city_suggestion_counts.sql',
    ]);
    expect(seeds.filter((result) => result !== null)).toEqual([7237]);
    expect(await count()).toBe(7237);
  });

  it('gives new cities ids above the GeoNames range', async () => {
    const { rows } = await insertCity(10);
    expect(Number(rows[0].id)).toBeGreaterThanOrEqual(1_000_000_000);
  });

  it.each([91, -91, Number.NaN])(
    'refuses to store latitude %s',
    async (latitude) => {
      await expect(insertCity(latitude)).rejects.toThrow('latitude');
    },
  );
});
