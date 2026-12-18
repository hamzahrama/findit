import {
  BadRequestException,
  NotFoundException,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import type { Server, Socket } from 'socket.io';
import type { AccessPayload } from '../auth/jwt-auth.guard.js';
import { JoinClaimEventDto } from './dto/join-claim-event.dto.js';
import { SendClaimMessageEventDto } from './dto/send-claim-message-event.dto.js';
import { MessagesService } from './messages.service.js';
import { getAllowedOrigins } from '../security-config.js';

const allowedOrigins = getAllowedOrigins();
const claimRoom = (claimId: string) => `claim:${claimId}`;

@WebSocketGateway({
  cors: {
    origin: allowedOrigins,
    credentials: true,
  },
})
export class MessagesGateway implements OnGatewayInit {
  @WebSocketServer()
  private server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly messagesService: MessagesService,
  ) {}

  afterInit(server: Server) {
    server.use((client, next) => {
      void this.authenticate(client, next);
    });
  }

  private async authenticate(client: Socket, next: (error?: Error) => void) {
    const token = client.handshake.auth?.token;
    if (typeof token !== 'string' || !token) {
      next(new Error('Unauthorized'));
      return;
    }

    const secret = process.env.JWT_ACCESS_SECRET;
    if (!secret) {
      next(new Error('Authentication is not configured'));
      return;
    }

    let payload: AccessPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessPayload>(token, {
        secret,
        algorithms: ['HS256'],
      });
    } catch {
      next(new Error('Unauthorized'));
      return;
    }

    if (payload.typ !== 'access' || !isUUID(payload.sub)) {
      next(new Error('Unauthorized'));
      return;
    }

    client.data.userId = payload.sub;
    next();
  }

  @UsePipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      exceptionFactory: () => new WsException('Invalid conversation event'),
    }),
  )
  @SubscribeMessage('claim:join')
  async joinClaim(
    @ConnectedSocket() client: Socket,
    @MessageBody() event: JoinClaimEventDto,
  ) {
    try {
      await this.messagesService.assertConversationParticipant(
        client.data.userId,
        event.claimId,
      );
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw new WsException('Conversation not found');
      }
      throw error;
    }

    await client.join(claimRoom(event.claimId));
    return { claimId: event.claimId, joined: true };
  }

  @UsePipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      exceptionFactory: () => new WsException('Invalid message event'),
    }),
  )
  @SubscribeMessage('message:send')
  async sendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() event: SendClaimMessageEventDto,
  ) {
    if (!client.rooms.has(claimRoom(event.claimId))) {
      throw new WsException('Join the conversation before sending messages');
    }

    let message: Awaited<ReturnType<MessagesService['createMessage']>>;
    try {
      message = await this.messagesService.createMessage(
        client.data.userId,
        event.claimId,
        { content: event.content },
      );
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw new WsException('Conversation not found');
      }
      if (error instanceof BadRequestException) {
        throw new WsException(error.message);
      }
      throw error;
    }

    this.publishMessage(event.claimId, message);
    return message;
  }

  publishMessage(
    claimId: string,
    message: Awaited<ReturnType<MessagesService['createMessage']>>,
  ) {
    this.server.to(claimRoom(claimId)).emit('message:new', message);
  }
}
