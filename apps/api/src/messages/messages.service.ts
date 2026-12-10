import {
    BadRequestException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateMessageDto } from './dto/create-message.dto.js';

type MessageClient = PrismaService | Prisma.TransactionClient;

interface ClaimParticipantRecord {
    claimantId: string;
    report: { userId: string };
}

@Injectable()
export class MessagesService {
    constructor(private readonly prisma: PrismaService) {}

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

        return this.prisma.$transaction(async (transaction) => {
            await this.findParticipantClaim(transaction, userId, claimId);

            return transaction.message.create({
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
        });
    }
}
