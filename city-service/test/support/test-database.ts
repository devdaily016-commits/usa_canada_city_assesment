import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { Client } from 'pg';

// Tests use the same database server as the app, including one set in .env.
if (existsSync('.env')) process.loadEnvFile('.env');

const SERVER_URL =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgres://city:city@127.0.0.1:5432/city_service';

export interface TestDatabase {
  url: string;
  drop(): Promise<void>;
}

/**
 * Creates an empty database for one test file, so tests never touch development
 * data or each other.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const name = `city_test_${randomUUID().replaceAll('-', '')}`;
  await runOnServer(`CREATE DATABASE ${name}`);

  const url = new URL(SERVER_URL);
  url.pathname = `/${name}`;

  return {
    url: url.toString(),
    drop: () => runOnServer(`DROP DATABASE ${name} WITH (FORCE)`),
  };
}

async function runOnServer(sql: string): Promise<void> {
  const client = new Client({ connectionString: SERVER_URL });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}
