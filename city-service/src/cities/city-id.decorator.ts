import {
  BadRequestException,
  createParamDecorator,
  ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';

/**
 * The city id from the URL. A custom decorator, because the global validation
 * pipe would convert a plain number parameter first and so accept "1e3" or
 * "0x10" as ids.
 */
export const CityId = createParamDecorator(
  (_: unknown, context: ExecutionContext): number => {
    const { params } = context.switchToHttp().getRequest<Request>();
    return parseCityId(String(params.id));
  },
);

function parseCityId(value: string): number {
  const id = Number(value);
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(id)) {
    throw new BadRequestException('id must be a positive integer');
  }
  return id;
}
