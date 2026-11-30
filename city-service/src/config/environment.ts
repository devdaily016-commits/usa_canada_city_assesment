import { plainToInstance } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';
import 'reflect-metadata';

export class Environment {
  @IsString()
  @IsNotEmpty()
  HOST: string = '127.0.0.1';

  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  /** The default matches the local database in docker-compose.yml. */
  @Matches(/^postgres(ql)?:\/\/.+/, {
    message: 'DATABASE_URL must be a postgres:// connection string',
  })
  DATABASE_URL: string = 'postgres://city:city@127.0.0.1:5432/city_service';

  /** Maximum open database connections per instance. */
  @IsInt()
  @Min(1)
  @Max(100)
  DB_POOL_MAX: number = 10;

  /** How often suggestion counts are written to the database. */
  @IsInt()
  @Min(50)
  @Max(60_000)
  COUNT_FLUSH_INTERVAL_MS: number = 1_000;

  /** Requests one client IP may send per minute to each endpoint. */
  @IsInt()
  @Min(1)
  RATE_LIMIT_PER_MINUTE: number = 600;

  /** Number of reverse proxies in front of the service (0 when there is none). */
  @IsInt()
  @Min(0)
  @Max(10)
  TRUST_PROXY_HOPS: number = 0;

  /** Required, with no default: a built-in key would be a public password. */
  @MinLength(16, {
    message:
      'ADMIN_API_KEY must be set to at least 16 characters (see .env.example)',
  })
  ADMIN_API_KEY: string;
}

/** Fails startup with a readable message when a variable is invalid. */
export function validateEnvironment(raw: Record<string, unknown>): Environment {
  const environment = plainToInstance(Environment, raw, {
    enableImplicitConversion: true,
    exposeDefaultValues: true,
  });

  const errors = validateSync(environment);
  if (errors.length > 0) {
    const details = errors
      .flatMap((error) => Object.values(error.constraints ?? {}))
      .join('; ');
    throw new Error(`Invalid environment: ${details}`);
  }

  return environment;
}
