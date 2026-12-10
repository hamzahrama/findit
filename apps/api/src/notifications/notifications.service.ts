import {
    BadRequestException,
    Injectable,
    Logger,
    NotFoundException,
} from '@nestjs/common';
import { NotificationType, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ListNotificationsDto } from './dto/list-notifications.dto.js';
import { NotificationsGateway } from './notifications.gateway.js';
import type {
    StoredNotification,
} from './notifications.types.js';

const notificationSelect = {
    id: true,
    userId: true,
    type: true,
    title: true,
    body: true,
    data: true,
    readAt: true,
    createdAt: true,
} satisfies Prisma.NotificationSelect;

@Injectable()
export class NotificationsService {
    private readonly logger = new Logger(NotificationsService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly gateway: NotificationsGateway,
    ) {}

    createInTransaction(
        transaction: Prisma.TransactionClient,
        input: {
            userId: string;
            type: NotificationType;
            title: string;
            body: string;
            data: Prisma.InputJsonValue;
        },
    ) {
        return transaction.notification.create({
            data: input,
            select: notificationSelect,
        });
    }

    publish(notification: StoredNotification) {
        const { userId, ...payload } = notification;
        try {
            this.gateway.publishToUser(userId, payload);
        } catch (error) {
            this.logger.error(
                `Failed to publish notification ${notification.id}`,
                error instanceof Error ? error.stack : String(error),
            );
        }
    }

    async findForUser(userId: string, query: ListNotificationsDto) {
        const limit = query.limit ?? 20;

        if (query.cursor) {
            const cursorNotification = await this.prisma.notification.findFirst({
                where: { id: query.cursor, userId },
                select: { id: true },
            });
            if (!cursorNotification) {
                throw new BadRequestException('Invalid notification cursor');
            }
        }

        const [notifications, unreadCount] = await Promise.all([
            this.prisma.notification.findMany({
                where: { userId },
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                take: limit + 1,
                ...(query.cursor
                    ? { cursor: { id: query.cursor }, skip: 1 }
                    : {}),
                select: notificationSelect,
            }),
            this.prisma.notification.count({
                where: { userId, readAt: null },
            }),
        ]);

        const hasMore = notifications.length > limit;
        if (hasMore) notifications.pop();

        return {
            items: notifications,
            nextCursor: hasMore
                ? notifications[notifications.length - 1]?.id ?? null
                : null,
            unreadCount,
        };
    }

    async findUnreadCount(userId: string) {
        const count = await this.prisma.notification.count({
            where: { userId, readAt: null },
        });
        return { count };
    }

    async markAsRead(userId: string, notificationId: string) {
        await this.prisma.notification.updateMany({
            where: { id: notificationId, userId, readAt: null },
            data: { readAt: new Date() },
        });

        const notification = await this.prisma.notification.findFirst({
            where: { id: notificationId, userId },
            select: notificationSelect,
        });
        if (!notification) {
            throw new NotFoundException('Notification not found');
        }

        return notification;
    }

    async markAllAsRead(userId: string) {
        return this.prisma.$transaction(async (transaction) => {
            const updated = await transaction.notification.updateMany({
                where: { userId, readAt: null },
                data: { readAt: new Date() },
            });
            const unreadCount = await transaction.notification.count({
                where: { userId, readAt: null },
            });

            return { updatedCount: updated.count, unreadCount };
        });
    }
}
