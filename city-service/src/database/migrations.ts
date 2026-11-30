import { readdir, readFile } from 'node:fs/promises';
import type { DatabaseService } from './database.service.js';

// Resolves to <project>/migrations from both src/database and dist/database.
const MIGRATIONS_DIRECTORY = new URL('../../migrations/', import.meta.url);

// Any constant works, as long as every instance of this service uses the same one.
const MIGRATION_LOCK_ID = 727_001;

/**
 * Applies pending SQL files in name order and returns their names.
 * Instances starting together take turns, and a failure leaves nothing applied.
 */
export async function runMigrations(
  database: DatabaseService,
): Promise<string[]> {
  const files = (await readdir(MIGRATIONS_DIRECTORY))
    .filter((file) => file.endsWith('.sql'))
    .sort();

  return database.transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_ID]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name       text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const { rows } = await client.query<{ name: string }>(
      'SELECT name FROM schema_migrations',
    );
    const applied = new Set(rows.map((row) => row.name));
    const pending = files.filter((file) => !applied.has(file));

    for (const file of pending) {
      const sql = await readFile(new URL(file, MIGRATIONS_DIRECTORY), 'utf8');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [
        file,
      ]);
    }
    return pending;
  });
}
