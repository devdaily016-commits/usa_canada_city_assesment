import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { SuggestionCounter } from '../src/popularity/suggestion-counter.js';
import {
  createTestApp,
  TEST_ADMIN_API_KEY,
  type TestApp,
} from './support/test-app.js';

const VICTORIA_BC = 6174041;

interface PopularCity {
  id: number;
  name: string;
  count: number;
}

describe('Suggestion popularity', () => {
  let testApp: TestApp;
  let counter: SuggestionCounter;

  beforeAll(async () => {
    testApp = await createTestApp();
    counter = testApp.app.get(SuggestionCounter);
  });

  afterAll(async () => {
    await testApp?.close();
  });

  beforeEach(async () => {
    await counter.flush();
    await testApp.database.query('TRUNCATE city_suggestion_counts');
  });

  const http = () => request(testApp.app.getHttpServer());
  const admin = { 'X-API-Key': TEST_ADMIN_API_KEY };
  const suggest = (q: string) => http().get(`/suggestions?q=${q}`).expect(200);

  const popular = async (query = ''): Promise<PopularCity[]> => {
    await counter.flush();
    const response = await http()
      .get(`/suggestions/popular${query}`)
      .expect(200);
    return (response.body as { cities: PopularCity[] }).cities;
  };

  it('is empty before anything is suggested', async () => {
    expect(await popular()).toEqual([]);
  });

  it('counts every city in each response, most suggested first', async () => {
    await suggest('victor'); // five cities
    await suggest('victoria%20'); // trailing space is ignored: four cities
    await suggest('victorville'); // one city
    await suggest('victorv'); // the same city again

    const cities = await popular();
    expect(cities.map((city) => city.count)).toEqual([3, 2, 2, 2, 2]);
    expect(cities[0]).toEqual({
      id: expect.any(Number),
      name: 'Victorville, CA, USA',
      latitude: 34.53611,
      longitude: -117.29116,
      count: 3,
    });
  });

  it('counts exactly when many requests arrive at the same time', async () => {
    // Rounds of 50 stay within the operating system's connection backlog.
    const rounds = 6;
    const perRound = 50;

    for (let round = 0; round < rounds; round++) {
      await Promise.all([
        ...Array.from({ length: perRound }, () => suggest('victor')),
        // Write while requests are still arriving.
        counter.flush(),
        counter.flush(),
      ]);
    }

    expect((await popular()).map((city) => city.count)).toEqual(
      Array(5).fill(rounds * perRound),
    );
  });

  it('adds up counts from several instances writing together', async () => {
    const instances = Array.from(
      { length: 5 },
      () =>
        new SuggestionCounter(testApp.database, testApp.app.get(ConfigService)),
    );
    const ids = (await popularIds()).slice();

    for (let round = 0; round < 10; round++) {
      await Promise.all(
        instances.map((instance, index) => {
          // Different order per instance, which would deadlock without sorting.
          instance.record(index % 2 ? [...ids].reverse() : ids);
          return instance.flush();
        }),
      );
    }

    expect((await popular()).map((city) => city.count)).toEqual(
      Array(ids.length).fill(50),
    );
  });

  async function popularIds(): Promise<number[]> {
    const { rows } = await testApp.database.query<{ id: string }>(
      'SELECT id FROM cities ORDER BY id LIMIT 8',
    );
    return rows.map((row) => Number(row.id));
  }

  it('hides a soft-deleted city and keeps its count for a restore', async () => {
    await suggest('victorville');
    const [{ id }] = await popular();

    await http().delete(`/cities/${id}`).set(admin).expect(204);
    expect(await popular()).toEqual([]);
    await suggest('victorville');

    await http().post(`/cities/${id}/restore`).set(admin).expect(200);
    expect(await popular()).toMatchObject([{ id, count: 1 }]);
  });

  it('saves other counts when a city was permanently deleted meanwhile', async () => {
    const created = await http()
      .post('/cities')
      .set(admin)
      .send({
        name: 'Shortlived',
        country: 'US',
        latitude: 1,
        longitude: 1,
        population: 6000,
      })
      .expect(201);
    const { id } = created.body as { id: number };
    counter.record([id, VICTORIA_BC]);
    await http().delete(`/cities/${id}?soft=false`).set(admin).expect(204);

    expect(await popular()).toMatchObject([{ id: VICTORIA_BC, count: 1 }]);
  });

  it('limits the number of results', async () => {
    await suggest('victor');
    expect(await popular('?limit=2')).toHaveLength(2);
  });

  it.each(['limit=0', 'limit=101', 'limit=x', 'limit=1.5', 'top=3'])(
    'rejects %s',
    async (query) => {
      await http().get(`/suggestions/popular?${query}`).expect(400);
    },
  );
});
