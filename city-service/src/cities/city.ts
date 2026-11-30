import type { Country } from './regions.js';

/** The fields an admin can set. */
export interface CityAttributes {
  name: string;
  country: Country;
  region: string | null;
  latitude: number;
  longitude: number;
  population: number;
}

/** A stored city, as the API returns it. */
export interface City extends CityAttributes {
  id: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface DeletedCity extends City {
  deletedAt: Date;
}

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}
