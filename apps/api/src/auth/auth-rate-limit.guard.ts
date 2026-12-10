import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';

const WINDOW_MS = 60_000;
const LIMITS = new Map([
  ['login', 10],
  ['refresh', 30],
  ['register', 5],
]);

interface RateLimitBucket {
  count: number;
  resetsAt: number;
}

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  // Process-local; multi-instance deployments need shared storage.
  private readonly buckets = new Map<string, RateLimitBucket>();
  private lastCleanupAt = 0;

  canActivate(context: ExecutionContext): boolean {
    const handler = context.getHandler().name;
    const limit = LIMITS.get(handler);
    if (!limit) {
      throw new Error(`Missing auth rate limit for handler: ${handler}`);
    }

    const request = context.switchToHttp().getRequest<Request>();
    const ip = request.ip || request.socket.remoteAddress;
    if (!ip) {
      throw new Error('Unable to determine client IP for rate limiting');
    }

    const now = Date.now();
    if (now - this.lastCleanupAt >= WINDOW_MS) {
      for (const [key, bucket] of this.buckets) {
        if (bucket.resetsAt <= now) this.buckets.delete(key);
      }
      this.lastCleanupAt = now;
    }

    const key = `${handler}:${ip}`;
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetsAt <= now) {
      this.buckets.set(key, { count: 1, resetsAt: now + WINDOW_MS });
      return true;
    }

    if (bucket.count >= limit) {
      throw new HttpException(
        'Terlalu banyak permintaan. Coba lagi nanti.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    bucket.count += 1;
    return true;
  }
}
