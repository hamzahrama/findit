import 'dotenv/config';
import {
    BadRequestException,
    ConflictException,
    NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ClaimsService } from './claims.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsGateway } from '../notifications/notifications.gateway.js';
import { NotificationsService } from '../notifications/notifications.service.js';

describe('ClaimsService PostgreSQL integration', () => {
    const ownerId = randomUUID();
    const claimantId = randomUUID();
    const secondClaimantId = randomUUID();
    const outsiderId = randomUUID();
    const reportIds = {
        active: randomUUID(),
        pendingModeration: randomUUID(),
        closed: randomUUID(),
        deleted: randomUUID(),
        duplicate: randomUUID(),
        concurrentClose: randomUUID(),
        detail: randomUUID(),
        decision: randomUUID(),
        concurrentDecision: randomUUID(),
        rejected: randomUUID(),
        list: randomUUID(),
    };
    const userIds = [ownerId, claimantId, secondClaimantId, outsiderId];

    let prisma: PrismaService;
    let claimsService: ClaimsService;
    let publishToUser: ReturnType<typeof vi.fn>;

    async function createReport(
        id: string,
        status: 'ACTIVE' | 'CLOSED' = 'ACTIVE',
        deletedAt: Date | null = null,
        moderationStatus: 'PENDING' | 'APPROVED' | 'REJECTED' = 'APPROVED',
    ) {
        await prisma.report.create({
            data: {
                id,
                userId: ownerId,
                type: 'FOUND',
                title: `Integration report ${id}`,
                description: 'Report created for isolated integration testing.',
                category: 'Lainnya',
                location: 'Integration test fixture',
                eventDate: new Date('2026-12-01T00:00:00.000Z'),
                status,
                moderationStatus,
                deletedAt,
            },
        });
    }

    async function createClaim(reportId: string, userId: string) {
        return prisma.claim.create({
            data: {
                reportId,
                claimantId: userId,
                description: 'A private mark on the item proves ownership.',
            },
        });
    }

    async function cleanupFixtures() {
        await prisma.$transaction(async (transaction) => {
            await transaction.claim.deleteMany({
                where: { reportId: { in: Object.values(reportIds) } },
            });
            await transaction.report.deleteMany({
                where: {
                    id: { in: Object.values(reportIds) },
                    userId: ownerId,
                },
            });
            await transaction.user.deleteMany({
                where: { id: { in: userIds } },
            });
        });
    }

    beforeAll(async () => {
        prisma = new PrismaService();
        await prisma.$connect();
        publishToUser = vi.fn();
        const notifications = new NotificationsService(prisma, {
            publishToUser,
        } as unknown as NotificationsGateway);
        claimsService = new ClaimsService(prisma, notifications);

        try {
            await prisma.$transaction(async (transaction) => {
                await transaction.user.createMany({
                    data: [
                        {
                            id: ownerId,
                            name: 'Claims integration owner',
                            email: `claims-owner-${ownerId}@example.invalid`,
                            passwordHash: 'integration-test-only',
                        },
                        {
                            id: claimantId,
                            name: 'Claims integration claimant',
                            email: `claims-claimant-${claimantId}@example.invalid`,
                            passwordHash: 'integration-test-only',
                        },
                        {
                            id: secondClaimantId,
                            name: 'Claims integration second claimant',
                            email: `claims-claimant-${secondClaimantId}@example.invalid`,
                            passwordHash: 'integration-test-only',
                        },
                        {
                            id: outsiderId,
                            name: 'Claims integration outsider',
                            email: `claims-outsider-${outsiderId}@example.invalid`,
                            passwordHash: 'integration-test-only',
                        },
                    ],
                });
            });

            await createReport(reportIds.active);
            await createReport(
                reportIds.pendingModeration,
                'ACTIVE',
                null,
                'PENDING',
            );
            await createReport(reportIds.closed, 'CLOSED');
            await createReport(reportIds.deleted, 'ACTIVE', new Date());
            await createReport(reportIds.duplicate);
            await createReport(reportIds.concurrentClose);
            await createReport(reportIds.detail);
            await createReport(reportIds.decision);
            await createReport(reportIds.concurrentDecision);
            await createReport(reportIds.rejected);
            await createReport(reportIds.list);
        } catch (error) {
            await cleanupFixtures();
            throw error;
        }
    });

    afterAll(async () => {
        try {
            await cleanupFixtures();
            expect(
                await prisma.report.count({
                    where: { id: { in: Object.values(reportIds) } },
                }),
            ).toBe(0);
            expect(
                await prisma.claim.count({
                    where: { reportId: { in: Object.values(reportIds) } },
                }),
            ).toBe(0);
            expect(
                await prisma.user.count({
                    where: { id: { in: userIds } },
                }),
            ).toBe(0);
        } finally {
            await prisma.$disconnect();
        }
    });

    it('creates a claim for an active found report', async () => {
        const claim = await claimsService.create(claimantId, reportIds.active, {
            description: 'I can identify a unique mark on this item.',
        });

        expect(claim.reportId).toBe(reportIds.active);
        expect(claim.claimantId).toBe(claimantId);
        expect(claim.status).toBe('PENDING');

        const count = await prisma.claim.count({
            where: { reportId: reportIds.active, claimantId },
        });
        expect(count).toBe(1);
        expect(
            await prisma.notification.count({
                where: {
                    userId: ownerId,
                    type: 'NEW_CLAIM',
                    data: { path: ['claimId'], equals: claim.id },
                },
            }),
        ).toBe(1);
        expect(
            await prisma.notification.count({
                where: {
                    userId: claimantId,
                    type: 'NEW_CLAIM',
                    data: { path: ['claimId'], equals: claim.id },
                },
            }),
        ).toBe(0);
        expect(publishToUser).toHaveBeenCalledWith(
            ownerId,
            expect.objectContaining({ type: 'NEW_CLAIM' }),
        );
    });

    it('does not create claims or notifications for a report awaiting moderation', async () => {
        await expect(
            claimsService.create(claimantId, reportIds.pendingModeration, {
                description: 'I can identify a unique mark on this item.',
            }),
        ).rejects.toThrow(NotFoundException);

        expect(
            await prisma.claim.count({
                where: {
                    reportId: reportIds.pendingModeration,
                    claimantId,
                },
            }),
        ).toBe(0);
    });

    it('rejects a claim for a closed report', async () => {
        await expect(
            claimsService.create(claimantId, reportIds.closed, {
                description: 'I can identify a unique mark on this item.',
            }),
        ).rejects.toThrow(BadRequestException);

        expect(
            await prisma.claim.count({
                where: { reportId: reportIds.closed },
            }),
        ).toBe(0);
    });

    it('rejects a claim for a soft-deleted report', async () => {
        await expect(
            claimsService.create(claimantId, reportIds.deleted, {
                description: 'I can identify a unique mark on this item.',
            }),
        ).rejects.toThrow(NotFoundException);

        expect(
            await prisma.claim.count({
                where: { reportId: reportIds.deleted },
            }),
        ).toBe(0);
    });

    it('does not create duplicate claims from simultaneous requests', async () => {
        const results = await Promise.allSettled([
            claimsService.create(claimantId, reportIds.duplicate, {
                description: 'I can identify a unique mark on this item.',
            }),
            claimsService.create(claimantId, reportIds.duplicate, {
                description: 'I can identify a unique mark on this item.',
            }),
        ]);

        expect(
            results.filter((result) => result.status === 'fulfilled'),
        ).toHaveLength(1);
        const rejected = results.find(
            (result): result is PromiseRejectedResult =>
                result.status === 'rejected',
        );
        expect(rejected?.reason).toBeInstanceOf(ConflictException);
        expect(
            await prisma.claim.count({
                where: { reportId: reportIds.duplicate, claimantId },
            }),
        ).toBe(1);
    });

    it('allows only the claimant and report owner to read private claim evidence', async () => {
        const claim = await createClaim(reportIds.detail, claimantId);

        const claimantView = await claimsService.findById(claimantId, claim.id);
        const ownerView = await claimsService.findById(ownerId, claim.id);

        expect(claimantView.description).toBe(claim.description);
        expect(ownerView.description).toBe(claim.description);
        expect(claimantView).not.toHaveProperty('claimantId');
        expect(claimantView.claimant).not.toHaveProperty('email');
        expect(claimantView.report.owner).not.toHaveProperty('phone');
        await expect(
            claimsService.findById(outsiderId, claim.id),
        ).rejects.toThrow(NotFoundException);
    });

    it('lists claim summaries only for the report owner', async () => {
        const claim = await createClaim(reportIds.list, claimantId);

        const result = await claimsService.findForReport(
            ownerId,
            reportIds.list,
        );

        expect(result.report.id).toBe(reportIds.list);
        expect(result.items).toHaveLength(1);
        expect(result.items[0]).toMatchObject({
            id: claim.id,
            status: 'PENDING',
            claimant: { name: 'Claims integration claimant' },
        });
        expect(result.items[0]).not.toHaveProperty('description');
        expect(result.items[0].claimant).not.toHaveProperty('email');
        await expect(
            claimsService.findForReport(outsiderId, reportIds.list),
        ).rejects.toThrow(NotFoundException);
    });

    it('allows only the report owner to approve a pending claim', async () => {
        const claim = await createClaim(reportIds.decision, claimantId);

        await expect(
            claimsService.approve(claimantId, claim.id),
        ).rejects.toThrow(NotFoundException);
        expect(
            (
                await prisma.claim.findUniqueOrThrow({
                    where: { id: claim.id },
                    select: { status: true },
                })
            ).status,
        ).toBe('PENDING');

        await expect(claimsService.approve(ownerId, claim.id)).resolves.toEqual(
            { id: claim.id, status: 'APPROVED' },
        );
        expect(
            await prisma.notification.count({
                where: {
                    userId: claimantId,
                    type: 'CLAIM_APPROVED',
                    data: { path: ['claimId'], equals: claim.id },
                },
            }),
        ).toBe(1);
        await expect(claimsService.approve(ownerId, claim.id)).rejects.toThrow(
            ConflictException,
        );
        expect(
            await prisma.notification.count({
                where: {
                    userId: claimantId,
                    type: 'CLAIM_APPROVED',
                    data: { path: ['claimId'], equals: claim.id },
                },
            }),
        ).toBe(1);
    });

    it('serializes competing approvals and leaves other claims pending', async () => {
        const firstClaim = await createClaim(
            reportIds.concurrentDecision,
            claimantId,
        );
        const secondClaim = await createClaim(
            reportIds.concurrentDecision,
            secondClaimantId,
        );

        const results = await Promise.allSettled([
            claimsService.approve(ownerId, firstClaim.id),
            claimsService.approve(ownerId, secondClaim.id),
        ]);

        expect(
            results.filter((result) => result.status === 'fulfilled'),
        ).toHaveLength(1);
        const rejected = results.find(
            (result): result is PromiseRejectedResult =>
                result.status === 'rejected',
        );
        expect(rejected?.reason).toBeInstanceOf(ConflictException);

        const claims = await prisma.claim.findMany({
            where: { reportId: reportIds.concurrentDecision },
            select: { status: true },
        });
        expect(
            claims.filter((item) => item.status === 'APPROVED'),
        ).toHaveLength(1);
        expect(claims.filter((item) => item.status === 'PENDING')).toHaveLength(
            1,
        );
    });

    it('persists the report owner rejection reason for the claimant', async () => {
        const claim = await createClaim(reportIds.rejected, claimantId);

        await claimsService.reject(ownerId, claim.id, {
            reason: 'Ownership evidence did not match.',
        });

        const claimantView = await claimsService.findById(claimantId, claim.id);
        expect(claimantView.status).toBe('REJECTED');
        expect(claimantView.rejectionReason).toBe(
            'Ownership evidence did not match.',
        );
        const rejectionNotice = await prisma.notification.findFirstOrThrow({
            where: {
                userId: claimantId,
                type: 'CLAIM_REJECTED',
                data: { path: ['claimId'], equals: claim.id },
            },
        });
        expect(rejectionNotice.body).not.toContain(
            'Ownership evidence did not match.',
        );
    });

    it('rejects a claim waiting behind a concurrent report closure', async () => {
        let notifyLockAcquired!: () => void;
        let releaseClose!: () => void;
        const lockAcquired = new Promise<void>((resolve) => {
            notifyLockAcquired = resolve;
        });
        const allowCloseToCommit = new Promise<void>((resolve) => {
            releaseClose = resolve;
        });

        const closeTransaction = prisma.$transaction(async (transaction) => {
            await transaction.$queryRaw`
                SELECT "id"
                FROM "reports"
                WHERE "id" = ${reportIds.concurrentClose}::uuid
                FOR UPDATE
            `;
            notifyLockAcquired();
            await allowCloseToCommit;
            await transaction.report.update({
                where: { id: reportIds.concurrentClose },
                data: { status: 'CLOSED' },
            });
        });

        await lockAcquired;
        const claimRequest = claimsService.create(
            claimantId,
            reportIds.concurrentClose,
            { description: 'I can identify a unique mark on this item.' },
        );

        await new Promise((resolve) => setTimeout(resolve, 100));
        releaseClose();
        await closeTransaction;

        await expect(claimRequest).rejects.toThrow(BadRequestException);
        expect(
            await prisma.claim.count({
                where: { reportId: reportIds.concurrentClose },
            }),
        ).toBe(0);
        expect(
            await prisma.report.findUnique({
                where: { id: reportIds.concurrentClose },
                select: { status: true },
            }),
        ).toEqual({ status: 'CLOSED' });
    }, 20_000);
});
