import { HttpException, HttpStatus } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AuthRateLimitGuard } from './auth-rate-limit.guard.js';

describe('AuthRateLimitGuard', () => {
  function expectRateLimited(guard: AuthRateLimitGuard, context: never) {
    try {
      guard.canActivate(context);
    } catch (error) {
      if (!(error instanceof HttpException)) throw error;
      expect(error.getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      return;
    }

    throw new Error('Expected the rate limiter to reject the request');
  }

  function contextFor(handlerName: string, ip: string) {
    return {
      getHandler: () => ({ name: handlerName }),
      switchToHttp: () => ({
        getRequest: () => ({ ip, socket: { remoteAddress: ip } }),
      }),
    } as never;
  }

  it.each([
    ['login', 10],
    ['register', 5],
    ['refresh', 30],
  ])('limits %s requests per IP to %i per minute', (handler, limit) => {
    const guard = new AuthRateLimitGuard();
    const context = contextFor(handler, '192.0.2.10');

    for (let attempt = 0; attempt < limit; attempt += 1) {
      expect(guard.canActivate(context)).toBe(true);
    }

    expect(() => expectRateLimited(guard, context)).not.toThrow();
  });

  it('uses separate windows for different IP addresses and auth routes', () => {
    const guard = new AuthRateLimitGuard();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      guard.canActivate(contextFor('register', '192.0.2.10'));
    }

    expect(guard.canActivate(contextFor('register', '192.0.2.11'))).toBe(true);
    expect(guard.canActivate(contextFor('login', '192.0.2.10'))).toBe(true);
  });

  it('allows requests again when the fixed window expires', () => {
    const guard = new AuthRateLimitGuard();
    const context = contextFor('register', '192.0.2.10');
    const now = vi.spyOn(Date, 'now').mockReturnValue(10_000);

    try {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        guard.canActivate(context);
      }
      expect(() => expectRateLimited(guard, context)).not.toThrow();

      now.mockReturnValue(70_001);
      expect(guard.canActivate(context)).toBe(true);
    } finally {
      now.mockRestore();
    }
  });
});
