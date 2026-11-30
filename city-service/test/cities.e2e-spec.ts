import request from 'supertest';
import {
  createTestApp,
  TEST_ADMIN_API_KEY,
  type TestApp,
} from './support/test-app.js';

const NEW_CITY = {
  name: 'Testville',
  country: 'CA',
  region: 'BC',
  latitude: 49.5,
  longitude: -123.5,
  population: 12000,
};

describe('City management API', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(async () => {
    await testApp?.close();
  });

  const http = () => request(testApp.app.getHttpServer());
  const admin = { 'X-API-Key': TEST_ADMIN_API_KEY };

  const create = async (overrides: object = {}) => {
    const response = await http()
      .post('/cities')
      .set(admin)
      .send({ ...NEW_CITY, ...overrides })
      .expect(201);
    return response.body as { id: number; [field: string]: unknown };
  };

  describe('admin access', () => {
    it.each([
      ['post', '/cities'],
      ['patch', '/cities/6174041'],
      ['delete', '/cities/6174041?soft=false'],
      ['post', '/cities/6174041/restore'],
      ['get', '/cities/deleted'],
    ] as const)('requires the key for %s %s', async (method, path) => {
      const call = () => http()[method](path);
      await call().send(NEW_CITY).expect(401);
      await call()
        .set('X-API-Key', 'wrong-key-wrong-key')
        .send(NEW_CITY)
        .expect(401);
    });

    it('changes nothing when the key is missing', async () => {
      await http().delete('/cities/6174041?soft=false').expect(401);
      await http().get('/cities/6174041').expect(200);
    });

    it('does not require the key to read', async () => {
      await http().get('/cities/6174041').expect(200);
      await http().get('/cities').expect(200);
    });
  });

  describe('POST /cities', () => {
    it('creates a city that can then be read', async () => {
      const response = await http()
        .post('/cities')
        .set(admin)
        .send({ ...NEW_CITY, name: '  Testville  ' })
        .expect(201);

      expect(response.body).toMatchObject(NEW_CITY);
      expect(response.headers.location).toBe(`/cities/${response.body.id}`);

      const read = await http().get(response.headers.location).expect(200);
      expect(read.body).toEqual(response.body);
    });

    it('accepts a city without a region', async () => {
      const city = await create({ region: undefined });
      expect(city.region).toBeNull();
    });

    it.each([0, 90, -90])('accepts latitude %s', async (latitude) => {
      await create({ latitude });
    });

    it.each(['name', 'country', 'latitude', 'longitude', 'population'])(
      'requires %s',
      async (field) => {
        for (const value of [undefined, null]) {
          const response = await http()
            .post('/cities')
            .set(admin)
            .send({ ...NEW_CITY, [field]: value })
            .expect(400);
          expect(JSON.stringify(response.body.message)).toContain(field);
        }
      },
    );

    it.each([
      ['name', ''],
      ['name', '   '],
      ['name', '---'],
      ['name', 'a'.repeat(201)],
      ['name', 'Null\u0000byte'],
      ['name', 42],
      ['country', 'MX'],
      ['country', 'ca'],
      ['region', 'bc'],
      ['region', 'TX'],
      ['latitude', 90.1],
      ['latitude', '49.5'],
      ['longitude', -180.1],
      ['population', -1],
      ['population', 1.5],
      ['population', '12000'],
      ['population', 1e12],
    ])('rejects %s = %j', async (field, value) => {
      const response = await http()
        .post('/cities')
        .set(admin)
        .send({ ...NEW_CITY, [field]: value })
        .expect(400);
      expect(JSON.stringify(response.body.message)).toContain(field);
    });

    it('rejects fields that cannot be set', async () => {
      await http()
        .post('/cities')
        .set(admin)
        .send({ ...NEW_CITY, id: 1 })
        .expect(400);
    });

    it.each([
      ['malformed JSON', '{"name":'],
      ['an array', JSON.stringify([NEW_CITY])],
      ['an empty body', ''],
    ])('rejects %s', async (_, body) => {
      await http()
        .post('/cities')
        .set(admin)
        .set('Content-Type', 'application/json')
        .send(body)
        .expect(400);
    });
  });

  describe('GET /cities/:id', () => {
    it('returns exactly the requested city', async () => {
      const response = await http().get('/cities/6174041').expect(200);
      expect(response.body).toMatchObject({
        id: 6174041,
        name: 'Victoria',
        country: 'CA',
        region: 'BC',
        population: 289625,
      });
    });

    it('responds 404 for an unknown id', async () => {
      await http().get('/cities/999999999').expect(404);
    });

    it.each(['abc', '0', '-1', '1.5', '1e3', '99999999999999999999'])(
      'responds 400 for the id %s',
      async (id) => {
        await http().get(`/cities/${id}`).expect(400);
      },
    );
  });

  describe('PATCH /cities/:id', () => {
    it('changes only the fields that are sent', async () => {
      const city = await create();
      const response = await http()
        .patch(`/cities/${city.id}`)
        .set(admin)
        .send({ name: 'Renamed', population: 0 })
        .expect(200);

      expect(response.body).toMatchObject({
        ...NEW_CITY,
        name: 'Renamed',
        population: 0,
      });
    });

    it('updates the name used for searching', async () => {
      const city = await create({ name: 'Oldname' });
      await http()
        .patch(`/cities/${city.id}`)
        .set(admin)
        .send({ name: 'Néwname' })
        .expect(200);

      const found = await http().get('/cities?q=newname').expect(200);
      expect(found.body.items).toMatchObject([{ id: city.id }]);
      const old = await http().get('/cities?q=oldname').expect(200);
      expect(old.body.total).toBe(0);
    });

    it('clears the region with null', async () => {
      const city = await create();
      const response = await http()
        .patch(`/cities/${city.id}`)
        .set(admin)
        .send({ region: null })
        .expect(200);
      expect(response.body.region).toBeNull();
    });

    it('rejects a country that does not match the stored region', async () => {
      const city = await create();
      await http()
        .patch(`/cities/${city.id}`)
        .set(admin)
        .send({ country: 'US' })
        .expect(400);

      const unchanged = await http().get(`/cities/${city.id}`).expect(200);
      expect(unchanged.body.country).toBe('CA');

      await http()
        .patch(`/cities/${city.id}`)
        .set(admin)
        .send({ country: 'US', region: 'WA' })
        .expect(200);
    });

    it.each([
      ['nothing', {}],
      ['a null name', { name: null }],
      ['a null population', { population: null }],
      ['an invalid latitude', { latitude: 100 }],
      ['an unknown field', { deletedAt: null }],
    ])('rejects %s', async (_, body) => {
      await http().patch('/cities/6174041').set(admin).send(body).expect(400);
    });

    it('responds 404 for an unknown id', async () => {
      await http()
        .patch('/cities/999999999')
        .set(admin)
        .send({ population: 1 })
        .expect(404);
    });

    it('keeps both changes when two updates arrive together', async () => {
      const city = await create();
      for (let round = 1; round <= 10; round++) {
        await Promise.all(
          [{ population: round }, { latitude: round }].map((change) =>
            http()
              .patch(`/cities/${city.id}`)
              .set(admin)
              .send(change)
              .expect(200),
          ),
        );
        const { body } = await http().get(`/cities/${city.id}`).expect(200);
        expect(body).toMatchObject({ population: round, latitude: round });
      }
    });
  });

  describe('DELETE /cities/:id', () => {
    const remove = (id: number, query = '') =>
      http().delete(`/cities/${id}${query}`).set(admin);
    const restore = (id: number) =>
      http().post(`/cities/${id}/restore`).set(admin);
    const deletedIds = async () => {
      const response = await http()
        .get('/cities/deleted?limit=100')
        .set(admin)
        .expect(200);
      return (response.body.items as { id: number }[]).map((city) => city.id);
    };

    it.each(['', '?soft=true'])(
      'hides the city and allows a restore with "%s"',
      async (query) => {
        const city = await create({ name: 'Hideaway' });
        await remove(city.id, query).expect(204);

        await http().get(`/cities/${city.id}`).expect(404);
        const list = await http().get('/cities?q=hideaway').expect(200);
        expect(list.body.total).toBe(0);
        expect(await deletedIds()).toContain(city.id);

        const restored = await restore(city.id).expect(200);
        expect(restored.body).toMatchObject({ id: city.id, name: 'Hideaway' });
        await http().get(`/cities/${city.id}`).expect(200);
        expect(await deletedIds()).not.toContain(city.id);

        await remove(city.id, '?soft=false').expect(204);
      },
    );

    it('removes the city permanently with soft=false', async () => {
      const city = await create();
      await remove(city.id, '?soft=false').expect(204);

      await http().get(`/cities/${city.id}`).expect(404);
      expect(await deletedIds()).not.toContain(city.id);
      await restore(city.id).expect(404);
    });

    it('can permanently remove a soft-deleted city', async () => {
      const city = await create();
      await remove(city.id).expect(204);
      await remove(city.id, '?soft=false').expect(204);
      await restore(city.id).expect(404);
    });

    it('treats a soft-deleted city as absent', async () => {
      const city = await create();
      await remove(city.id).expect(204);

      await remove(city.id).expect(404);
      await http()
        .patch(`/cities/${city.id}`)
        .set(admin)
        .send({ population: 1 })
        .expect(404);
    });

    it.each([
      '?soft=yes',
      '?soft=',
      '?soft=TRUE',
      '?soft=true&soft=false',
      '?sfot=false',
    ])('rejects "%s" and deletes nothing', async (query) => {
      const city = await create();
      await remove(city.id, query).expect(400);
      await http().get(`/cities/${city.id}`).expect(200);
    });

    it('responds 404 for an unknown id', async () => {
      await remove(999999999).expect(404);
      await remove(999999999, '?soft=false').expect(404);
      await restore(999999999).expect(404);
    });

    it('responds 409 when restoring a city that is not deleted', async () => {
      await restore(6174041).expect(409);
    });
  });

  describe('GET /cities', () => {
    it('finds cities by the start of the name, largest first', async () => {
      const response = await http().get('/cities?q=VICTOR').expect(200);

      expect(response.body.total).toBe(5);
      expect(
        (response.body.items as { name: string }[]).map((city) => city.name),
      ).toEqual([
        'Victoria',
        'Victorville',
        'Victoria',
        'Victoriaville',
        'Victoria',
      ]);
    });

    it('pages through results', async () => {
      const response = await http()
        .get('/cities?q=victor&limit=2&offset=4')
        .expect(200);
      expect(response.body).toMatchObject({ total: 5, limit: 2, offset: 4 });
      expect(response.body.items).toHaveLength(1);
    });

    it.each(['%25', '_', '---'])('matches nothing for q=%s', async (q) => {
      const response = await http().get(`/cities?q=${q}`).expect(200);
      expect(response.body.total).toBe(0);
    });

    it.each(['limit=0', 'limit=101', 'limit=x', 'offset=-1', 'q=a&q=b'])(
      'rejects %s',
      async (query) => {
        await http().get(`/cities?${query}`).expect(400);
      },
    );
  });
});
