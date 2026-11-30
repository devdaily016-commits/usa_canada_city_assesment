import { Injectable } from '@nestjs/common';
import type { Country } from '../cities/regions.js';
import { DatabaseService } from '../database/database.service.js';
import { displayName } from '../suggestions/suggestion-name.js';

export interface PopularCity {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  count: number;
}

interface PopularRow {
  id: string;
  name: string;
  region: string | null;
  country: Country;
  latitude: number;
  longitude: number;
  count: string;
}

@Injectable()
export class PopularityService {
  constructor(private readonly database: DatabaseService) {}

  /** The most suggested cities. Soft-deleted cities are left out. */
  async mostSuggested(limit: number): Promise<PopularCity[]> {
    const { rows } = await this.database.query<PopularRow>(
      `SELECT cities.id, name, region, country, latitude, longitude,
              suggestion_count AS count
         FROM city_suggestion_counts
         JOIN cities ON cities.id = city_id
        WHERE deleted_at IS NULL
        ORDER BY suggestion_count DESC, city_id
        LIMIT $1`,
      [limit],
    );
    return rows.map((row) => ({
      id: Number(row.id),
      name: displayName({ ...row, id: Number(row.id) }),
      latitude: row.latitude,
      longitude: row.longitude,
      count: Number(row.count),
    }));
  }
}
