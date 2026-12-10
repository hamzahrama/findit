import {
    BadRequestException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { NotificationType } from '../generated/prisma/client.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateMessageDto } from './dto/create-message.dto.js';

type MessageClient = PrismaService | Prisma.TransactionClient;

interface ClaimParticipantRecord {
    claimantId: string;
    report: { userId: string };
}

@Injectable()
export class MessagesService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly notifications: NotificationsService,
    ) {}

    async assertConversationParticipant(userId: string, claimId: string) {
        await this.findParticipantClaim(this.prisma, userId, claimId);
    }

    private async findParticipantClaim(
        client: MessageClient,
        userId: string,
        claimId: string,
    ): Promise<ClaimParticipantRecord> {
        const claim = await client.claim.findUnique({
            where: { id: claimId },
            select: {
                claimantId: true,
                report: { select: { userId: true } },
            },
        });

        if (
            !claim ||
            (claim.claimantId !== userId && claim.report.userId !== userId)
        ) {
            throw new NotFoundException('Conversation not found');
        }

        return claim;
    }

    async findMessages(userId: string, claimId: string) {
        await this.findParticipantClaim(this.prisma, userId, claimId);

        return this.prisma.message.findMany({
            where: { claimId },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            select: {
                id: true,
                content: true,
                createdAt: true,
                sender: {
                    select: { id: true, name: true },
                },
            },
        });
    }

    async createMessage(
        userId: string,
        claimId: string,
        dto: CreateMessageDto,
    ) {
        const content = dto.content.trim();
        if (!content) {
            throw new BadRequestException('Message content must not be empty');
        }

        const result = await this.prisma.$transaction(async (transaction) => {
            const claim = await this.findParticipantClaim(
                transaction,
                userId,
                claimId,
            );
            const message = await transaction.message.create({
                data: {
                    claimId,
                    senderId: userId,
                    content,
                },
                select: {
                    id: true,
                    content: true,
                    createdAt: true,
                    sender: {
                        select: { id: true, name: true },
                    },
                },
            });

            const recipientId =
                claim.claimantId === userId
                    ? claim.report.userId
                    : claim.claimantId;
            const notification = await this.notifications.createInTransaction(
                transaction,
                {
                    userId: recipientId,
                    type: NotificationType.NEW_MESSAGE,
                    title: 'Pesan baru',
                    body: 'Anda menerima pesan baru dalam percakapan klaim.',
                    data: { claimId },
                },
            );

            return { message, notification };
        });

        this.notifications.publish(result.notification);
        return result.message;
    }
}
