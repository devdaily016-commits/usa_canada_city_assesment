import { Type } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

export class PopularQueryDto {
  @Type(() => Number)
  @IsInt({ message: 'limit must be a whole number' })
  @Min(1, { message: 'limit must be between 1 and 100' })
  @Max(100, { message: 'limit must be between 1 and 100' })
  limit: number = 10;
}
