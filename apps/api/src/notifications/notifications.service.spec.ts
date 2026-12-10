import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { NotificationType } from '../generated/prisma/client.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsGateway } from './notifications.gateway.js';
import { NotificationsService } from './notifications.service.js';

const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';
const notificationId = '33333333-3333-4333-8333-333333333333';
const notification = {
  id: notificationId,
  userId,
  type: NotificationType.NEW_CLAIM,
  title: 'Klaim baru',
  body: 'Ada pengguna yang mengajukan klaim pada laporan Anda.',
  data: { claimId: '44444444-4444-4444-8444-444444444444' },
  readAt: null,
  createdAt: new Date('2026-12-10T00:00:00.000Z'),
};

describe('NotificationsService', () => {
  let service: NotificationsService;
  let prisma: {
    notification: {
      count: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      findMany: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
    $transaction: ReturnType<typeof vi.fn>;
  };
  let transaction: {
    notification: {
      count: ReturnType<typeof vi.fn>;
      updateMany: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
  };
  let gateway: { publishToUser: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    const txNotificationUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const txNotificationCount = vi.fn().mockResolvedValue(0);
    const txNotificationCreate = vi.fn().mockResolvedValue(notification);
    transaction = {
      notification: {
        count: txNotificationCount,
        updateMany: txNotificationUpdateMany,
        create: txNotificationCreate,
      },
    };
    prisma = {
      notification: {
        count: vi.fn().mockResolvedValue(1),
        findFirst: vi.fn().mockResolvedValue(notification),
        findMany: vi.fn().mockResolvedValue([notification]),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn(),
      },
      $transaction: vi.fn(
        (callback: (tx: typeof transaction) => Promise<unknown>) =>
          callback(transaction),
      ),
    };
    gateway = { publishToUser: vi.fn() };
    service = new NotificationsService(
      prisma as unknown as PrismaService,
      gateway as unknown as NotificationsGateway,
    );
  });

  it('creates notification records through the caller transaction', async () => {
    await service.createInTransaction(transaction as never, {
      userId,
      type: NotificationType.NEW_CLAIM,
      title: notification.title,
      body: notification.body,
      data: notification.data,
    });

    expect(transaction.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId, type: 'NEW_CLAIM' }),
        select: expect.objectContaining({
          id: true,
          userId: true,
          readAt: true,
        }),
      }),
    );
  });

  it('returns a user-scoped page and authoritative unread count', async () => {
    const second = { ...notification, id: '55555555-5555-4555-8555-555555555555' };
    const third = { ...notification, id: '66666666-6666-4666-8666-666666666666' };
    prisma.notification.findMany.mockResolvedValue([
      notification,
      second,
      third,
    ]);

    const result = await service.findForUser(userId, { limit: 2 });

    expect(result).toEqual({
      items: [notification, second],
      nextCursor: second.id,
      unreadCount: 1,
    });
    expect(prisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId },
        take: 3,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
    expect(prisma.notification.count).toHaveBeenCalledWith({
      where: { userId, readAt: null },
    });
  });

  it('rejects a cursor belonging to another user', async () => {
    prisma.notification.findFirst.mockResolvedValue(null);

    await expect(
      service.findForUser(userId, { cursor: notificationId }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.notification.findMany).not.toHaveBeenCalled();
  });

  it('marks a notification read idempotently and scopes it to its owner', async () => {
    await expect(
      service.markAsRead(userId, notificationId),
    ).resolves.toEqual(notification);
    expect(prisma.notification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: notificationId, userId, readAt: null },
      }),
    );

    prisma.notification.findFirst.mockResolvedValue(null);
    await expect(
      service.markAsRead(otherUserId, notificationId),
    ).rejects.toThrow(NotFoundException);
  });

  it('marks all unread notifications in one transaction and recounts', async () => {
    await expect(service.markAllAsRead(userId)).resolves.toEqual({
      updatedCount: 1,
      unreadCount: 0,
    });
    expect(transaction.notification.updateMany).toHaveBeenCalledWith({
      where: { userId, readAt: null },
      data: { readAt: expect.any(Date) },
    });
    expect(transaction.notification.count).toHaveBeenCalledWith({
      where: { userId, readAt: null },
    });
  });

  it('sends only the public notification payload to the recipient room', () => {
    service.publish(notification);

    expect(gateway.publishToUser).toHaveBeenCalledWith(userId, {
      id: notification.id,
      type: notification.type,
      title: notification.title,
      body: notification.body,
      data: notification.data,
      readAt: notification.readAt,
      createdAt: notification.createdAt,
    });
  });
});
