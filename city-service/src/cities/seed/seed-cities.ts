import { readFile } from 'node:fs/promises';
import type { PoolClient } from 'pg';
import type { DatabaseService } from '../../database/database.service.js';
import { normalizeSearchText } from '../normalize-search-text.js';
import { parseGeonames, type SeedCity } from './parse-geonames.js';

// Resolves to <project>/data from both src/cities/seed and dist/cities/seed.
const DATA_FILE = new URL(
  '../../../data/cities_canada-usa.tsv',
  import.meta.url,
);

const SEED_NAME = 'geonames-cities-canada-usa';
const SEED_LOCK_ID = 727_002;
const BATCH_SIZE = 1_000;

/**
 * Loads the starting data set once per database. Returns the number of cities
 * loaded, or null when it was loaded earlier: running it again would bring back
 * permanently deleted cities.
 */
export async function seedCities(
  database: DatabaseService,
): Promise<number | null> {
  return database.transaction(async (client) => {
    // Instances starting together wait here, then see the marker row.
    await client.query('SELECT pg_advisory_xact_lock($1)', [SEED_LOCK_ID]);
    const marker = await client.query(
      'SELECT 1 FROM data_seeds WHERE name = $1',
      [SEED_NAME],
    );
    if (marker.rows.length > 0) return null;

    const cities = parseGeonames(await readFile(DATA_FILE, 'utf8'));
    for (let start = 0; start < cities.length; start += BATCH_SIZE) {
      await insertBatch(client, cities.slice(start, start + BATCH_SIZE));
    }
    await client.query('INSERT INTO data_seeds (name) VALUES ($1)', [
      SEED_NAME,
    ]);
    // Give the query planner statistics straight away.
    await client.query('ANALYZE cities');
    return cities.length;
  });
}

/** Inserts many rows in one statement, passing one array per column. */
async function insertBatch(
  client: PoolClient,
  cities: SeedCity[],
): Promise<void> {
  await client.query(
    `INSERT INTO cities
       (id, name, search_name, country, region, latitude, longitude, population)
     SELECT * FROM unnest(
       $1::bigint[], $2::text[], $3::text[], $4::text[], $5::text[],
       $6::double precision[], $7::double precision[], $8::bigint[]
     )`,
    [
      cities.map((city) => city.id),
      cities.map((city) => city.name),
      cities.map((city) => normalizeSearchText(city.name)),
      cities.map((city) => city.country),
      cities.map((city) => city.region),
      cities.map((city) => city.latitude),
      cities.map((city) => city.longitude),
      cities.map((city) => city.population),
    ],
  );
}
