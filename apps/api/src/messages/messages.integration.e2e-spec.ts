import 'dotenv/config';
import { NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsGateway } from '../notifications/notifications.gateway.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { MessagesService } from './messages.service.js';

describe('MessagesService PostgreSQL integration', () => {
    const ownerId = randomUUID();
    const claimantId = randomUUID();
    const outsiderId = randomUUID();
    const reportId = randomUUID();
    const claimId = randomUUID();

    let prisma: PrismaService;
    let service: MessagesService;
    let publishToUser: ReturnType<typeof vi.fn>;

    async function cleanupFixtures() {
        await prisma.$transaction(async (transaction) => {
            await transaction.message.deleteMany({ where: { claimId } });
            await transaction.claim.deleteMany({ where: { id: claimId } });
            await transaction.report.deleteMany({
                where: { id: reportId, userId: ownerId },
            });
            await transaction.user.deleteMany({
                where: { id: { in: [ownerId, claimantId, outsiderId] } },
            });
        });
    }

    beforeAll(async () => {
        prisma = new PrismaService();
        await prisma.$connect();
        publishToUser = vi.fn();
        const notifications = new NotificationsService(
            prisma,
            { publishToUser } as unknown as NotificationsGateway,
        );
        service = new MessagesService(prisma, notifications);

        try {
            await prisma.user.createMany({
                data: [
                    {
                        id: ownerId,
                        name: 'Message integration owner',
                        email: `message-owner-${ownerId}@example.invalid`,
                        passwordHash: 'integration-test-only',
                    },
                    {
                        id: claimantId,
                        name: 'Message integration claimant',
                        email: `message-claimant-${claimantId}@example.invalid`,
                        passwordHash: 'integration-test-only',
                    },
                    {
                        id: outsiderId,
                        name: 'Message integration outsider',
                        email: `message-outsider-${outsiderId}@example.invalid`,
                        passwordHash: 'integration-test-only',
                    },
                ],
            });
            await prisma.report.create({
                data: {
                    id: reportId,
                    userId: ownerId,
                    type: 'FOUND',
                    title: 'Integration message report',
                    description: 'Report fixture for messaging integration.',
                    category: 'Lainnya',
                    location: 'Integration test fixture',
                    eventDate: new Date('2026-12-08T00:00:00.000Z'),
                },
            });
            await prisma.claim.create({
                data: {
                    id: claimId,
                    reportId,
                    claimantId,
                    description: 'A unique mark proves ownership.',
                },
            });
        } catch (error) {
            await cleanupFixtures();
            throw error;
        }
    });

    afterAll(async () => {
        try {
            await cleanupFixtures();
            expect(await prisma.message.count({ where: { claimId } })).toBe(0);
            expect(await prisma.claim.count({ where: { id: claimId } })).toBe(0);
            expect(await prisma.report.count({ where: { id: reportId } })).toBe(0);
            expect(
                await prisma.user.count({
                    where: { id: { in: [ownerId, claimantId, outsiderId] } },
                }),
            ).toBe(0);
            expect(
                await prisma.notification.count({
                    where: { userId: { in: [ownerId, claimantId, outsiderId] } },
                }),
            ).toBe(0);
        } finally {
            await prisma.$disconnect();
        }
    });

    it('persists messages and allows both claim members to reopen the conversation', async () => {
        const sent = await service.createMessage(claimantId, claimId, {
            content: '  I can meet near the library.  ',
        });

        expect(sent.content).toBe('I can meet near the library.');
        expect(sent.sender).toEqual({
            id: claimantId,
            name: 'Message integration claimant',
        });

        const claimantMessages = await service.findMessages(claimantId, claimId);
        const ownerMessages = await service.findMessages(ownerId, claimId);

        expect(claimantMessages).toHaveLength(1);
        expect(ownerMessages).toEqual(claimantMessages);
        expect(claimantMessages[0].id).toBe(sent.id);
        expect(claimantMessages[0]).not.toHaveProperty('email');
        expect(claimantMessages[0].sender).not.toHaveProperty('email');
        expect(
            await prisma.notification.count({
                where: {
                    userId: ownerId,
                    type: 'NEW_MESSAGE',
                    data: { path: ['claimId'], equals: claimId },
                },
            }),
        ).toBe(1);
        expect(
            await prisma.notification.count({
                where: {
                    userId: claimantId,
                    type: 'NEW_MESSAGE',
                    data: { path: ['claimId'], equals: claimId },
                },
            }),
        ).toBe(0);
        expect(publishToUser).toHaveBeenCalledTimes(1);
        expect(publishToUser).toHaveBeenCalledWith(
            ownerId,
            expect.objectContaining({ type: 'NEW_MESSAGE' }),
        );
    });

    it('denies list and send access to users outside the claim', async () => {
        await expect(
            service.findMessages(outsiderId, claimId),
        ).rejects.toThrow(NotFoundException);

        await expect(
            service.createMessage(outsiderId, claimId, {
                content: 'I should not be able to send this.',
            }),
        ).rejects.toThrow(NotFoundException);

        expect(await prisma.message.count({ where: { claimId } })).toBe(1);
        expect(await prisma.notification.count({ where: { data: { path: ['claimId'], equals: claimId } } })).toBe(1);
    });

    it('persists concurrent messages without overwriting either message', async () => {
        const [first, second] = await Promise.all([
            service.createMessage(claimantId, claimId, {
                content: 'First concurrent message.',
            }),
            service.createMessage(ownerId, claimId, {
                content: 'Second concurrent message.',
            }),
        ]);

        const messages = await service.findMessages(claimantId, claimId);
        expect(messages.map((item) => item.id)).toEqual(
            expect.arrayContaining([first.id, second.id]),
        );
        expect(messages).toHaveLength(3);
        expect(
            await prisma.notification.count({
                where: {
                    type: 'NEW_MESSAGE',
                    data: { path: ['claimId'], equals: claimId },
                },
            }),
        ).toBe(3);
    });
});
