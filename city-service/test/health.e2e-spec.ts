import request from 'supertest';
import { createTestApp, type TestApp } from './support/test-app.js';

describe('GET /health', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(async () => {
    await testApp?.close();
  });

  it('reports that the service is up', async () => {
    await request(testApp.app.getHttpServer())
      .get('/health')
      .expect(200, { status: 'ok' });
  });

  it('responds 503 when the database cannot be queried', async () => {
    const query = vi
      .spyOn(testApp.database, 'query')
      .mockRejectedValueOnce(new Error('connection refused'));

    const response = await request(testApp.app.getHttpServer())
      .get('/health')
      .expect(503);

    expect(response.body).toMatchObject({
      message: 'Database is not reachable',
    });
    query.mockRestore();
  });
});
