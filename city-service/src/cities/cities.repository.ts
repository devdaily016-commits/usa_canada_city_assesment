import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service.js';
import type { City, CityAttributes, DeletedCity, Page } from './city.js';
import { normalizeSearchText } from './normalize-search-text.js';
import type { Country } from './regions.js';

const COLUMNS = `id, name, country, region, latitude, longitude, population,
  created_at, updated_at, deleted_at`;

interface CityRow {
  id: string; // pg returns bigint as a string
  name: string;
  country: Country;
  region: string | null;
  latitude: number;
  longitude: number;
  population: string;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

export interface ListOptions {
  q?: string;
  limit: number;
  offset: number;
}

/** All SQL for single cities and city lists. "Active" means not soft-deleted. */
@Injectable()
export class CitiesRepository {
  constructor(private readonly database: DatabaseService) {}

  async insert(city: CityAttributes): Promise<City> {
    const { rows } = await this.database.query<CityRow>(
      `INSERT INTO cities
         (name, search_name, country, region, latitude, longitude, population)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${COLUMNS}`,
      values(city),
    );
    return toCity(rows[0]);
  }

  async findActive(id: number): Promise<City | null> {
    const { rows } = await this.database.query<CityRow>(
      `SELECT ${COLUMNS} FROM cities WHERE id = $1 AND deleted_at IS NULL`,
      [id],
    );
    return rows[0] ? toCity(rows[0]) : null;
  }

  /**
   * Replaces an active city with the result of `change`. The row stays locked in
   * between, so concurrent updates apply one after another and none is lost.
   * Returns null when there is no active city with this id.
   */
  async updateActive(
    id: number,
    change: (current: City) => CityAttributes,
  ): Promise<City | null> {
    return this.database.transaction(async (client: PoolClient) => {
      const current = await client.query<CityRow>(
        `SELECT ${COLUMNS} FROM cities
          WHERE id = $1 AND deleted_at IS NULL
            FOR UPDATE`,
        [id],
      );
      if (!current.rows[0]) return null;

      const { rows } = await client.query<CityRow>(
        `UPDATE cities
            SET name = $1, search_name = $2, country = $3, region = $4,
                latitude = $5, longitude = $6, population = $7,
                updated_at = now()
          WHERE id = $8
          RETURNING ${COLUMNS}`,
        [...values(change(toCity(current.rows[0]))), id],
      );
      return toCity(rows[0]);
    });
  }

  /** Returns false when there is no active city with this id. */
  async softDelete(id: number): Promise<boolean> {
    const { rowCount } = await this.database.query(
      `UPDATE cities SET deleted_at = now(), updated_at = now()
        WHERE id = $1 AND deleted_at IS NULL`,
      [id],
    );
    return rowCount === 1;
  }

  /** Removes the row, soft-deleted or not. Returns false when there is none. */
  async hardDelete(id: number): Promise<boolean> {
    const { rowCount } = await this.database.query(
      'DELETE FROM cities WHERE id = $1',
      [id],
    );
    return rowCount === 1;
  }

  /** Returns null when there is no soft-deleted city with this id. */
  async restore(id: number): Promise<City | null> {
    const { rows } = await this.database.query<CityRow>(
      `UPDATE cities SET deleted_at = NULL, updated_at = now()
        WHERE id = $1 AND deleted_at IS NOT NULL
        RETURNING ${COLUMNS}`,
      [id],
    );
    return rows[0] ? toCity(rows[0]) : null;
  }

  listActive(options: ListOptions): Promise<Page<City>> {
    return this.list('deleted_at IS NULL', 'population DESC', options, toCity);
  }

  listDeleted(options: ListOptions): Promise<Page<DeletedCity>> {
    return this.list(
      'deleted_at IS NOT NULL',
      'deleted_at DESC',
      options,
      toDeletedCity,
    );
  }

  /** `filter` and `order` are fixed SQL from this class, never user input. */
  private async list<T>(
    filter: string,
    order: string,
    { q, limit, offset }: ListOptions,
    map: (row: CityRow) => T,
  ): Promise<Page<T>> {
    const prefix = q === undefined ? '' : normalizeSearchText(q);
    // A search term without letters or digits matches nothing.
    if (q !== undefined && q.trim() !== '' && prefix === '') {
      return { items: [], total: 0, limit, offset };
    }

    // The normalised prefix holds only letters, digits and spaces, so it cannot
    // contain the LIKE wildcards % and _.
    const where = `${filter} AND search_name LIKE $1`;
    const pattern = `${prefix}%`;
    const [page, count] = await Promise.all([
      this.database.query<CityRow>(
        `SELECT ${COLUMNS} FROM cities WHERE ${where}
          ORDER BY ${order}, id LIMIT $2 OFFSET $3`,
        [pattern, limit, offset],
      ),
      this.database.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM cities WHERE ${where}`,
        [pattern],
      ),
    ]);
    return {
      items: page.rows.map(map),
      total: count.rows[0].total,
      limit,
      offset,
    };
  }
}

/** Parameter values in the column order used by insert and update. */
function values(city: CityAttributes): unknown[] {
  return [
    city.name,
    normalizeSearchText(city.name),
    city.country,
    city.region,
    city.latitude,
    city.longitude,
    city.population,
  ];
}

function toCity(row: CityRow): City {
  return {
    id: Number(row.id),
    name: row.name,
    country: row.country,
    region: row.region,
    latitude: row.latitude,
    longitude: row.longitude,
    population: Number(row.population),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toDeletedCity(row: CityRow): DeletedCity {
  return { ...toCity(row), deletedAt: row.deleted_at as Date };
}
