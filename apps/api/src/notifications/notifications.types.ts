import type { NotificationType, Prisma } from '../generated/prisma/client.js';

export interface NotificationEventPayload {
    id: string;
    type: NotificationType;
    title: string;
    body: string;
    data: Prisma.JsonValue | null;
    readAt: Date | null;
    createdAt: Date;
}

export interface StoredNotification extends NotificationEventPayload {
    userId: string;
}
