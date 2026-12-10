import { Test, type TestingModule } from '@nestjs/testing';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { StorageService } from '../storage/storage.service.js';

describe('ReportsController security', () => {
  const testSecret = 'test-access-secret-for-report-controller-tests';
  const userId = '11111111-1111-4111-8111-111111111111';
  const previousSecret = process.env.JWT_ACCESS_SECRET;
  const createSignedUploadUrl = vi.fn().mockResolvedValue({
    signedUrl: 'https://storage.example.invalid/upload',
  });
  let app: INestApplication<App>;
  let jwt: JwtService;

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = testSecret;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [ReportsController],
      providers: [
        JwtAuthGuard,
        {
          provide: ReportsService,
          useValue: {
            findMine: vi.fn().mockResolvedValue({ items: [] }),
            findAll: vi.fn().mockResolvedValue({ items: [], meta: {} }),
          },
        },
        {
          provide: StorageService,
          useValue: { createSignedUploadUrl },
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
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

  async function accessToken() {
    return jwt.signAsync(
      {
        sub: userId,
        email: 'user@example.invalid',
        role: 'USER',
        typ: 'access',
      },
      {
        secret: testSecret,
        algorithm: 'HS256',
        expiresIn: '15m',
      },
    );
  }

  it('protects owner-only report routes while leaving public reports readable', async () => {
    await request(app.getHttpServer()).get('/reports/my').expect(401);
    await request(app.getHttpServer())
      .post('/reports/upload-url')
      .send({
        fileName: 'photo.jpg',
        mimeType: 'image/jpeg',
        fileSize: 1024,
      })
      .expect(401);
    await request(app.getHttpServer()).get('/reports').expect(200);
  });

  it('validates upload types and rejects client-supplied ownership', async () => {
    const token = await accessToken();

    await request(app.getHttpServer())
      .post('/reports/upload-url')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fileName: 'document.pdf',
        mimeType: 'application/pdf',
        fileSize: 1024,
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/reports/upload-url')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fileName: 'photo.jpg',
        mimeType: 'image/jpeg',
        fileSize: 1024,
        userId: '22222222-2222-4222-8222-222222222222',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/reports/upload-url')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fileName: 'photo.jpg',
        mimeType: 'image/jpeg',
        fileSize: 1024,
      })
      .expect(201);
    expect(createSignedUploadUrl).toHaveBeenCalledWith(
      userId,
      'photo.jpg',
      'image/jpeg',
      1024,
    );
    expect(createSignedUploadUrl).toHaveBeenCalledTimes(1);
  });
});
