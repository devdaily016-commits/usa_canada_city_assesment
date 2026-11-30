import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types.js';
import { DatabaseService } from '../../src/database/database.service.js';
import { createTestDatabase } from './test-database.js';

export const TEST_ADMIN_API_KEY = 'integration-test-admin-key';

export interface TestApp {
  app: INestApplication<App>;
  database: DatabaseService;
  close(): Promise<void>;
  /** For tests that close the application themselves. */
  dropDatabase(): Promise<void>;
}

/** Starts the whole application against a new, freshly seeded database. */
export async function createTestApp(
  environment: Record<string, string> = {},
): Promise<TestApp> {
  const testDatabase = await createTestDatabase();
  process.env.DATABASE_URL = testDatabase.url;
  Object.assign(process.env, {
    ADMIN_API_KEY: TEST_ADMIN_API_KEY,
    // High enough that only the rate limit tests ever reach it.
    RATE_LIMIT_PER_MINUTE: '100000',
    // Long enough that tests decide when counts are written.
    COUNT_FLUSH_INTERVAL_MS: '60000',
    ...environment,
  });

  // Configuration is read when AppModule is imported, so import it only now.
  const { AppModule } = await import('../../src/app.module.js');
  const { configureApp } = await import('../../src/app.setup.js');

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  // Listen once: concurrent requests must not each open and close the server.
  await app.listen(0, '127.0.0.1');

  return {
    app,
    database: app.get(DatabaseService),
    dropDatabase: () => testDatabase.drop(),
    close: async () => {
      await app.close();
      await testDatabase.drop();
    },
  };
}
