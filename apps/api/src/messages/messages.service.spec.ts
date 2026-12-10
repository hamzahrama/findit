import {
    BadRequestException,
    NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { MessagesService } from './messages.service.js';

describe('MessagesService', () => {
    const claimantId = '11111111-1111-4111-8111-111111111111';
    const ownerId = '22222222-2222-4222-8222-222222222222';
    const outsiderId = '33333333-3333-4333-8333-333333333333';
    const claimId = '44444444-4444-4444-8444-444444444444';
    const message = {
        id: '55555555-5555-4555-8555-555555555555',
        content: 'I can meet near the library.',
        createdAt: new Date('2026-12-08T10:00:00.000Z'),
        sender: { id: claimantId, name: 'Claimant' },
    };

    let service: MessagesService;
    let mockClaimFindUnique: ReturnType<typeof vi.fn>;
    let mockMessageFindMany: ReturnType<typeof vi.fn>;
    let mockMessageCreate: ReturnType<typeof vi.fn>;
    let mockCreateNotification: ReturnType<typeof vi.fn>;
    let mockPublishNotification: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        mockClaimFindUnique = vi.fn().mockResolvedValue({
            claimantId,
            report: { userId: ownerId },
        });
        mockMessageFindMany = vi.fn().mockResolvedValue([message]);
        mockMessageCreate = vi.fn().mockResolvedValue(message);
        mockCreateNotification = vi.fn().mockResolvedValue({
            id: '66666666-6666-4666-8666-666666666666',
            userId: ownerId,
        });
        mockPublishNotification = vi.fn();

        const transaction = {
            claim: { findUnique: mockClaimFindUnique },
            message: { create: mockMessageCreate },
        };
        const mockTransaction = vi.fn(
            (callback: (tx: typeof transaction) => Promise<unknown>) =>
                callback(transaction),
        );

        service = new MessagesService(
            {
                claim: { findUnique: mockClaimFindUnique },
                message: { findMany: mockMessageFindMany },
                $transaction: mockTransaction,
            } as unknown as PrismaService,
            {
                createInTransaction: mockCreateNotification,
                publish: mockPublishNotification,
            } as unknown as NotificationsService,
        );
    });

    it.each([
        ['claimant', claimantId],
        ['report owner', ownerId],
    ])('allows the %s to read messages', async (_role, userId) => {
        await expect(service.findMessages(userId, claimId)).resolves.toEqual([
            message,
        ]);
        expect(mockMessageFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { claimId },
                select: expect.objectContaining({
                    sender: { select: { id: true, name: true } },
                }),
            }),
        );
    });

    it('does not expose messages to a non-member', async () => {
        await expect(
            service.findMessages(outsiderId, claimId),
        ).rejects.toThrow(NotFoundException);
        expect(mockMessageFindMany).not.toHaveBeenCalled();
    });

    it('stores a message with the authenticated sender and trimmed content', async () => {
        await service.createMessage(claimantId, claimId, {
            content: '  I can meet near the library.  ',
        });

        expect(mockMessageCreate).toHaveBeenCalledWith(
            expect.objectContaining({
                data: {
                    claimId,
                    senderId: claimantId,
                    content: 'I can meet near the library.',
                },
            }),
        );
        expect(mockCreateNotification).toHaveBeenCalledWith(
            expect.any(Object),
            expect.objectContaining({
                userId: ownerId,
                type: 'NEW_MESSAGE',
                data: { claimId },
            }),
        );
        expect(mockPublishNotification).toHaveBeenCalledTimes(1);
    });

    it('notifies the claimant when the report owner sends a message', async () => {
        await service.createMessage(ownerId, claimId, {
            content: 'I found the item.',
        });

        expect(mockCreateNotification).toHaveBeenCalledWith(
            expect.any(Object),
            expect.objectContaining({
                userId: claimantId,
                type: 'NEW_MESSAGE',
                data: { claimId },
            }),
        );
    });

    it('does not allow a non-member to send a message', async () => {
        mockClaimFindUnique.mockResolvedValue({
            claimantId,
            report: { userId: ownerId },
        });

        await expect(
            service.createMessage(outsiderId, claimId, {
                content: 'Can you tell me more?',
            }),
        ).rejects.toThrow(NotFoundException);
        expect(mockMessageCreate).not.toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalled();
    });

    it('rejects whitespace-only message content', async () => {
        await expect(
            service.createMessage(claimantId, claimId, { content: '   ' }),
        ).rejects.toThrow(BadRequestException);
        expect(mockMessageCreate).not.toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalled();
    });

    it('does not return sender email or phone fields', async () => {
        const result = await service.findMessages(claimantId, claimId);

        expect(result[0].sender).not.toHaveProperty('email');
        expect(result[0].sender).not.toHaveProperty('phone');
    });
});
