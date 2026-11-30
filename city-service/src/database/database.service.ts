import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Pool,
  type PoolClient,
  type QueryResult,
  type QueryResultRow,
} from 'pg';
import type { Environment } from '../config/environment.js';

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: Pool;
  private readonly beforeClose: (() => Promise<void>)[] = [];

  constructor(config: ConfigService<Environment, true>) {
    this.pool = new Pool({
      connectionString: config.get('DATABASE_URL', { infer: true }),
      max: config.get('DB_POOL_MAX', { infer: true }),
      // Fail a request instead of letting it wait forever for a connection.
      connectionTimeoutMillis: 5_000,
      // Stop a stuck query from holding a connection under load.
      statement_timeout: 10_000,
    });
    // Without a listener, a dropped idle connection would crash the process.
    this.pool.on('error', (error) => {
      this.logger.error(`Idle database connection failed: ${error.message}`);
    });
  }

  query<Row extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<Row>> {
    return this.pool.query<Row>(text, values);
  }

  /** Runs `work` in one transaction: commits on success, rolls back on error. */
  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    let broken = false;
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {
        broken = true;
      });
      throw error;
    } finally {
      // A connection that could not roll back must not return to the pool.
      client.release(broken);
    }
  }

  /** Registers work that needs the database one last time during shutdown. */
  onBeforeClose(task: () => Promise<void>): void {
    this.beforeClose.push(task);
  }

  async onApplicationShutdown(): Promise<void> {
    for (const task of this.beforeClose) await task();
    await this.pool.end();
  }
}
