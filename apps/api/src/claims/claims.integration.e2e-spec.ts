import 'dotenv/config';
import {
    BadRequestException,
    ConflictException,
    NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
    afterAll,
    beforeAll,
    describe,
    expect,
    it,
} from 'vitest';
import { ClaimsService } from './claims.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('ClaimsService PostgreSQL integration', () => {
    const ownerId = randomUUID();
    const claimantId = randomUUID();
    const reportIds = {
        active: randomUUID(),
        closed: randomUUID(),
        deleted: randomUUID(),
        duplicate: randomUUID(),
        concurrentClose: randomUUID(),
    };
    const userIds = [ownerId, claimantId];

    let prisma: PrismaService;
    let claimsService: ClaimsService;

    async function createReport(
        id: string,
        status: 'ACTIVE' | 'CLOSED' = 'ACTIVE',
        deletedAt: Date | null = null,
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
                deletedAt,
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
        claimsService = new ClaimsService(prisma);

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
                    ],
                });
            });

            await createReport(reportIds.active);
            await createReport(reportIds.closed, 'CLOSED');
            await createReport(reportIds.deleted, 'ACTIVE', new Date());
            await createReport(reportIds.duplicate);
            await createReport(reportIds.concurrentClose);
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
                await prisma.user.count({
                    where: { id: { in: userIds } },
                }),
            ).toBe(0);
        } finally {
            await prisma.$disconnect();
        }
    });

    it('creates a claim for an active found report', async () => {
        const claim = await claimsService.create(
            claimantId,
            reportIds.active,
            { description: 'I can identify a unique mark on this item.' },
        );

        expect(claim.reportId).toBe(reportIds.active);
        expect(claim.claimantId).toBe(claimantId);
        expect(claim.status).toBe('PENDING');

        const count = await prisma.claim.count({
            where: { reportId: reportIds.active, claimantId },
        });
        expect(count).toBe(1);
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

        expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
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
