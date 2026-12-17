import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthRateLimitGuard } from '../src/auth/auth-rate-limit.guard.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

process.env.JWT_ACCESS_SECRET ??= 'e2e-access-secret';
process.env.JWT_REFRESH_SECRET ??= 'e2e-refresh-secret';

const api = (app: INestApplication<App>) => request(app.getHttpServer());


const refreshCookieName = 'refreshToken';

type AuthResponse = {
  accessToken: string;
  user: { id: string; email: string };
};

function cookieValue(setCookie: string[] | string | undefined): string {
  const cookies = typeof setCookie === 'string' ? [setCookie] : setCookie;
  const cookie = cookies?.find((value) =>
    value.startsWith(`${refreshCookieName}=`),
  );
  if (!cookie) throw new Error('Expected refresh cookie');
  return cookie.split(';', 1)[0];
}

describe('Authentication API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const fixtureEmails = new Set<string>();

  function register(email = `e2e-${randomUUID()}@example.invalid`) {
    fixtureEmails.add(email);
    return api(app).post('/api/v1/auth/register').send({
      name: 'Authentication E2E User',
      email,
      password: 'correct-password-123',
    });
  }

  function login(email: string, password = 'correct-password-123') {
    return api(app)
      .post('/api/v1/auth/login')
      .send({ email, password });
  }

  beforeEach(() => {
    const guard = app?.get(AuthRateLimitGuard, { strict: false });
    (guard as unknown as { buckets?: Map<string, unknown> } | undefined)?.buckets?.clear();
  });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.setGlobalPrefix('api/v1');
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (fixtureEmails.size > 0) {
      await prisma.user.deleteMany({
        where: { email: { in: [...fixtureEmails] } },
      });
    }
    await app.close();
  });

  it('registers a user successfully', async () => {
    const response = await register();

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      name: 'Authentication E2E User',
      email: expect.stringContaining('@example.invalid'),
      role: 'USER',
    });
    expect(response.body).not.toHaveProperty('passwordHash');
  });

  it('rejects duplicate email registration', async () => {
    const email = `e2e-duplicate-${randomUUID()}@example.invalid`;
    await register(email).expect(201);

    await register(email).expect(409);
  });

  it('logs in successfully and sets an HttpOnly refresh cookie', async () => {
    const email = `e2e-login-${randomUUID()}@example.invalid`;
    await register(email).expect(201);

    const response = await login(email).expect(200);
    const refreshCookie = cookieValue(response.headers['set-cookie']);

    expect(response.body).toMatchObject({
      user: { email },
      accessToken: expect.any(String),
    });
    expect(refreshCookie).toContain(`${refreshCookieName}=`);
    expect(response.headers['set-cookie']).toEqual(
      expect.arrayContaining([expect.stringContaining('HttpOnly')]),
    );
    expect(response.headers['set-cookie']).toEqual(
      expect.arrayContaining([expect.stringContaining('Path=/api/v1/auth')]),
    );
    expect(response.body).not.toHaveProperty('refreshToken');
  });

  it('rejects login with an incorrect password', async () => {
    const email = `e2e-wrong-password-${randomUUID()}@example.invalid`;
    await register(email).expect(201);

    await login(email, 'wrong-password-123').expect(401);
  });

  it('rejects me without authentication', async () => {
    await api(app).get('/api/v1/auth/me').expect(401);
  });

  it('returns the authenticated user for a valid access token', async () => {
    const email = `e2e-me-${randomUUID()}@example.invalid`;
    await register(email).expect(201);
    const loginResponse = await login(email).expect(200);

    await api(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${loginResponse.body.accessToken}`)
      .expect(200)
      .expect(({ body }: { body: AuthResponse['user'] }) => {
        expect(body.email).toBe(email);
      });
  });

  it('rotates refresh tokens and rejects the old token', async () => {
    const email = `e2e-rotation-${randomUUID()}@example.invalid`;
    await register(email).expect(201);
    const loginResponse = await login(email).expect(200);
    const oldCookie = cookieValue(loginResponse.headers['set-cookie']);

    const refreshResponse = await api(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', oldCookie)
      .expect(200);
    const newCookie = cookieValue(refreshResponse.headers['set-cookie']);

    expect(refreshResponse.body.accessToken).toEqual(expect.any(String));
    expect(newCookie).not.toBe(oldCookie);

    await api(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', oldCookie)
      .expect(401);
  });

  it('clears the refresh cookie and revokes the session on logout', async () => {
    const email = `e2e-logout-${randomUUID()}@example.invalid`;
    await register(email).expect(201);
    const loginResponse = await login(email).expect(200);
    const refreshCookie = cookieValue(loginResponse.headers['set-cookie']);

    const logoutResponse = await api(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', refreshCookie)
      .expect(200);

    expect(logoutResponse.body).toEqual({ message: 'Logout berhasil' });
    expect(logoutResponse.headers['set-cookie']).toEqual(
      expect.arrayContaining([expect.stringContaining(`${refreshCookieName}=;`)]),
    );

    await api(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', refreshCookie)
      .expect(401);
  });
});
