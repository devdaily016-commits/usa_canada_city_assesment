import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../config/environment.js';
import { DatabaseService } from '../database/database.service.js';

/**
 * Counts suggestions without slowing requests down. record() only adds to a map
 * in memory. A timer writes the totals to the database in one statement.
 */
@Injectable()
export class SuggestionCounter implements OnModuleInit {
  private readonly logger = new Logger(SuggestionCounter.name);
  private pending = new Map<number, number>();
  private flushing: Promise<void> = Promise.resolve();
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  onModuleInit(): void {
    const interval = this.config.get('COUNT_FLUSH_INTERVAL_MS', {
      infer: true,
    });
    this.timer = setInterval(() => void this.flush(), interval);
    this.timer.unref();
    // Write what is left before the database connections close.
    this.database.onBeforeClose(async () => {
      clearInterval(this.timer);
      await this.flush();
    });
  }

  record(cityIds: number[]): void {
    for (const id of cityIds) this.add(id, 1);
  }

  /**
   * Writes the pending counts. Calls run one after another, and each resolves
   * once everything recorded before it has been written or put back to retry.
   */
  flush(): Promise<void> {
    this.flushing = this.flushing.then(() => this.writePending());
    return this.flushing;
  }

  private async writePending(): Promise<void> {
    if (this.pending.size === 0) return;
    // Swapping the map is atomic here: new requests count into the new one.
    const batch = this.pending;
    this.pending = new Map();

    try {
      await this.save(batch);
    } catch (error) {
      for (const [id, count] of batch) this.add(id, count);
      this.logger.error(
        `Could not save suggestion counts, will retry: ${String(error)}`,
      );
    }
  }

  /**
   * Adds to the stored counts in the database itself, so instances writing at
   * the same time never overwrite each other.
   *
   * - Cities permanently deleted since they were suggested are skipped.
   * - FOR KEY SHARE stops a city from disappearing during the statement.
   * - Rows are written in id order, so two instances cannot deadlock.
   */
  private async save(batch: Map<number, number>): Promise<void> {
    await this.database.query(
      `INSERT INTO city_suggestion_counts AS stored (city_id, suggestion_count)
       SELECT cities.id, batch.added
         FROM unnest($1::bigint[], $2::bigint[]) AS batch (city_id, added)
         JOIN cities ON cities.id = batch.city_id
        ORDER BY cities.id
          FOR KEY SHARE OF cities
       ON CONFLICT (city_id) DO UPDATE
         SET suggestion_count =
               stored.suggestion_count + excluded.suggestion_count`,
      [[...batch.keys()], [...batch.values()]],
    );
  }

  private add(id: number, count: number): void {
    this.pending.set(id, (this.pending.get(id) ?? 0) + count);
  }
}
