import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { AdminGuard } from '../auth/admin.guard.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { AdminController } from './admin.controller.js';
import { AdminReportsService } from './admin-reports.service.js';

describe('AdminController authorization', () => {
  const testSecret = 'test-access-secret-for-admin-controller-tests';
  const previousSecret = process.env.JWT_ACCESS_SECRET;
  const findReports = vi.fn().mockResolvedValue({ items: [] });
  let app: INestApplication<App>;
  let jwt: JwtService;

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = testSecret;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [AdminController],
      providers: [
        JwtAuthGuard,
        AdminGuard,
        {
          provide: AdminReportsService,
          useValue: { findAll: findReports },
        },
        { provide: AuditLogService, useValue: {} },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    jwt = app.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = previousSecret;
    }
  });

  async function accessToken(role: 'USER' | 'ADMIN') {
    return jwt.signAsync(
      {
        sub: '11111111-1111-4111-8111-111111111111',
        email: 'user@example.invalid',
        role,
        typ: 'access',
      },
      {
        secret: testSecret,
        algorithm: 'HS256',
        expiresIn: '15m',
      },
    );
  }

  it('requires an authenticated administrator for protected routes', async () => {
    await request(app.getHttpServer()).get('/admin/reports').expect(401);

    const userToken = await accessToken('USER');
    await request(app.getHttpServer())
      .get('/admin/reports')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);
    expect(findReports).not.toHaveBeenCalled();

    const adminToken = await accessToken('ADMIN');
    await request(app.getHttpServer())
      .get('/admin/reports')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(findReports).toHaveBeenCalledTimes(1);
  });
});
