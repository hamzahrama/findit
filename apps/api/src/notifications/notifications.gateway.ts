import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
    OnGatewayInit,
    WebSocketGateway,
    WebSocketServer,
} from '@nestjs/websockets';
import { isUUID } from 'class-validator';
import type { Namespace, Socket } from 'socket.io';
import type { AccessPayload } from '../auth/jwt-auth.guard.js';
import type { NotificationEventPayload } from './notifications.types.js';
import { getAllowedOrigins } from '../security-config.js';

const userRoom = (userId: string) => `user:${userId}`;
const allowedOrigins = getAllowedOrigins();

@Injectable()
@WebSocketGateway({
    namespace: '/notifications',
    cors: {
        origin: allowedOrigins,
        credentials: true,
    },
})
export class NotificationsGateway implements OnGatewayInit {
    @WebSocketServer()
    private namespace!: Namespace;

    constructor(private readonly jwt: JwtService) {}

    afterInit(namespace: Namespace) {
        namespace.use((client, next) => {
            void this.authenticate(client, next);
        });
    }

    private async authenticate(
        client: Socket,
        next: (error?: Error) => void,
    ) {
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
        await client.join(userRoom(payload.sub));
        next();
    }

    publishToUser(userId: string, notification: NotificationEventPayload) {
        this.namespace.to(userRoom(userId)).emit('notification:new', notification);
    }
}
