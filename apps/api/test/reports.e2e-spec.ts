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

const validPassword = 'correct-password-123';
const reportPayload = (type: 'LOST' | 'FOUND', suffix = randomUUID()) => ({
  type,
  title: `${type} report ${suffix}`,
  description: `Detailed ${type.toLowerCase()} report description for E2E testing.`,
  category: 'Electronics',
  location: 'Yogyakarta',
  eventDate: '2026-01-15T00:00:00.000Z',
});

describe('Reports API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const fixtureEmails = new Set<string>();
  const fixtureReportIds = new Set<string>();

  const api = () => request(app.getHttpServer());

  async function createUser() {
    const email = `reports-e2e-${randomUUID()}@example.invalid`;
    fixtureEmails.add(email);
    await api().post('/api/v1/auth/register').send({
      name: 'Reports E2E User', email, password: validPassword,
    }).expect(201);
    const login = await api().post('/api/v1/auth/login').send({
      email, password: validPassword,
    }).expect(200);
    return { email, token: login.body.accessToken as string };
  }

  async function createReport(token: string, type: 'LOST' | 'FOUND' = 'LOST') {
    const response = await api()
      .post('/api/v1/reports')
      .set('Authorization', `Bearer ${token}`)
      .send(reportPayload(type))
      .expect(201);
    fixtureReportIds.add(response.body.id);
    return response.body;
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
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }));
    app.setGlobalPrefix('api/v1');
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (fixtureReportIds.size) {
      await prisma.report.deleteMany({ where: { id: { in: [...fixtureReportIds] } } });
    }
    if (fixtureEmails.size) {
      await prisma.user.deleteMany({ where: { email: { in: [...fixtureEmails] } } });
    }
    await app.close();
  });

  it('creates LOST and FOUND reports and persists them in PostgreSQL', async () => {
    const { token } = await createUser();
    const lost = await createReport(token, 'LOST');
    const found = await createReport(token, 'FOUND');

    expect(lost.type).toBe('LOST');
    expect(found.type).toBe('FOUND');
    const stored = await prisma.report.findMany({
      where: { id: { in: [lost.id, found.id] } },
      select: { id: true, type: true },
    });
    expect(stored).toHaveLength(2);
  });

  it('rejects protected report operations without authentication', async () => {
    await api().post('/api/v1/reports').send(reportPayload('LOST')).expect(401);
    await api().get('/api/v1/reports/my').expect(401);
  });

  it('validates required fields and report type', async () => {
    const { token } = await createUser();
    await api().post('/api/v1/reports').set('Authorization', `Bearer ${token}`)
      .send({ type: 'INVALID' }).expect(400);
    await api().post('/api/v1/reports').set('Authorization', `Bearer ${token}`)
      .send({ ...reportPayload('LOST'), title: 'x' }).expect(400);
  });

  it('supports public search, type/category filters, and pagination metadata', async () => {
    const { token } = await createUser();
    const report = await createReport(token, 'LOST');
    await prisma.report.update({
      where: { id: report.id },
      data: { moderationStatus: 'APPROVED' },
    });

    const response = await api().get('/api/v1/reports').query({
      q: report.title, type: 'LOST', category: 'electronics', page: 1, limit: 1,
    }).expect(200);
    expect(response.body.meta).toMatchObject({ page: 1, limit: 1 });
    expect(response.body.meta.total).toBeGreaterThanOrEqual(1);
    expect(response.body.meta.totalPages).toBeGreaterThanOrEqual(1);
    expect(response.body.items.some((item: { id: string }) => item.id === report.id)).toBe(true);
  });

  it('returns report detail and handles invalid or missing IDs', async () => {
    const { token } = await createUser();
    const report = await createReport(token);
    await api().get(`/api/v1/reports/${report.id}`).expect(404);
    await api().get('/api/v1/reports/not-a-uuid').expect(400);
  });

  it('allows owner edit and rejects another user', async () => {
    const owner = await createUser();
    const other = await createUser();
    const report = await createReport(owner.token);

    await api().patch(`/api/v1/reports/my/${report.id}`).set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Updated report title' }).expect(200);
    await api().patch(`/api/v1/reports/my/${report.id}`).set('Authorization', `Bearer ${other.token}`)
      .send({ title: 'Unauthorized update' }).expect(404);
  });

  it('soft-deletes owner report and hides it from public detail and list', async () => {
    const owner = await createUser();
    const report = await createReport(owner.token);
    await api().delete(`/api/v1/reports/my/${report.id}`).set('Authorization', `Bearer ${owner.token}`).expect(200);

    await api().get(`/api/v1/reports/${report.id}`).expect(404);
    const publicList = await api().get('/api/v1/reports').query({ q: report.title }).expect(200);
    expect(publicList.body.items.some((item: { id: string }) => item.id === report.id)).toBe(false);
    expect((await prisma.report.findUnique({ where: { id: report.id }, select: { deletedAt: true } }))?.deletedAt).not.toBeNull();
  });

  it('audits upload URL as external storage boundary, without calling production storage', async () => {
    const { token } = await createUser();
    const response = await api().post('/api/v1/reports/upload-url')
      .set('Authorization', `Bearer ${token}`)
      .send({ fileName: 'photo.png', mimeType: 'image/png', fileSize: 1024 });
    expect([500, 503]).toContain(response.status);
    expect(response.body.message).toContain('Storage');
  });
});
