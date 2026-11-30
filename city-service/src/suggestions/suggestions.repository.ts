import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import {
  MAX_SUGGESTIONS,
  MINIMUM_POPULATION_EXCLUSIVE,
  SCORING,
} from './scoring.js';
import type { NamedPlace } from './suggestion-name.js';

export interface Location {
  latitude: number;
  longitude: number;
}

export interface Match extends NamedPlace {
  score: number;
}

interface MatchRow extends Omit<NamedPlace, 'id'> {
  id: string; // pg returns bigint as a string
  score: number;
}

// The population limit is written into the SQL, not passed as a parameter, so
// that the planner can match the partial index on suggestable cities.
const CANDIDATES = `
  SELECT id, name, region, country, latitude, longitude, population,
         0.5 + 0.5 * char_length($2) / char_length(search_name)::float8
           AS text_signal,
         LEAST(1.0, GREATEST(0.0,
           ln(population::float8 / ${MINIMUM_POPULATION_EXCLUSIVE}) /
           ln(${SCORING.largestPopulation}::float8 / ${MINIMUM_POPULATION_EXCLUSIVE})
         )) AS size_signal
    FROM cities
   WHERE search_name LIKE $1
     AND deleted_at IS NULL
     AND population > ${MINIMUM_POPULATION_EXCLUSIVE}`;

// Great-circle distance in kilometres (haversine) from ($3, $4).
const DISTANCE_KM = `
  2 * 6371 * asin(sqrt(LEAST(1.0,
    power(sin(radians(latitude - $3::float8) / 2), 2) +
    cos(radians($3::float8)) * cos(radians(latitude)) *
    power(sin(radians(longitude - $4::float8) / 2), 2)
  )))`;

@Injectable()
export class SuggestionsRepository {
  constructor(private readonly database: DatabaseService) {}

  /**
   * The best matches for a normalised, non-empty search term, best first.
   * Reads the cities table directly, so admin changes apply immediately.
   */
  async findMatches(term: string, location?: Location): Promise<Match[]> {
    const weights = location ? SCORING.withLocation : SCORING.withoutLocation;
    let score = `${weights.text} * text_signal + ${weights.size} * size_signal`;
    // The term holds only letters, digits and spaces: no LIKE wildcards.
    const values: unknown[] = [`${term}%`, term];
    if (location) {
      score += ` + ${weights.distance} *
        exp(-(${DISTANCE_KM}) / ${SCORING.distanceDecayKm})`;
      values.push(location.latitude, location.longitude);
    }

    const { rows } = await this.database.query<MatchRow>(
      `SELECT id, name, region, country, latitude, longitude,
              round(LEAST(1.0, GREATEST(0.0, ${score}))::numeric, 3)::float8
                AS score
         FROM (${CANDIDATES}) AS candidates
        ORDER BY score DESC, population DESC, id
        LIMIT ${MAX_SUGGESTIONS}`,
      values,
    );
    return rows.map((row) => ({ ...row, id: Number(row.id) }));
  }
}
