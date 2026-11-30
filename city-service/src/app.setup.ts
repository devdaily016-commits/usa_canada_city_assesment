import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { Environment } from './config/environment.js';

// Resolves to <project>/public from both src and dist.
const UI_DIRECTORY = fileURLToPath(new URL('../public/', import.meta.url));

/** Global HTTP behaviour, shared by the server and the end-to-end tests. */
export function configureApp(app: INestApplication): void {
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  // Behind a proxy, the client address comes from X-Forwarded-For. Without this
  // every client would share one rate limit.
  const config = app.get<ConfigService<Environment, true>>(ConfigService);
  (app as NestExpressApplication).set(
    'trust proxy',
    config.get('TRUST_PROXY_HOPS', { infer: true }),
  );
  // A small console for trying the API in a browser, at /ui/.
  (app as NestExpressApplication).useStaticAssets(UI_DIRECTORY, {
    prefix: '/ui/',
    setHeaders: (response: ServerResponse) => {
      response.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; img-src data:; frame-ancestors 'none'",
      );
    },
  });
  app.enableShutdownHooks();
}
