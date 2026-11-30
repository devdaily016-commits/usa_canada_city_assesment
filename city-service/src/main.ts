import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { Environment } from './config/environment.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);

  const config = app.get<ConfigService<Environment, true>>(ConfigService);
  const host = config.get('HOST', { infer: true });
  const port = config.get('PORT', { infer: true });
  await app.listen(port, host);

  // A wildcard bind address is not something a client can open.
  const displayHost = host === '0.0.0.0' ? '127.0.0.1' : host;
  console.log(`Server running at http://${displayHost}:${port}/suggestions`);
}

await bootstrap();
