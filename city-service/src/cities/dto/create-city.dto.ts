import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateBy,
} from 'class-validator';
import { normalizeSearchText } from '../normalize-search-text.js';
import { COUNTRIES, type Country } from '../regions.js';

const MAX_POPULATION = 1_000_000_000;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const IsSearchable = (): PropertyDecorator =>
  ValidateBy({
    name: 'isSearchable',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && normalizeSearchText(value) !== '',
      defaultMessage: () => 'name must contain at least one letter or digit',
    },
  });

export class CreateCityDto {
  @Transform(trim)
  @IsString({ message: 'name must be a string' })
  // The "u" flag counts characters the same way the database does.
  @Matches(/^\P{Cc}{1,200}$/u, {
    message: 'name must be 1 to 200 characters, without control characters',
  })
  @IsSearchable()
  name: string;

  @IsIn(COUNTRIES, { message: 'country must be one of: CA, US' })
  country: Country;

  /** Province or state postal code, such as BC or TX. */
  @IsOptional()
  @Matches(/^[A-Z]{2}$/, {
    message: 'region must be a two-letter upper-case code, such as BC or TX',
  })
  region?: string | null;

  @IsNumber(
    { allowNaN: false, allowInfinity: false },
    { message: 'latitude must be a number' },
  )
  @Min(-90, { message: 'latitude must be between -90 and 90' })
  @Max(90, { message: 'latitude must be between -90 and 90' })
  latitude: number;

  @IsNumber(
    { allowNaN: false, allowInfinity: false },
    { message: 'longitude must be a number' },
  )
  @Min(-180, { message: 'longitude must be between -180 and 180' })
  @Max(180, { message: 'longitude must be between -180 and 180' })
  longitude: number;

  @IsInt({ message: 'population must be a whole number' })
  @Min(0, { message: 'population must not be negative' })
  @Max(MAX_POPULATION, {
    message: `population must not be greater than ${MAX_POPULATION}`,
  })
  population: number;
}
