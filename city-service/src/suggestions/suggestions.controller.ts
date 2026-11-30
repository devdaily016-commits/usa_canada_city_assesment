import { Controller, Get, Header, Query } from '@nestjs/common';
import {
  PopularityService,
  type PopularCity,
} from '../popularity/popularity.service.js';
import { PopularQueryDto } from '../popularity/popular-query.dto.js';
import { SuggestionsQueryDto } from './suggestions-query.dto.js';
import { SuggestionsService, type Suggestion } from './suggestions.service.js';

@Controller('suggestions')
export class SuggestionsController {
  constructor(
    private readonly suggestions: SuggestionsService,
    private readonly popularity: PopularityService,
  ) {}

  /**
   * Public autocomplete. Not cacheable by clients or proxies: a cached copy
   * could show a deleted city and would not be counted.
   */
  @Get()
  @Header('Cache-Control', 'no-store')
  async suggest(
    @Query() query: SuggestionsQueryDto,
  ): Promise<{ suggestions: Suggestion[] }> {
    const { q, latitude, longitude } = query;
    const location =
      latitude !== undefined && longitude !== undefined
        ? { latitude, longitude }
        : undefined;
    return { suggestions: await this.suggestions.suggest(q, location) };
  }

  @Get('popular')
  async popular(
    @Query() query: PopularQueryDto,
  ): Promise<{ cities: PopularCity[] }> {
    return { cities: await this.popularity.mostSuggested(query.limit) };
  }
}
