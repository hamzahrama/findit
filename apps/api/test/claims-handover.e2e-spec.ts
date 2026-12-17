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

describe('Claims and handover API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails = new Set<string>();
  const reportIds = new Set<string>();
  const claimIds = new Set<string>();

  const api = () => request(app.getHttpServer());
  const reportBody = (type: 'FOUND' | 'LOST' = 'FOUND') => ({
    type,
    title: `Claim report ${randomUUID()}`,
    description: 'Detailed report description for claims E2E testing.',
    category: 'Electronics',
    location: 'Yogyakarta',
    eventDate: '2026-01-15T00:00:00.000Z',
  });

  async function user() {
    const email = `claims-e2e-${randomUUID()}@example.invalid`;
    emails.add(email);
    const registered = await api().post('/api/v1/auth/register').send({ name: 'Claims E2E User', email, password }).expect(201);
    const response = await api().post('/api/v1/auth/login').send({ email, password }).expect(200);
    return { id: registered.body.id as string, token: response.body.accessToken as string };
  }

  async function report(token: string, type: 'FOUND' | 'LOST' = 'FOUND') {
    const response = await api().post('/api/v1/reports').set('Authorization', `Bearer ${token}`).send(reportBody(type)).expect(201);
    reportIds.add(response.body.id);
    return response.body;
  }

  async function approvedFoundReport(token: string) {
    const item = await report(token, 'FOUND');
    await prisma.report.update({ where: { id: item.id }, data: { moderationStatus: 'APPROVED' } });
    return item;
  }

  async function claim(token: string, reportId: string) {
    const response = await api().post(`/api/v1/claims/${reportId}`).set('Authorization', `Bearer ${token}`).send({
      description: 'I can provide unique proof that this item belongs to me.',
    }).expect(201);
    claimIds.add(response.body.id);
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
    if (claimIds.size) await prisma.claim.deleteMany({ where: { id: { in: [...claimIds] } } });
    if (reportIds.size) await prisma.report.deleteMany({ where: { id: { in: [...reportIds] } } });
    if (emails.size) await prisma.user.deleteMany({ where: { email: { in: [...emails] } } });
    await app.close();
  });

  it('creates claim only for another user on an approved active FOUND report', async () => {
    const owner = await user();
    const claimant = await user();
    const item = await approvedFoundReport(owner.token);
    const created = await claim(claimant.token, item.id);
    expect(created.status).toBe('PENDING');
    expect((await prisma.claim.findUnique({ where: { id: created.id }, select: { status: true } }))?.status).toBe('PENDING');
  });

  it('rejects unauthenticated, self, LOST, inactive, and duplicate claims', async () => {
    const owner = await user();
    const claimant = await user();
    const found = await approvedFoundReport(owner.token);
    const lost = await report(owner.token, 'LOST');
    await prisma.report.update({ where: { id: lost.id }, data: { moderationStatus: 'APPROVED' } });

    await api().post(`/api/v1/claims/${found.id}`).send({ description: 'Valid claim description here.' }).expect(401);
    await api().post(`/api/v1/claims/${found.id}`).set('Authorization', `Bearer ${owner.token}`).send({ description: 'Valid claim description here.' }).expect(400);
    await api().post(`/api/v1/claims/${lost.id}`).set('Authorization', `Bearer ${claimant.token}`).send({ description: 'Valid claim description here.' }).expect(400);
    await prisma.report.update({ where: { id: found.id }, data: { status: 'CLOSED' } });
    await api().post(`/api/v1/claims/${found.id}`).set('Authorization', `Bearer ${claimant.token}`).send({ description: 'Valid claim description here.' }).expect(400);

    const active = await approvedFoundReport(owner.token);
    await claim(claimant.token, active.id);
    await api().post(`/api/v1/claims/${active.id}`).set('Authorization', `Bearer ${claimant.token}`).send({ description: 'Another valid claim description.' }).expect(409);
  });

  it('lets owner list and approve claim, creates handover, notification, and audit records', async () => {
    const owner = await user();
    const claimant = await user();
    const item = await approvedFoundReport(owner.token);
    const created = await claim(claimant.token, item.id);

    const listed = await api().get(`/api/v1/claims/report/${item.id}`).set('Authorization', `Bearer ${owner.token}`).expect(200);
    expect(listed.body.items.some((entry: { id: string }) => entry.id === created.id)).toBe(true);
    await api().patch(`/api/v1/claims/${created.id}/approve`).set('Authorization', `Bearer ${owner.token}`).expect(200);

    expect((await prisma.claim.findUnique({ where: { id: created.id }, select: { status: true } }))?.status).toBe('APPROVED');
    expect(await prisma.handover.findUnique({ where: { claimId: created.id } })).not.toBeNull();
    expect(await prisma.notification.count({ where: { userId: claimant.id, type: 'CLAIM_APPROVED', data: { path: ['claimId'], equals: created.id } } })).toBeGreaterThan(0);
    expect(await prisma.auditLog.count({ where: { entityId: created.id, action: 'CLAIM_APPROVED' } })).toBeGreaterThan(0);
  });

  it('rejects non-owner decision and accepts owner rejection with reason', async () => {
    const owner = await user();
    const claimant = await user();
    const outsider = await user();
    const item = await approvedFoundReport(owner.token);
    const created = await claim(claimant.token, item.id);

    await api().patch(`/api/v1/claims/${created.id}/approve`).set('Authorization', `Bearer ${outsider.token}`).expect(404);
    await api().patch(`/api/v1/claims/${created.id}/reject`).set('Authorization', `Bearer ${owner.token}`).send({ reason: 'Proof does not match the item.' }).expect(200);
    expect((await prisma.claim.findUnique({ where: { id: created.id }, select: { status: true, rejectionReason: true } }))).toMatchObject({ status: 'REJECTED', rejectionReason: 'Proof does not match the item.' });
  });

  it('requires both handover parties, protects outsiders, and resolves report after both confirmations', async () => {
    const owner = await user();
    const claimant = await user();
    const outsider = await user();
    const item = await approvedFoundReport(owner.token);
    const created = await claim(claimant.token, item.id);
    await api().patch(`/api/v1/claims/${created.id}/approve`).set('Authorization', `Bearer ${owner.token}`).expect(200);

    const path = `/api/v1/claims/${created.id}/handover`;
    await api().get(path).set('Authorization', `Bearer ${outsider.token}`).expect(404);
    const first = await api().patch(`${path}/owner-confirmation`).set('Authorization', `Bearer ${owner.token}`).expect(200);
    expect(first.body.status).toBe('OWNER_CONFIRMED');
    expect((await prisma.report.findUnique({ where: { id: item.id }, select: { status: true } }))?.status).toBe('ACTIVE');
    await api().patch(`${path}/owner-confirmation`).set('Authorization', `Bearer ${owner.token}`).expect(200);
    await api().patch(`${path}/claimant-confirmation`).set('Authorization', `Bearer ${claimant.token}`).expect(200);

    expect((await prisma.report.findUnique({ where: { id: item.id }, select: { status: true } }))?.status).toBe('RESOLVED');
    expect((await prisma.handover.findUnique({ where: { claimId: created.id }, select: { status: true } }))?.status).toBe('COMPLETED');
  });

  it('handles concurrent owner and claimant confirmation consistently', async () => {
    const owner = await user();
    const claimant = await user();
    const item = await approvedFoundReport(owner.token);
    const created = await claim(claimant.token, item.id);
    await api().patch(`/api/v1/claims/${created.id}/approve`).set('Authorization', `Bearer ${owner.token}`).expect(200);
    const path = `/api/v1/claims/${created.id}/handover`;

    const [ownerResponse, claimantResponse] = await Promise.all([
      api().patch(`${path}/owner-confirmation`).set('Authorization', `Bearer ${owner.token}`),
      api().patch(`${path}/claimant-confirmation`).set('Authorization', `Bearer ${claimant.token}`),
    ]);
    expect([ownerResponse.status, claimantResponse.status].every((status) => status === 200)).toBe(true);
    expect((await prisma.handover.findUnique({ where: { claimId: created.id }, select: { status: true } }))?.status).toBe('COMPLETED');
    expect((await prisma.report.findUnique({ where: { id: item.id }, select: { status: true } }))?.status).toBe('RESOLVED');
  });
});
