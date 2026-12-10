import { Test, type TestingModule } from '@nestjs/testing';
import { NotFoundException, type INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MessagesGateway } from './messages.gateway.js';
import { MessagesService } from './messages.service.js';

const claimId = '44444444-4444-4444-8444-444444444444';
const claimantId = '11111111-1111-4111-8111-111111111111';
const ownerId = '22222222-2222-4222-8222-222222222222';
const outsiderId = '33333333-3333-4333-8333-333333333333';
const jwtSecret = 'messages-gateway-test-secret';

describe('MessagesGateway authorization and delivery', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let claimantSocket: Socket;
  let ownerSocket: Socket;
  let outsiderSocket: Socket;
  const previousJwtSecret = process.env.JWT_ACCESS_SECRET;
  let messageSequence = 0;
  let service: {
    assertConversationParticipant: ReturnType<typeof vi.fn>;
    createMessage: ReturnType<typeof vi.fn>;
  };

  async function tokenFor(userId: string, typ: string = 'access') {
    return jwt.signAsync(
      { sub: userId, typ, role: 'USER' },
      { secret: jwtSecret, algorithm: 'HS256', expiresIn: '15m' },
    );
  }

  async function connect(token?: string, userId?: string): Promise<Socket> {
    const socket = io(
      `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`,
      {
        autoConnect: false,
        forceNew: true,
        transports: ['websocket'],
        auth: { token, userId },
      },
    );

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
    service = {
      assertConversationParticipant: vi.fn(
        async (userId: string, id: string) => {
          if (id !== claimId || (userId !== claimantId && userId !== ownerId)) {
            throw new NotFoundException('Conversation not found');
          }
        },
      ),
      createMessage: vi.fn(
        async (userId: string, id: string, input: { content: string }) => ({
          id: `55555555-5555-4555-8555-${String(++messageSequence).padStart(12, '0')}`,
          content: input.content.trim(),
          createdAt: new Date('2026-12-10T00:00:00.000Z'),
          sender: {
            id: userId,
            name: userId === claimantId ? 'Claimant' : 'Owner',
          },
          claimId: id,
        }),
      ),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      providers: [
        MessagesGateway,
        { provide: MessagesService, useValue: service },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.listen(0, '127.0.0.1');
    jwt = app.get(JwtService);

    claimantSocket = await connect(await tokenFor(claimantId), outsiderId);
    ownerSocket = await connect(await tokenFor(ownerId));
    outsiderSocket = await connect(await tokenFor(outsiderId));
  });

  afterAll(async () => {
    claimantSocket?.disconnect();
    ownerSocket?.disconnect();
    outsiderSocket?.disconnect();
    await app?.close();
    if (previousJwtSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = previousJwtSecret;
    }
  });

  it('rejects unauthenticated and non-access-token connections', async () => {
    await expect(connect()).rejects.toMatchObject({
      message: 'Unauthorized',
    });
    await expect(
      connect(await tokenFor(claimantId, 'refresh')),
    ).rejects.toMatchObject({
      message: 'Unauthorized',
    });
  });

  it('only lets claim members join and takes identity from the JWT', async () => {
    const join = (socket: Socket, id = claimId) =>
      new Promise<{ claimId: string; joined: boolean }>((resolve, reject) => {
        socket
          .timeout(2_000)
          .emit(
            'claim:join',
            { claimId: id },
            (
              error: Error | null,
              response: { claimId: string; joined: boolean },
            ) => {
              if (error) reject(error);
              else resolve(response);
            },
          );
      });

    await expect(join(claimantSocket)).resolves.toEqual({
      claimId,
      joined: true,
    });
    await expect(join(ownerSocket)).resolves.toEqual({
      claimId,
      joined: true,
    });
    const deniedJoin = new Promise((resolve) =>
      outsiderSocket.once('exception', resolve),
    );
    outsiderSocket.emit('claim:join', { claimId });
    await deniedJoin;
    expect(service.assertConversationParticipant).toHaveBeenCalledWith(
      claimantId,
      claimId,
    );
    expect(service.assertConversationParticipant).toHaveBeenCalledWith(
      outsiderId,
      claimId,
    );
  });

  it('rejects malformed or cross-conversation events without storing or broadcasting', async () => {
    const exception = new Promise((resolve) =>
      outsiderSocket.once('exception', resolve),
    );
    outsiderSocket.emit('claim:join', {
      claimId: 'not-a-uuid',
      userId: claimantId,
    });
    await exception;

    expect(service.createMessage).not.toHaveBeenCalled();

    const invalidMessage = new Promise((resolve) =>
      claimantSocket.once('exception', resolve),
    );
    claimantSocket.emit('message:send', { claimId, content: '' });
    await invalidMessage;
    expect(service.createMessage).not.toHaveBeenCalled();

    const crossConversationSend = new Promise((resolve) =>
      claimantSocket.once('exception', resolve),
    );
    claimantSocket.emit('message:send', {
      claimId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      content: 'hello',
    });
    await crossConversationSend;
    expect(service.createMessage).not.toHaveBeenCalled();
  });

  it('persists through the shared service and emits only to joined members', async () => {
    const claimantReceived = new Promise((resolve) =>
      claimantSocket.once('message:new', resolve),
    );
    const ownerReceived = new Promise((resolve) =>
      ownerSocket.once('message:new', resolve),
    );
    const outsiderListener = vi.fn();
    outsiderSocket.on('message:new', outsiderListener);
    const ack = new Promise((resolve, reject) => {
      claimantSocket
        .timeout(2_000)
        .emit(
          'message:send',
          { claimId, content: '  Meet near the library.  ' },
          (error: Error | null, message: { id: string; content: string }) => {
            if (error) reject(error);
            else resolve(message);
          },
        );
    });

    await expect(ack).resolves.toMatchObject({
      id: '55555555-5555-4555-8555-000000000001',
      content: 'Meet near the library.',
    });
    await expect(claimantReceived).resolves.toMatchObject({
      content: 'Meet near the library.',
      sender: { id: claimantId },
    });
    await expect(ownerReceived).resolves.toMatchObject({
      content: 'Meet near the library.',
      sender: { id: claimantId },
    });
    expect(service.createMessage).toHaveBeenCalledWith(claimantId, claimId, {
      content: '  Meet near the library.  ',
    });

    const ownerSent = new Promise((resolve) =>
      ownerSocket.once('message:new', resolve),
    );
    const claimantReceivedReply = new Promise((resolve) =>
      claimantSocket.once('message:new', resolve),
    );
    const replyAck = new Promise((resolve, reject) => {
      ownerSocket
        .timeout(2_000)
        .emit(
          'message:send',
          { claimId, content: 'I will be there at noon.' },
          (error: Error | null, message: { id: string; content: string }) => {
            if (error) reject(error);
            else resolve(message);
          },
        );
    });

    await expect(replyAck).resolves.toMatchObject({
      id: '55555555-5555-4555-8555-000000000002',
      content: 'I will be there at noon.',
      sender: { id: ownerId },
    });
    await expect(ownerSent).resolves.toMatchObject({
      content: 'I will be there at noon.',
      sender: { id: ownerId },
    });
    await expect(claimantReceivedReply).resolves.toMatchObject({
      content: 'I will be there at noon.',
      sender: { id: ownerId },
    });
    expect(service.createMessage).toHaveBeenNthCalledWith(
      2,
      ownerId,
      claimId,
      { content: 'I will be there at noon.' },
    );

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(outsiderListener).not.toHaveBeenCalled();
  });
});
