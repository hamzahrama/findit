import {
    BadRequestException,
    ConflictException,
    NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ClaimsService } from './claims.service.js';

describe('ClaimsService.create', () => {
    const claimantId = '11111111-1111-4111-8111-111111111111';
    const ownerId = '22222222-2222-4222-8222-222222222222';
    const reportId = '33333333-3333-4333-8333-333333333333';
    const dto = {
        description: 'It has a small scratch near the left side.',
    };

    let claimsService: ClaimsService;
    let mockReportQuery: ReturnType<typeof vi.fn>;
    let mockClaimFindUnique: ReturnType<typeof vi.fn>;
    let mockClaimCreate: ReturnType<typeof vi.fn>;
    let mockTransaction: ReturnType<typeof vi.fn>;
    let mockCreateNotification: ReturnType<typeof vi.fn>;
    let mockPublishNotification: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        mockReportQuery = vi.fn().mockResolvedValue([
            {
                id: reportId,
                userId: ownerId,
                type: 'FOUND',
                status: 'ACTIVE',
                moderationStatus: 'APPROVED',
            },
        ]);
        mockClaimFindUnique = vi.fn().mockResolvedValue(null);
        mockClaimCreate = vi.fn().mockResolvedValue({
            id: 'claim-1',
            claimantId,
            reportId,
            description: dto.description,
            status: 'PENDING',
        });
        mockCreateNotification = vi.fn().mockResolvedValue({
            id: 'notification-1',
            userId: ownerId,
        });
        mockPublishNotification = vi.fn();

        const transaction = {
            $queryRaw: mockReportQuery,
            claim: {
                findUnique: mockClaimFindUnique,
                create: mockClaimCreate,
            },
        };
        mockTransaction = vi.fn(
            (callback: (tx: typeof transaction) => Promise<unknown>) =>
                callback(transaction),
        );

        claimsService = new ClaimsService(
            { $transaction: mockTransaction } as unknown as PrismaService,
            {
                createInTransaction: mockCreateNotification,
                publish: mockPublishNotification,
            } as unknown as NotificationsService,
        );
    });

    it('creates a pending claim with claimant identity from the caller', async () => {
        const result = await claimsService.create(claimantId, reportId, dto);

        expect(mockReportQuery).toHaveBeenCalledTimes(1);
        expect(mockReportQuery.mock.invocationCallOrder[0]).toBeLessThan(
            mockClaimFindUnique.mock.invocationCallOrder[0],
        );
        expect(mockClaimCreate.mock.invocationCallOrder[0]).toBeGreaterThan(
            mockReportQuery.mock.invocationCallOrder[0],
        );
        expect(mockTransaction).toHaveBeenCalledTimes(1);
        expect(mockClaimCreate).toHaveBeenCalledWith(
            expect.objectContaining({
                data: {
                    reportId,
                    claimantId,
                    description: dto.description,
                },
                include: expect.objectContaining({
                    claimant: { select: { id: true, name: true } },
                    report: {
                        select: {
                            id: true,
                            title: true,
                            type: true,
                            status: true,
                        },
                    },
                }),
            }),
        );
        expect(result.status).toBe('PENDING');
        expect(mockCreateNotification).toHaveBeenCalledWith(
            expect.objectContaining({ claim: expect.any(Object) }),
            expect.objectContaining({
                userId: ownerId,
                type: 'NEW_CLAIM',
                data: { claimId: 'claim-1', reportId },
            }),
        );
        expect(
            mockCreateNotification.mock.invocationCallOrder[0],
        ).toBeGreaterThan(mockClaimCreate.mock.invocationCallOrder[0]);
        expect(mockPublishNotification).toHaveBeenCalledTimes(1);
    });

    it('rejects a claim when the report does not exist or is deleted', async () => {
        mockReportQuery.mockResolvedValue([]);

        await expect(
            claimsService.create(claimantId, reportId, dto),
        ).rejects.toThrow(NotFoundException);
        expect(mockClaimCreate).not.toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalled();
    });

    it('rejects a blank claim description after trimming', async () => {
        await expect(
            claimsService.create(claimantId, reportId, {
                description: '          ',
            }),
        ).rejects.toThrow(BadRequestException);
        expect(mockReportQuery).not.toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalled();
    });

    it('rejects claiming an owned report', async () => {
        mockReportQuery.mockResolvedValue([
            {
                id: reportId,
                userId: claimantId,
                type: 'FOUND',
                status: 'ACTIVE',
                moderationStatus: 'APPROVED',
            },
        ]);

        await expect(
            claimsService.create(claimantId, reportId, dto),
        ).rejects.toThrow(BadRequestException);
        expect(mockClaimCreate).not.toHaveBeenCalled();
    });

    it('only accepts claims for found-item reports', async () => {
        mockReportQuery.mockResolvedValue([
            {
                id: reportId,
                userId: ownerId,
                type: 'LOST',
                status: 'ACTIVE',
                moderationStatus: 'APPROVED',
            },
        ]);

        await expect(
            claimsService.create(claimantId, reportId, dto),
        ).rejects.toThrow(BadRequestException);
        expect(mockClaimCreate).not.toHaveBeenCalled();
    });

    it.each(['CLOSED', 'RESOLVED'])(
        'rejects claims for %s reports',
        async (status) => {
            mockReportQuery.mockResolvedValue([
                {
                    id: reportId,
                    userId: ownerId,
                    type: 'FOUND',
                    status,
                    moderationStatus: 'APPROVED',
                },
            ]);

            await expect(
                claimsService.create(claimantId, reportId, dto),
            ).rejects.toThrow(BadRequestException);
            expect(mockClaimCreate).not.toHaveBeenCalled();
        },
    );

    it('rejects a duplicate claim before attempting creation', async () => {
        mockClaimFindUnique.mockResolvedValue({ id: 'existing-claim' });

        await expect(
            claimsService.create(claimantId, reportId, dto),
        ).rejects.toThrow(ConflictException);
        expect(mockClaimCreate).not.toHaveBeenCalled();
    });

    it.each(['PENDING', 'REJECTED'])(
        'does not allow claims for %s reports',
        async (moderationStatus) => {
            mockReportQuery.mockResolvedValue([
                {
                    id: reportId,
                    userId: ownerId,
                    type: 'FOUND',
                    status: 'ACTIVE',
                    moderationStatus,
                },
            ]);

            await expect(
                claimsService.create(claimantId, reportId, dto),
            ).rejects.toThrow(NotFoundException);
            expect(mockClaimCreate).not.toHaveBeenCalled();
            expect(mockCreateNotification).not.toHaveBeenCalled();
        },
    );

    it('maps a concurrent duplicate claim to a conflict response', async () => {
        mockClaimCreate.mockRejectedValue({ code: 'P2002' });

        await expect(
            claimsService.create(claimantId, reportId, dto),
        ).rejects.toThrow(ConflictException);
    });
});
