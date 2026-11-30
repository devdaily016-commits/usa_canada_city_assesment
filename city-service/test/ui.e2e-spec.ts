import request from 'supertest';
import { createTestApp, type TestApp } from './support/test-app.js';

describe('Web console', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(async () => {
    await testApp?.close();
  });

  it.each([
    ['/ui/', 'text/html'],
    ['/ui/app.js', 'javascript'],
    ['/ui/styles.css', 'text/css'],
  ])('serves %s with a content security policy', async (path, type) => {
    const response = await request(testApp.app.getHttpServer())
      .get(path)
      .expect(200);

    expect(response.headers['content-type']).toContain(type);
    expect(response.headers['content-security-policy']).toContain(
      "default-src 'self'",
    );
  });
});
