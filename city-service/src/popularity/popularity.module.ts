import { Module } from '@nestjs/common';
import { PopularityService } from './popularity.service.js';
import { SuggestionCounter } from './suggestion-counter.js';

@Module({
  providers: [PopularityService, SuggestionCounter],
  exports: [PopularityService, SuggestionCounter],
})
export class PopularityModule {}
