import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ListCitiesQueryDto {
  /** Start of a city name. Case, accents and punctuation are ignored. */
  @IsOptional()
  @IsString({ message: 'q must be given once' })
  @MaxLength(200, { message: 'q must be at most 200 characters' })
  q?: string;

  @Type(() => Number)
  @IsInt({ message: 'limit must be a whole number' })
  @Min(1, { message: 'limit must be between 1 and 100' })
  @Max(100, { message: 'limit must be between 1 and 100' })
  limit: number = 20;

  @Type(() => Number)
  @IsInt({ message: 'offset must be a whole number' })
  @Min(0, { message: 'offset must be between 0 and 100000' })
  @Max(100_000, { message: 'offset must be between 0 and 100000' })
  offset: number = 0;
}

export class DeleteCityQueryDto {
  @IsOptional()
  @IsIn(['true', 'false'], { message: 'soft must be "true" or "false"' })
  soft?: 'true' | 'false';
}
