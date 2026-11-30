// Measures /suggestions against a running server:
//   RATE_LIMIT_PER_MINUTE=100000000 npm run start:prod
//   npm run load-test
import autocannon from 'autocannon';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:3000';
const location = 'latitude=49.24966&longitude=-123.11934';
const paths = [
  // Short terms match the most cities and are the most expensive.
  `/suggestions?q=s&${location}`,
  `/suggestions?q=sa&${location}`,
  `/suggestions?q=victor&${location}`,
  '/suggestions?q=mont',
  '/suggestions?q=qwertyville',
];

const result = await autocannon({
  url: base,
  connections: Number(process.env.CONNECTIONS ?? 50),
  duration: Number(process.env.DURATION ?? 15),
  requests: paths.map((path) => ({ method: 'GET', path })),
});

console.log(autocannon.printResult(result));
if (result.non2xx > 0 || result.errors > 0) {
  console.error(
    `Failed requests: ${result.non2xx} non-2xx, ${result.errors} errors. ` +
      'For 429 responses, raise RATE_LIMIT_PER_MINUTE on the server.',
  );
  process.exitCode = 1;
}
