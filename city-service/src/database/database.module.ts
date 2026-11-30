import { Global, Module } from '@nestjs/common';
import { DatabaseSetupService } from './database-setup.service.js';
import { DatabaseService } from './database.service.js';

@Global()
@Module({
  providers: [DatabaseService, DatabaseSetupService],
  exports: [DatabaseService],
})
export class DatabaseModule {}
