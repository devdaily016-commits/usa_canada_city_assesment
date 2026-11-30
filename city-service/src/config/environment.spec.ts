import { validateEnvironment } from './environment.js';

const ADMIN_API_KEY = 'a-test-admin-key-123';

const validate = (variables: Record<string, string>) =>
  validateEnvironment({ ADMIN_API_KEY, ...variables });

describe('validateEnvironment', () => {
  it('applies defaults to the optional variables', () => {
    expect(validate({})).toMatchObject({ HOST: '127.0.0.1', PORT: 3000 });
  });

  it('requires ADMIN_API_KEY', () => {
    expect(() => validateEnvironment({})).toThrow(/ADMIN_API_KEY/);
  });

  it('rejects a short ADMIN_API_KEY without repeating it', () => {
    expect(() => validate({ ADMIN_API_KEY: 'secret' })).toThrow(
      /^(?!.*\bsecret\b).*ADMIN_API_KEY/,
    );
  });

  it('converts PORT from a string to a number', () => {
    expect(validate({ PORT: '8080' }).PORT).toBe(8080);
  });

  it.each(['abc', '0', '70000', '80.5', ''])('rejects PORT=%j', (port) => {
    expect(() => validate({ PORT: port })).toThrow(/PORT/);
  });

  it('rejects a DATABASE_URL that is not a PostgreSQL URL', () => {
    expect(() => validate({ DATABASE_URL: 'mysql://localhost/db' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it.each(['0', '101', 'many'])('rejects DB_POOL_MAX=%j', (size) => {
    expect(() => validate({ DB_POOL_MAX: size })).toThrow(/DB_POOL_MAX/);
  });

  it('rejects an empty HOST', () => {
    expect(() => validate({ HOST: '' })).toThrow(/HOST/);
  });
});
