import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthRateLimitGuard } from './auth-rate-limit.guard.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

describe('Authentication endpoint protections', () => {
  let app: INestApplication<App>;
  const login = vi.fn().mockResolvedValue({
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'FindIt User',
      email: 'user@example.invalid',
      phone: null,
      role: 'USER',
    },
    accessToken: 'test-access-token',
    refreshToken: 'test-refresh-token',
  });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [AuthController],
      providers: [
        AuthRateLimitGuard,
        JwtAuthGuard,
        { provide: AuthService, useValue: { login } },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('applies the per-IP login limit to the HTTP endpoint', async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: 'user@example.invalid', password: 'valid-password' })
        .expect(200);
    }

    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'user@example.invalid', password: 'valid-password' })
      .expect(429);
    expect(login).toHaveBeenCalledTimes(10);
  });
});
