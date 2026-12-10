import { Test, type TestingModule } from '@nestjs/testing';
import { NotFoundException, type INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MessagesGateway } from '../messages/messages.gateway.js';
import { MessagesService } from '../messages/messages.service.js';
import { NotificationType } from '../generated/prisma/client.js';
import { NotificationsGateway } from './notifications.gateway.js';

const recipientId = '11111111-1111-4111-8111-111111111111';
const secondUserId = '22222222-2222-4222-8222-222222222222';
const claimId = '33333333-3333-4333-8333-333333333333';
const jwtSecret = 'notifications-gateway-test-secret';
const notification = {
  id: '44444444-4444-4444-8444-444444444444',
  type: NotificationType.NEW_MESSAGE,
  title: 'Pesan baru',
  body: 'Anda menerima pesan baru dalam percakapan klaim.',
  data: { claimId },
  readAt: null,
  createdAt: new Date('2026-12-10T00:00:00.000Z'),
};

describe('NotificationsGateway authenticated delivery', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let notificationsGateway: NotificationsGateway;
  let recipientSocket: Socket;
  let secondUserSocket: Socket;
  let messagesSocket: Socket;
  const previousJwtSecret = process.env.JWT_ACCESS_SECRET;
  const messagesService = {
    assertConversationParticipant: vi.fn(async (userId: string) => {
      if (userId !== recipientId) {
        throw new NotFoundException('Conversation not found');
      }
    }),
    createMessage: vi.fn(),
  };

  async function accessToken(userId: string) {
    return jwt.signAsync(
      { sub: userId, email: `${userId}@example.invalid`, typ: 'access' },
      { secret: jwtSecret, algorithm: 'HS256', expiresIn: '15m' },
    );
  }

  async function connect(url: string, token?: string) {
    const socket = io(url, {
      autoConnect: false,
      forceNew: true,
      transports: ['websocket'],
      auth: { token },
    });

    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', (error) => {
        socket.disconnect();
        reject(error);
      });
      socket.connect();
    });
    return socket;
  }

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = jwtSecret;
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      providers: [
        MessagesGateway,
        NotificationsGateway,
        { provide: MessagesService, useValue: messagesService },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.listen(0, '127.0.0.1');
    jwt = app.get(JwtService);
    notificationsGateway = app.get(NotificationsGateway);

    const address = app.getHttpServer().address() as { port: number };
    const baseUrl = `http://127.0.0.1:${address.port}`;
    recipientSocket = await connect(
      `${baseUrl}/notifications`,
      await accessToken(recipientId),
    );
    secondUserSocket = await connect(
      `${baseUrl}/notifications`,
      await accessToken(secondUserId),
    );
    messagesSocket = await connect(baseUrl, await accessToken(recipientId));
  });

  afterAll(async () => {
    recipientSocket?.disconnect();
    secondUserSocket?.disconnect();
    messagesSocket?.disconnect();
    await app?.close();
    if (previousJwtSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = previousJwtSecret;
    }
  });

  it('rejects unauthenticated notification sockets', async () => {
    const address = app.getHttpServer().address() as { port: number };
    await expect(
      connect(`http://127.0.0.1:${address.port}/notifications`),
    ).rejects.toMatchObject({ message: 'Unauthorized' });
  });

  it('routes notification events only to the JWT recipient and preserves chat gateway', async () => {
    const recipientEvent = new Promise((resolve) =>
      recipientSocket.once('notification:new', resolve),
    );
    const otherUserEvent = vi.fn();
    secondUserSocket.on('notification:new', otherUserEvent);

    notificationsGateway.publishToUser(recipientId, notification);
    await expect(recipientEvent).resolves.toEqual({
      ...notification,
      createdAt: notification.createdAt.toISOString(),
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(otherUserEvent).not.toHaveBeenCalled();

    const joined = new Promise<{ claimId: string; joined: boolean }>(
      (resolve, reject) => {
        messagesSocket.timeout(2_000).emit(
          'claim:join',
          { claimId },
          (
            error: Error | null,
            result: { claimId: string; joined: boolean },
          ) => {
            if (error) reject(error);
            else resolve(result);
          },
        );
      },
    );
    await expect(joined).resolves.toEqual({ claimId, joined: true });
  });
});
