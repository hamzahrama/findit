import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ClaimsService } from './claims.service.js';

describe('ClaimsService ownership verification', () => {
    const claimantId = '11111111-1111-4111-8111-111111111111';
    const ownerId = '22222222-2222-4222-8222-222222222222';
    const outsiderId = '33333333-3333-4333-8333-333333333333';
    const reportId = '44444444-4444-4444-8444-444444444444';
    const claimId = '55555555-5555-4555-8555-555555555555';
    const createdAt = new Date('2026-12-01T10:00:00.000Z');
    const updatedAt = new Date('2026-12-02T10:00:00.000Z');

    let claimsService: ClaimsService;
    let mockReportFindFirst: ReturnType<typeof vi.fn>;
    let mockClaimsFindMany: ReturnType<typeof vi.fn>;
    let mockDetailFindUnique: ReturnType<typeof vi.fn>;
    let mockDecisionQuery: ReturnType<typeof vi.fn>;
    let mockApprovedFindFirst: ReturnType<typeof vi.fn>;
    let mockUpdateMany: ReturnType<typeof vi.fn>;
    let mockHandoverUpsert: ReturnType<typeof vi.fn>;
    let mockAuditLogCreate: ReturnType<typeof vi.fn>;
    let mockCreateNotification: ReturnType<typeof vi.fn>;
    let mockPublishNotification: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        mockReportFindFirst = vi.fn().mockResolvedValue({
            id: reportId,
            title: 'Found item',
            type: 'FOUND',
            status: 'ACTIVE',
        });
        mockClaimsFindMany = vi.fn().mockResolvedValue([
            {
                id: claimId,
                status: 'PENDING',
                createdAt,
                claimant: { name: 'Claimant' },
            },
        ]);
        mockDetailFindUnique = vi.fn().mockResolvedValue({
            id: claimId,
            reportId,
            claimantId,
            description: 'A private mark on the item proves ownership.',
            rejectionReason: null,
            status: 'PENDING',
            createdAt,
            updatedAt,
            claimant: {
                name: 'Claimant',
                email: 'claimant-private@example.invalid',
            },
            report: {
                id: reportId,
                title: 'Found item',
                type: 'FOUND',
                status: 'ACTIVE',
                userId: ownerId,
                user: {
                    name: 'Report owner',
                    phone: 'private phone',
                },
            },
        });
        mockDecisionQuery = vi.fn().mockResolvedValue([
            {
                id: claimId,
                reportId,
                claimantId,
                claimStatus: 'PENDING',
                ownerId,
                reportStatus: 'ACTIVE',
                reportModerationStatus: 'APPROVED',
                reportDeletedAt: null,
            },
        ]);
        mockApprovedFindFirst = vi.fn().mockResolvedValue(null);
        mockUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
        mockHandoverUpsert = vi.fn().mockResolvedValue({ id: 'handover-1' });
        mockAuditLogCreate = vi.fn().mockResolvedValue({ id: 'audit-1' });
        mockCreateNotification = vi.fn().mockResolvedValue({
            id: 'notification-1',
            userId: claimantId,
        });
        mockPublishNotification = vi.fn();

        const transaction = {
            $queryRaw: mockDecisionQuery,
            claim: {
                findFirst: mockApprovedFindFirst,
                updateMany: mockUpdateMany,
            },
            handover: { upsert: mockHandoverUpsert },
            auditLog: { create: mockAuditLogCreate },
        };
        const mockTransaction = vi.fn(
            (callback: (tx: typeof transaction) => Promise<unknown>) =>
                callback(transaction),
        );

        claimsService = new ClaimsService(
            {
                report: { findFirst: mockReportFindFirst },
                claim: {
                    findMany: mockClaimsFindMany,
                    findUnique: mockDetailFindUnique,
                },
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
    ])('allows the %s to view claim evidence', async (_role, userId) => {
        const result = await claimsService.findById(userId, claimId);

        expect(result.description).toBe(
            'A private mark on the item proves ownership.',
        );
        expect(result.verificationQuestion).toContain('ciri khusus barang');
        expect(result.claimant).toEqual({ name: 'Claimant' });
        expect(result.report.owner).toEqual({ name: 'Report owner' });
        expect(result).not.toHaveProperty('claimantId');
        expect(result.claimant).not.toHaveProperty('email');
        expect(result.report.owner).not.toHaveProperty('phone');
    });

    it('hides claim details from users who are neither claimant nor report owner', async () => {
        await expect(
            claimsService.findById(outsiderId, claimId),
        ).rejects.toThrow(NotFoundException);
    });

    it('lists only safe claim summaries for the report owner', async () => {
        const result = await claimsService.findForReport(ownerId, reportId);

        expect(mockReportFindFirst).toHaveBeenCalledWith({
            where: { id: reportId, userId: ownerId },
            select: {
                id: true,
                title: true,
                type: true,
                status: true,
            },
        });
        expect(mockClaimsFindMany).toHaveBeenCalledWith({
            where: { reportId },
            orderBy: { createdAt: 'desc' },
            select: {
                id: true,
                status: true,
                createdAt: true,
                claimant: { select: { name: true } },
            },
        });
        expect(result.items[0]).toEqual({
            id: claimId,
            status: 'PENDING',
            createdAt,
            claimant: { name: 'Claimant' },
        });
        expect(result.items[0]).not.toHaveProperty('description');
        expect(result.items[0].claimant).not.toHaveProperty('email');
    });

    it('does not list claims for a report the user does not own', async () => {
        mockReportFindFirst.mockResolvedValue(null);

        await expect(
            claimsService.findForReport(outsiderId, reportId),
        ).rejects.toThrow(NotFoundException);
        expect(mockClaimsFindMany).not.toHaveBeenCalled();
    });

    it('returns not found when the claim ID does not exist', async () => {
        mockDetailFindUnique.mockResolvedValue(null);

        await expect(
            claimsService.findById(claimantId, claimId),
        ).rejects.toThrow(NotFoundException);
    });

    it('allows the report owner to approve a pending claim', async () => {
        await expect(claimsService.approve(ownerId, claimId)).resolves.toEqual({
            id: claimId,
            status: 'APPROVED',
        });

        expect(mockDecisionQuery).toHaveBeenCalledTimes(1);
        expect(mockApprovedFindFirst).toHaveBeenCalledWith({
            where: { reportId, status: 'APPROVED' },
            select: { id: true },
        });
        expect(mockUpdateMany).toHaveBeenCalledWith({
            where: { id: claimId, status: 'PENDING' },
            data: { status: 'APPROVED' },
        });
        expect(mockHandoverUpsert).toHaveBeenCalledWith({
            where: { claimId },
            create: { claimId },
            update: {},
        });
        expect(mockAuditLogCreate).toHaveBeenCalledWith({
            data: {
                actorId: ownerId,
                action: 'CLAIM_APPROVED',
                entityType: 'CLAIM',
                entityId: claimId,
                details: {
                    from: 'PENDING',
                    to: 'APPROVED',
                    reportId,
                },
            },
        });
        expect(mockCreateNotification).toHaveBeenCalledWith(
            expect.any(Object),
            expect.objectContaining({
                userId: claimantId,
                type: 'CLAIM_APPROVED',
                data: { claimId, reportId },
            }),
        );
        expect(mockPublishNotification).toHaveBeenCalledTimes(1);
    });

    it('does not allow the claimant to approve their own claim', async () => {
        await expect(
            claimsService.approve(claimantId, claimId),
        ).rejects.toThrow(NotFoundException);
        expect(mockUpdateMany).not.toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalled();
    });

    it('rejects approval if another claim for the report was already approved', async () => {
        mockApprovedFindFirst.mockResolvedValue({ id: 'other-claim' });

        await expect(claimsService.approve(ownerId, claimId)).rejects.toThrow(
            ConflictException,
        );
        expect(mockUpdateMany).not.toHaveBeenCalled();
        expect(mockAuditLogCreate).not.toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalled();
    });

    it('rejects decisions for claims that are no longer pending', async () => {
        mockDecisionQuery.mockResolvedValue([
            {
                id: claimId,
                reportId,
                claimStatus: 'REJECTED',
                ownerId,
                reportStatus: 'ACTIVE',
                reportModerationStatus: 'APPROVED',
                reportDeletedAt: null,
            },
        ]);

        await expect(claimsService.approve(ownerId, claimId)).rejects.toThrow(
            ConflictException,
        );
        expect(mockUpdateMany).not.toHaveBeenCalled();
    });

    it('rejects decisions when the report is no longer active', async () => {
        mockDecisionQuery.mockResolvedValue([
            {
                id: claimId,
                reportId,
                claimStatus: 'PENDING',
                ownerId,
                reportStatus: 'CLOSED',
                reportModerationStatus: 'APPROVED',
                reportDeletedAt: null,
            },
        ]);

        await expect(claimsService.approve(ownerId, claimId)).rejects.toThrow(
            ConflictException,
        );
        expect(mockUpdateMany).not.toHaveBeenCalled();
    });

    it('does not allow claim decisions while the report awaits moderation', async () => {
        mockDecisionQuery.mockResolvedValue([
            {
                id: claimId,
                reportId,
                claimStatus: 'PENDING',
                ownerId,
                reportStatus: 'ACTIVE',
                reportModerationStatus: 'PENDING',
                reportDeletedAt: null,
            },
        ]);

        await expect(claimsService.approve(ownerId, claimId)).rejects.toThrow(
            ConflictException,
        );
        expect(mockUpdateMany).not.toHaveBeenCalled();
        expect(mockHandoverUpsert).not.toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalled();
    });

    it('returns 404 when the claim ID does not exist', async () => {
        mockDecisionQuery.mockResolvedValue([]);

        await expect(claimsService.approve(ownerId, claimId)).rejects.toThrow(
            NotFoundException,
        );
        expect(mockUpdateMany).not.toHaveBeenCalled();
    });

    it('allows only the report owner to reject and persists a trimmed reason', async () => {
        await expect(
            claimsService.reject(ownerId, claimId, {
                reason: '  Bukti kepemilikan tidak cocok.  ',
            }),
        ).resolves.toEqual({
            id: claimId,
            status: 'REJECTED',
            rejectionReason: 'Bukti kepemilikan tidak cocok.',
        });

        expect(mockUpdateMany).toHaveBeenCalledWith({
            where: { id: claimId, status: 'PENDING' },
            data: {
                status: 'REJECTED',
                rejectionReason: 'Bukti kepemilikan tidak cocok.',
            },
        });
        expect(mockAuditLogCreate).toHaveBeenCalledWith({
            data: {
                actorId: ownerId,
                action: 'CLAIM_REJECTED',
                entityType: 'CLAIM',
                entityId: claimId,
                details: {
                    from: 'PENDING',
                    to: 'REJECTED',
                    reportId,
                    reason: 'Bukti kepemilikan tidak cocok.',
                },
            },
        });
        expect(mockCreateNotification).toHaveBeenCalledWith(
            expect.any(Object),
            expect.objectContaining({
                userId: claimantId,
                type: 'CLAIM_REJECTED',
                body: 'Klaim Anda belum disetujui oleh pemilik laporan.',
                data: { claimId, reportId },
            }),
        );
    });

    it('does not allow the claimant to reject their own claim', async () => {
        await expect(
            claimsService.reject(claimantId, claimId, {
                reason: 'Bukti tidak cocok.',
            }),
        ).rejects.toThrow(NotFoundException);
        expect(mockUpdateMany).not.toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalled();
    });
});
