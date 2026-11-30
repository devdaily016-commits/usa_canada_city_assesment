import { Client } from 'pg';
import request from 'supertest';
import { createTestApp } from './support/test-app.js';

describe('Suggestion counts at shutdown', () => {
  it('are saved before the service stops', async () => {
    const testApp = await createTestApp();
    const url = process.env.DATABASE_URL;
    await request(testApp.app.getHttpServer())
      .get('/suggestions?q=victorville')
      .expect(200);

    await testApp.app.close();

    const client = new Client({ connectionString: url });
    await client.connect();
    const { rows } = await client.query(
      'SELECT suggestion_count::int AS count FROM city_suggestion_counts',
    );
    await client.end();
    await testApp.dropDatabase();
    expect(rows).toEqual([{ count: 1 }]);
  });
});
