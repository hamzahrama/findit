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
const password = 'correct-password-123';

describe('Admin and notifications API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails = new Set<string>();
  const reportIds = new Set<string>();
  const notificationIds = new Set<string>();

  const api = () => request(app.getHttpServer());
  const body = () => ({ type: 'LOST', title: `Moderation ${randomUUID()}`, description: 'Moderation E2E report description.', category: 'Electronics', location: 'Yogyakarta', eventDate: '2026-01-15T00:00:00.000Z' });

  async function user(role: 'USER' | 'ADMIN' = 'USER') {
    const email = `admin-e2e-${randomUUID()}@example.invalid`;
    emails.add(email);
    const registered = await api().post('/api/v1/auth/register').send({ name: `E2E ${role}`, email, password }).expect(201);
    const id = registered.body.id as string;
    if (role === 'ADMIN') await prisma.user.update({ where: { id }, data: { role: 'ADMIN' } });
    const logged = await api().post('/api/v1/auth/login').send({ email, password }).expect(200);
    return { id, token: logged.body.accessToken as string };
  }

  async function report(token: string) {
    const response = await api().post('/api/v1/reports').set('Authorization', `Bearer ${token}`).send(body()).expect(201);
    reportIds.add(response.body.id);
    return response.body;
  }

  beforeEach(() => {
    const guard = app?.get(AuthRateLimitGuard, { strict: false });
    (guard as unknown as { buckets?: Map<string, unknown> } | undefined)?.buckets?.clear();
  });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.setGlobalPrefix('api/v1');
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (notificationIds.size) await prisma.notification.deleteMany({ where: { id: { in: [...notificationIds] } } });
    if (reportIds.size) await prisma.report.deleteMany({ where: { id: { in: [...reportIds] } } });
    if (emails.size) await prisma.user.deleteMany({ where: { email: { in: [...emails] } } });
    await app.close();
  });

  it('protects admin routes and allows admin moderation with audit persistence', async () => {
    const owner = await user();
    const regular = await user();
    const admin = await user('ADMIN');
    const item = await report(owner.token);

    await api().get('/api/v1/admin/reports').set('Authorization', `Bearer ${regular.token}`).expect(403);
    await api().get('/api/v1/admin/reports').set('Authorization', `Bearer ${admin.token}`).expect(200);
    await api().get('/api/v1/admin/reports').set('Authorization', `Bearer ${admin.token}`).query({ status: 'PENDING' }).expect(200);
    await api().get('/api/v1/admin/reports/not-a-uuid').set('Authorization', `Bearer ${admin.token}`).expect(400);
    await api().get(`/api/v1/admin/reports/${randomUUID()}`).set('Authorization', `Bearer ${admin.token}`).expect(404);

    await api().patch(`/api/v1/admin/reports/${item.id}/approve`).set('Authorization', `Bearer ${regular.token}`).expect(403);
    await api().patch(`/api/v1/admin/reports/${item.id}/approve`).set('Authorization', `Bearer ${admin.token}`).expect(200);
    expect((await prisma.report.findUnique({ where: { id: item.id }, select: { moderationStatus: true, moderatedById: true } }))).toMatchObject({ moderationStatus: 'APPROVED', moderatedById: admin.id });
    expect(await prisma.auditLog.findFirst({ where: { entityId: item.id, actorId: admin.id, action: 'REPORT_MODERATION_APPROVED' } })).not.toBeNull();
    await api().get(`/api/v1/reports/${item.id}`).expect(200);

    await api().patch(`/api/v1/admin/reports/${randomUUID()}/approve`).set('Authorization', `Bearer ${admin.token}`).expect(404);
  });

  it('rejects pending reports with invalid reason and persists valid moderation rejection', async () => {
    const owner = await user();
    const admin = await user('ADMIN');
    const item = await report(owner.token);

    await api().patch(`/api/v1/admin/reports/${item.id}/reject`).set('Authorization', `Bearer ${admin.token}`).send({ reason: 'x' }).expect(400);
    await api().patch(`/api/v1/admin/reports/${item.id}/reject`).set('Authorization', `Bearer ${admin.token}`).send({ reason: 'Report evidence is insufficient.' }).expect(200);
    expect((await prisma.report.findUnique({ where: { id: item.id }, select: { moderationStatus: true, moderationReason: true, moderatedById: true } }))).toMatchObject({ moderationStatus: 'REJECTED', moderationReason: 'Report evidence is insufficient.', moderatedById: admin.id });
    expect(await prisma.auditLog.findFirst({ where: { entityId: item.id, actorId: admin.id, action: 'REPORT_MODERATION_REJECTED' } })).not.toBeNull();
    await api().get(`/api/v1/reports/${item.id}`).expect(404);
  });

  it('isolates notification list, read, read-all, and unread count by user', async () => {
    const first = await user();
    const second = await user();
    const [one, two] = await Promise.all([
      prisma.notification.create({ data: { userId: first.id, type: 'CLAIM_APPROVED', title: 'One', body: 'First notification', data: {} } }),
      prisma.notification.create({ data: { userId: second.id, type: 'CLAIM_APPROVED', title: 'Two', body: 'Second notification', data: {} } }),
    ]);
    notificationIds.add(one.id); notificationIds.add(two.id);

    await api().get('/api/v1/notifications').set('Authorization', `Bearer ${first.token}`).expect(200).expect((response) => {
      expect(response.body.items.map((item: { id: string }) => item.id)).toContain(one.id);
      expect(response.body.items.map((item: { id: string }) => item.id)).not.toContain(two.id);
      expect(response.body.unreadCount).toBe(1);
    });
    await api().get('/api/v1/notifications/unread-count').set('Authorization', `Bearer ${first.token}`).expect(200).expect({ count: 1 });
    await api().patch(`/api/v1/notifications/${two.id}/read`).set('Authorization', `Bearer ${first.token}`).expect(404);
    await api().patch(`/api/v1/notifications/${one.id}/read`).set('Authorization', `Bearer ${first.token}`).expect(200);
    await api().get('/api/v1/notifications/unread-count').set('Authorization', `Bearer ${first.token}`).expect(200).expect({ count: 0 });

    const three = await prisma.notification.create({ data: { userId: first.id, type: 'CLAIM_REJECTED', title: 'Three', body: 'Third notification', data: {} } });
    notificationIds.add(three.id);
    await api().patch('/api/v1/notifications/read-all').set('Authorization', `Bearer ${first.token}`).expect(200).expect({ updatedCount: 1, unreadCount: 0 });
    expect(await prisma.notification.count({ where: { userId: second.id, readAt: null } })).toBe(1);
  });
});
