import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CitiesRepository, type ListOptions } from './cities.repository.js';
import type { City, CityAttributes, DeletedCity, Page } from './city.js';
import type { CreateCityDto } from './dto/create-city.dto.js';
import type { UpdateCityDto } from './dto/update-city.dto.js';
import { REGIONS, type Country } from './regions.js';

@Injectable()
export class CitiesService {
  constructor(private readonly cities: CitiesRepository) {}

  create(input: CreateCityDto): Promise<City> {
    const region = input.region ?? null;
    assertRegionBelongsTo(input.country, region);
    return this.cities.insert({ ...input, region });
  }

  async get(id: number): Promise<City> {
    return (await this.cities.findActive(id)) ?? notFound(id);
  }

  async update(id: number, changes: UpdateCityDto): Promise<City> {
    const provided = Object.fromEntries(
      Object.entries(changes).filter(([, value]) => value !== undefined),
    ) as Partial<CityAttributes>;
    if (Object.keys(provided).length === 0) {
      throw new BadRequestException('Provide at least one field to update');
    }

    const updated = await this.cities.updateActive(id, (current) => {
      const next = { ...current, ...provided };
      // Checked on the merged result: changing only the country can make the
      // stored region invalid.
      assertRegionBelongsTo(next.country, next.region);
      return next;
    });
    return updated ?? notFound(id);
  }

  async delete(id: number, soft: boolean): Promise<void> {
    const deleted = soft
      ? await this.cities.softDelete(id)
      : await this.cities.hardDelete(id);
    if (!deleted) notFound(id);
  }

  async restore(id: number): Promise<City> {
    const restored = await this.cities.restore(id);
    if (restored) return restored;

    if (await this.cities.findActive(id)) {
      throw new ConflictException(`City ${id} is not deleted`);
    }
    return notFound(id);
  }

  list(options: ListOptions): Promise<Page<City>> {
    return this.cities.listActive(options);
  }

  listDeleted(options: ListOptions): Promise<Page<DeletedCity>> {
    return this.cities.listDeleted(options);
  }
}

function assertRegionBelongsTo(country: Country, region: string | null): void {
  if (region !== null && !REGIONS[country].has(region)) {
    throw new BadRequestException(
      `region "${region}" is not a province or state of ${country}`,
    );
  }
}

function notFound(id: number): never {
  throw new NotFoundException(`City ${id} was not found`);
}
