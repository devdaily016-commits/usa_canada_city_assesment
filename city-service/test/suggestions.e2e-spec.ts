import request from 'supertest';
import {
  createTestApp,
  TEST_ADMIN_API_KEY,
  type TestApp,
} from './support/test-app.js';

interface Suggestion {
  name: string;
  latitude: number;
  longitude: number;
  score: number;
}

const VANCOUVER = 'latitude=49.24966&longitude=-123.11934';

describe('GET /suggestions', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(async () => {
    await testApp?.close();
  });

  const http = () => request(testApp.app.getHttpServer());
  const admin = { 'X-API-Key': TEST_ADMIN_API_KEY };

  const suggest = async (query: string): Promise<Suggestion[]> => {
    const response = await http().get(`/suggestions?${query}`).expect(200);
    return (response.body as { suggestions: Suggestion[] }).suggestions;
  };
  const names = async (query: string) =>
    (await suggest(query)).map((suggestion) => suggestion.name);

  const createCity = async (name: string, population = 20_000) => {
    const response = await http()
      .post('/cities')
      .set(admin)
      .send({
        name,
        country: 'CA',
        region: 'BC',
        latitude: 50,
        longitude: -120,
        population,
      })
      .expect(201);
    return (response.body as { id: number }).id;
  };

  it('ranks the cities of the sample request by relevance', async () => {
    expect(await names(`q=Victor&${VANCOUVER}`)).toEqual([
      'Victoria, BC, Canada',
      'Victorville, CA, USA',
      'Victoria, TX, USA',
      'Victoria, MN, USA',
      'Victoriaville, QC, Canada',
    ]);
  });

  it('returns exactly the documented fields', async () => {
    const [first] = await suggest('q=Victoria');
    expect(Object.keys(first).sort()).toEqual([
      'latitude',
      'longitude',
      'name',
      'score',
    ]);
    expect(first).toMatchObject({ latitude: 48.43294, longitude: -123.3693 });
  });

  it('returns an empty list when nothing matches', async () => {
    await http()
      .get('/suggestions?q=Qwertyville')
      .expect(200, { suggestions: [] });
  });

  it.each([
    'q=s',
    `q=s&${VANCOUVER}`,
    'q=san&latitude=-90&longitude=180',
    'q=new%20york%20city&latitude=40.71427&longitude=-74.00597',
  ])('returns at most 10 sorted scores from 0 to 1 for %s', async (query) => {
    const scores = (await suggest(query)).map((item) => item.score);

    expect(scores.length).toBeGreaterThan(0);
    expect(scores.length).toBeLessThanOrEqual(10);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(Math.min(...scores)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...scores)).toBeLessThanOrEqual(1);
  });

  it('scores a nearby city higher than the same city seen from far away', async () => {
    const score = async (location: string) =>
      (await suggest(`q=victoria&${location}`)).find((item) =>
        item.name.startsWith('Victoria, TX'),
      )!.score;

    const near = await score('latitude=28.8&longitude=-97');
    const far = await score(VANCOUVER);
    expect(near).toBeGreaterThan(far);
  });

  it('lets the location change the order', async () => {
    expect((await names('q=london'))[0]).toBe('London, ON, Canada');
    expect((await names('q=london&latitude=37.129&longitude=-84.083'))[0]).toBe(
      'London, KY, USA',
    );
  });

  it('scores an exact name higher than a partial one', async () => {
    const [partial] = await suggest('q=vict');
    const [exact] = await suggest('q=victoria');
    expect(exact.score).toBeGreaterThan(partial.score);
  });

  it.each(['montreal', 'MONTR%C3%89AL', 'Montr%C3%A9al'])(
    'ignores case and accents for q=%s',
    async (q) => {
      expect((await names(`q=${q}`))[0]).toBe('Montréal, QC, Canada');
    },
  );

  it.each(['', '%20', '%25', '_', '---'])(
    'matches nothing for q=%j, which has no letters or digits',
    async (q) => {
      expect(await suggest(`q=${q}`)).toEqual([]);
    },
  );

  it('suggests only cities with more than 5,000 residents', async () => {
    await createCity('Thresholdton Equal', 5000);
    await createCity('Thresholdton Above', 5001);
    await createCity('Thresholdton Below', 4999);

    expect(await names('q=thresholdton')).toEqual([
      'Thresholdton Above, BC, Canada',
    ]);
  });

  it('reflects every admin change immediately', async () => {
    const id = await createCity('Lifecycle');
    const change = (body: object) =>
      http().patch(`/cities/${id}`).set(admin).send(body).expect(200);
    const found = () => names('q=lifecycle');

    expect(await found()).toEqual(['Lifecycle, BC, Canada']);

    await change({ population: 100 });
    expect(await found()).toEqual([]);
    await change({ population: 9000, region: 'ON' });
    expect(await found()).toEqual(['Lifecycle, ON, Canada']);

    await change({ name: 'Afterlife' });
    expect(await found()).toEqual([]);
    expect(await names('q=afterlife')).toEqual(['Afterlife, ON, Canada']);

    await http().delete(`/cities/${id}?soft=true`).set(admin).expect(204);
    expect(await names('q=afterlife')).toEqual([]);
    await http().post(`/cities/${id}/restore`).set(admin).expect(200);
    expect(await names('q=afterlife')).toHaveLength(1);

    await http().delete(`/cities/${id}?soft=false`).set(admin).expect(204);
    expect(await names('q=afterlife')).toEqual([]);
  });

  it('tells apart cities that share name, region and country', async () => {
    const results = await names('q=langley');
    expect(new Set(results).size).toBe(results.length);
    expect(results.filter((name) => name.includes('BC'))).toHaveLength(2);
  });

  it('forbids caching', async () => {
    const response = await http().get('/suggestions?q=victor').expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it.each([
    ['', 'q'],
    ['q=a&q=b', 'q'],
    [`q=${'a'.repeat(201)}`, 'q'],
    ['q=a&latitude=49', 'longitude'],
    ['q=a&longitude=-123', 'latitude'],
    ['q=a&latitude=&longitude=', 'latitude'],
    ['q=a&latitude=abc&longitude=1', 'latitude'],
    ['q=a&latitude=0x10&longitude=1', 'latitude'],
    ['q=a&latitude=91&longitude=1', 'latitude'],
    ['q=a&latitude=1&longitude=-181', 'longitude'],
    ['q=a&latitude=1&latitude=2&longitude=1', 'latitude'],
    ['q=a&lat=1', 'lat'],
  ])('rejects "%s" and names %s', async (query, field) => {
    const response = await http().get(`/suggestions?${query}`).expect(400);
    expect(JSON.stringify(response.body.message)).toContain(field);
  });
});
