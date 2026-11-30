import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Environment } from '../config/environment.js';

export const ADMIN_API_KEY_HEADER = 'x-api-key';

/** Allows a request only when it carries the admin API key. */
@Injectable()
export class AdminApiKeyGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(config: ConfigService<Environment, true>) {
    this.expected = digest(config.get('ADMIN_API_KEY', { infer: true }));
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const provided = request.headers[ADMIN_API_KEY_HEADER];

    // Comparing digests takes the same time wherever, and however long, the
    // keys differ, so response times reveal nothing about the key.
    if (
      typeof provided !== 'string' ||
      !timingSafeEqual(digest(provided), this.expected)
    ) {
      throw new UnauthorizedException(
        'A valid admin API key is required in the X-API-Key header',
      );
    }
    return true;
  }
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}
