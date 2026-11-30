import request from 'supertest';
import { createTestApp, type TestApp } from './support/test-app.js';

describe('Rate limit', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp({ RATE_LIMIT_PER_MINUTE: '3' });
  });

  afterAll(async () => {
    await testApp?.close();
  });

  const get = (path: string) => request(testApp.app.getHttpServer()).get(path);

  it('responds 429 once a client exceeds the limit', async () => {
    for (let i = 0; i < 3; i++) await get('/suggestions?q=a').expect(200);

    const response = await get('/suggestions?q=a').expect(429);
    expect(response.headers['retry-after']).toBeDefined();
  });

  it('never limits the health check', async () => {
    for (let i = 0; i < 10; i++) await get('/health').expect(200);
  });
});
