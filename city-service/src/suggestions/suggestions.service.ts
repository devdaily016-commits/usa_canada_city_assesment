import { Injectable } from '@nestjs/common';
import { normalizeSearchText } from '../cities/normalize-search-text.js';
import { SuggestionCounter } from '../popularity/suggestion-counter.js';
import { distinctNames } from './suggestion-name.js';
import {
  SuggestionsRepository,
  type Location,
} from './suggestions.repository.js';

export interface Suggestion {
  name: string;
  latitude: number;
  longitude: number;
  score: number;
}

@Injectable()
export class SuggestionsService {
  constructor(
    private readonly repository: SuggestionsRepository,
    private readonly counter: SuggestionCounter,
  ) {}

  async suggest(query: string, location?: Location): Promise<Suggestion[]> {
    const term = normalizeSearchText(query);
    // Nothing to search for: an empty prefix would match every city.
    if (term === '') return [];

    const matches = await this.repository.findMatches(term, location);
    // Only adds to memory; the database write happens later, in a batch.
    this.counter.record(matches.map((match) => match.id));

    const names = distinctNames(matches);
    return matches.map((match, index) => ({
      name: names[index],
      latitude: match.latitude,
      longitude: match.longitude,
      score: match.score,
    }));
  }
}
