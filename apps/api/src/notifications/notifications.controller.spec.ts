import { Test, type TestingModule } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';
const notificationId = '33333333-3333-4333-8333-333333333333';
const jwtSecret = 'notifications-controller-test-secret';

describe('NotificationsController authentication and ownership', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;
  const previousJwtSecret = process.env.JWT_ACCESS_SECRET;
  const notificationsService = {
    findForUser: vi.fn().mockResolvedValue({
      items: [],
      nextCursor: null,
      unreadCount: 0,
    }),
    findUnreadCount: vi.fn().mockResolvedValue({ count: 0 }),
    markAllAsRead: vi.fn().mockResolvedValue({
      updatedCount: 0,
      unreadCount: 0,
    }),
    markAsRead: vi.fn().mockResolvedValue({ id: notificationId }),
  };

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = jwtSecret;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [NotificationsController],
      providers: [
        JwtAuthGuard,
        { provide: NotificationsService, useValue: notificationsService },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    jwt = app.get(JwtService);
  });

  afterAll(async () => {
    await app.close();
    if (previousJwtSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = previousJwtSecret;
    }
  });

  async function accessToken() {
    return jwt.signAsync(
      { sub: userId, email: 'user@example.invalid', typ: 'access' },
      { secret: jwtSecret, algorithm: 'HS256', expiresIn: '15m' },
    );
  }

  it('requires an access JWT for every endpoint', async () => {
    await request(app.getHttpServer()).get('/notifications').expect(401);
    await request(app.getHttpServer())
      .get('/notifications/unread-count')
      .expect(401);
    await request(app.getHttpServer())
      .patch(`/notifications/${notificationId}/read`)
      .expect(401);
  });

  it('uses the JWT subject and ignores client-supplied ownership fields', async () => {
    const token = await accessToken();

    await request(app.getHttpServer())
      .get('/notifications')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(notificationsService.findForUser).toHaveBeenCalledWith(
      userId,
      expect.objectContaining({ limit: undefined }),
    );

    await request(app.getHttpServer())
      .get(`/notifications?userId=${otherUserId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(400);

    await request(app.getHttpServer())
      .patch('/notifications/read-all')
      .set('Authorization', `Bearer ${token}`)
      .send({ userId: otherUserId })
      .expect(200);
    expect(notificationsService.markAllAsRead).toHaveBeenCalledWith(userId);
  });

  it('passes only the JWT owner to mark-read operations', async () => {
    const token = await accessToken();

    await request(app.getHttpServer())
      .patch(`/notifications/${notificationId}/read`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(notificationsService.markAsRead).toHaveBeenCalledWith(
      userId,
      notificationId,
    );
  });
});
