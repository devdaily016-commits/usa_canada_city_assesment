import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { seedCities } from '../cities/seed/seed-cities.js';
import { DatabaseService } from './database.service.js';
import { runMigrations } from './migrations.js';

/** Brings the database up to date before the server accepts requests. */
@Injectable()
export class DatabaseSetupService implements OnModuleInit {
  private readonly logger = new Logger(DatabaseSetupService.name);

  constructor(private readonly database: DatabaseService) {}

  async onModuleInit(): Promise<void> {
    const migrations = await runMigrations(this.database);
    if (migrations.length > 0) {
      this.logger.log(`Applied migrations: ${migrations.join(', ')}`);
    }

    const seeded = await seedCities(this.database);
    if (seeded !== null) {
      this.logger.log(`Loaded ${seeded} cities from the starting data set`);
    }
  }
}
