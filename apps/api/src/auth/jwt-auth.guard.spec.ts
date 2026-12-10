import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { JwtAuthGuard } from './jwt-auth.guard.js';

describe('JwtAuthGuard', () => {
  const testSecret = 'test-access-secret-for-guard-unit-tests';
  const previousSecret = process.env.JWT_ACCESS_SECRET;
  const jwt = new JwtService({});
  const guard = new JwtAuthGuard(jwt);
  const userId = '11111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    process.env.JWT_ACCESS_SECRET = testSecret;
  });

  afterAll(() => {
    if (previousSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = previousSecret;
    }
  });

  function contextFor(authorization?: string) {
    const request: { headers: Record<string, string>; user?: unknown } = {
      headers: {},
    };
    if (authorization) request.headers.authorization = authorization;

    return {
      request,
      context: {
        switchToHttp: () => ({ getRequest: () => request }),
      } as never,
    };
  }

  async function createToken(
    payload: Record<string, unknown>,
    expiresIn: '15m' | '-1s',
  ) {
    return jwt.signAsync(payload, {
      secret: testSecret,
      algorithm: 'HS256',
      expiresIn,
    });
  }

  it('rejects missing and malformed bearer credentials', async () => {
    for (const authorization of [undefined, 'Basic abc', 'Bearer']) {
      const { context } = contextFor(authorization);
      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
    }
  });

  it('accepts a valid access token and attaches its JWT identity', async () => {
    const token = await createToken(
      {
        sub: userId,
        email: 'user@example.invalid',
        role: 'USER',
        typ: 'access',
      },
      '15m',
    );
    const { context, request } = contextFor(`Bearer ${token}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({
      sub: userId,
      email: 'user@example.invalid',
      role: 'USER',
      typ: 'access',
      iat: expect.any(Number),
      exp: expect.any(Number),
    });
  });

  it('rejects expired JWTs and tokens with a non-access type', async () => {
    const expiredToken = await createToken(
      {
        sub: userId,
        email: 'user@example.invalid',
        role: 'USER',
        typ: 'access',
      },
      '-1s',
    );
    const refreshTypeToken = await createToken(
      {
        sub: userId,
        email: 'user@example.invalid',
        role: 'USER',
        typ: 'refresh',
      },
      '15m',
    );

    for (const token of [expiredToken, refreshTypeToken]) {
      const { context } = contextFor(`Bearer ${token}`);
      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
    }
  });
});
