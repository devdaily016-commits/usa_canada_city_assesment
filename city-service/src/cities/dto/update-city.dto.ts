import { PartialType } from '@nestjs/mapped-types';
import { CreateCityDto } from './create-city.dto.js';

/**
 * Any subset of the fields. A field that is left out keeps its value. Only
 * region accepts null, which clears it.
 */
export class UpdateCityDto extends PartialType(CreateCityDto, {
  // Skip validation for missing fields only, so that null is still rejected.
  skipNullProperties: false,
}) {}
