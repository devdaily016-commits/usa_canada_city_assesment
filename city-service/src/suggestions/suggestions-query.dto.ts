import { Transform } from 'class-transformer';
import {
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const DECIMAL = /^-?\d+(\.\d+)?$/;

// Number("") is 0 and Number("0x10") is 16, so only plain decimals are
// converted. Anything else becomes NaN and fails validation.
const toDecimal = ({ value }: { value: unknown }): unknown => {
  if (value === undefined) return undefined;
  return typeof value === 'string' && DECIMAL.test(value) ? Number(value) : NaN;
};

/** Both coordinates are validated as soon as either one is sent. */
const hasLocation = (query: SuggestionsQueryDto): boolean =>
  query.latitude !== undefined || query.longitude !== undefined;

export class SuggestionsQueryDto {
  @IsString({ message: 'q is required and must be given once' })
  @MaxLength(200, { message: 'q must be at most 200 characters' })
  q: string;

  @Transform(toDecimal)
  @ValidateIf(hasLocation)
  @IsNumber(
    {},
    { message: 'latitude must be a number, sent together with longitude' },
  )
  @Min(-90, { message: 'latitude must be between -90 and 90' })
  @Max(90, { message: 'latitude must be between -90 and 90' })
  latitude?: number;

  @Transform(toDecimal)
  @ValidateIf(hasLocation)
  @IsNumber(
    {},
    { message: 'longitude must be a number, sent together with latitude' },
  )
  @Min(-180, { message: 'longitude must be between -180 and 180' })
  @Max(180, { message: 'longitude must be between -180 and 180' })
  longitude?: number;
}
