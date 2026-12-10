import {
    ConflictException,
    NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { HandoversService } from './handovers.service.js';

describe('HandoversService', () => {
    const ownerId = '11111111-1111-4111-8111-111111111111';
    const claimantId = '22222222-2222-4222-8222-222222222222';
    const outsiderId = '33333333-3333-4333-8333-333333333333';
    const reportId = '44444444-4444-4444-8444-444444444444';
    const claimId = '55555555-5555-4555-8555-555555555555';
    const handoverId = '66666666-6666-4666-8666-666666666666';
    const ownerConfirmedAt = new Date('2026-12-01T10:00:00.000Z');

    let handoversService: HandoversService;
    let mockClaimFindUnique: ReturnType<typeof vi.fn>;
    let mockTransaction: ReturnType<typeof vi.fn>;
    let mockClaimQuery: ReturnType<typeof vi.fn>;
    let mockHandoverRaw: ReturnType<typeof vi.fn>;
    let mockHandoverUpsert: ReturnType<typeof vi.fn>;
    let mockHandoverUpdate: ReturnType<typeof vi.fn>;
    let mockHandoverFindUniqueOrThrow: ReturnType<typeof vi.fn>;
    let mockReportUpdateMany: ReturnType<typeof vi.fn>;
    let mockAuditLogCreate: ReturnType<typeof vi.fn>;
    let mockCreateNotification: ReturnType<typeof vi.fn>;
    let mockPublishNotification: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        mockClaimFindUnique = vi.fn().mockResolvedValue({
            id: claimId,
            claimantId,
            status: 'APPROVED',
            report: { id: reportId, userId: ownerId },
        });
        mockClaimQuery = vi.fn().mockResolvedValue([{
            id: claimId,
            reportId,
            claimantId,
            claimStatus: 'APPROVED',
            ownerId,
            reportStatus: 'ACTIVE',
            reportDeletedAt: null,
        }]);
        mockHandoverRaw = vi.fn().mockResolvedValue([{
            id: handoverId,
            claimId,
            status: 'PENDING',
            ownerConfirmedAt: null,
            claimantConfirmedAt: null,
            completedAt: null,
        }]);
        mockHandoverUpsert = vi.fn().mockImplementation(({ select }) =>
            select?.status
                ? {
                      id: handoverId,
                      claimId,
                      status: 'PENDING',
                      ownerConfirmedAt: null,
                      claimantConfirmedAt: null,
                      completedAt: null,
                      createdAt: new Date('2026-11-30T10:00:00.000Z'),
                      updatedAt: new Date('2026-12-01T10:00:00.000Z'),
                  }
                : { id: handoverId },
        );
        mockHandoverUpdate = vi.fn().mockImplementation(({ data }) => ({
            id: handoverId,
            claimId,
            ...data,
            createdAt: new Date('2026-11-30T10:00:00.000Z'),
            updatedAt: new Date('2026-12-02T10:00:00.000Z'),
        }));
        mockHandoverFindUniqueOrThrow = vi.fn().mockResolvedValue({
            id: handoverId,
            claimId,
            status: 'OWNER_CONFIRMED',
            ownerConfirmedAt,
            claimantConfirmedAt: null,
            completedAt: null,
        });
        mockReportUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
        mockAuditLogCreate = vi.fn().mockResolvedValue({ id: 'audit-1' });
        mockCreateNotification = vi.fn().mockImplementation(
            async (_transaction, input) => ({
                id: `notification-${input.userId}`,
                ...input,
                readAt: null,
                createdAt: new Date(),
            }),
        );
        mockPublishNotification = vi.fn();

        const transaction = {
            $queryRaw: vi.fn((...args: unknown[]) => {
                const query = args.join(' ');
                return query.includes('FROM "claims"')
                    ? mockClaimQuery()
                    : mockHandoverRaw();
            }),
            handover: {
                upsert: mockHandoverUpsert,
                update: mockHandoverUpdate,
                findUniqueOrThrow: mockHandoverFindUniqueOrThrow,
            },
            report: { updateMany: mockReportUpdateMany },
            auditLog: { create: mockAuditLogCreate },
        };
        mockTransaction = vi.fn(
            (callback: (tx: typeof transaction) => Promise<unknown>) =>
                callback(transaction),
        );

        handoversService = new HandoversService(
            {
                claim: { findUnique: mockClaimFindUnique },
                handover: { upsert: mockHandoverUpsert },
                $transaction: mockTransaction,
            } as unknown as PrismaService,
            {
                createInTransaction: mockCreateNotification,
                publish: mockPublishNotification,
            } as unknown as NotificationsService,
        );
    });

    it('allows only the claimant or report owner to read handover status', async () => {
        await expect(
            handoversService.findForClaim(ownerId, claimId),
        ).resolves.toEqual({
            id: handoverId,
            claimId,
            status: 'PENDING',
            ownerConfirmedAt: null,
            claimantConfirmedAt: null,
            completedAt: null,
            createdAt: expect.any(Date),
            updatedAt: expect.any(Date),
        });
        expect(mockHandoverUpsert).toHaveBeenCalledWith({
            where: { claimId },
            create: { claimId },
            update: {},
            select: expect.any(Object),
        });

        await expect(
            handoversService.findForClaim(outsiderId, claimId),
        ).rejects.toThrow(NotFoundException);
    });

    it('records the owner confirmation without resolving the report', async () => {
        mockHandoverUpdate.mockImplementationOnce(({ data }) => ({
            id: handoverId,
            claimId,
            ...data,
        }));

        const result = await handoversService.confirmAsOwner(ownerId, claimId);

        expect(result.status).toBe('OWNER_CONFIRMED');
        expect(result.ownerConfirmedAt).toBeInstanceOf(Date);
        expect(result.claimantConfirmedAt).toBeNull();
        expect(mockReportUpdateMany).not.toHaveBeenCalled();
        expect(mockCreateNotification).toHaveBeenCalledWith(
            expect.any(Object),
            expect.objectContaining({
                userId: claimantId,
                type: 'HANDOVER_UPDATE',
            }),
        );
        expect(mockPublishNotification.mock.invocationCallOrder[0]).toBeGreaterThan(
            mockTransaction.mock.invocationCallOrder[0],
        );
    });

    it('resolves the report and notifies both parties after the second confirmation', async () => {
        mockHandoverRaw.mockResolvedValue([{
            id: handoverId,
            claimId,
            status: 'OWNER_CONFIRMED',
            ownerConfirmedAt,
            claimantConfirmedAt: null,
            completedAt: null,
        }]);
        mockHandoverUpdate.mockImplementationOnce(({ data }) => ({
            id: handoverId,
            claimId,
            ...data,
        }));

        const result = await handoversService.confirmAsClaimant(
            claimantId,
            claimId,
        );

        expect(result.status).toBe('COMPLETED');
        expect(result.completedAt).toBeInstanceOf(Date);
        expect(mockReportUpdateMany).toHaveBeenCalledWith({
            where: { id: reportId, status: 'ACTIVE', deletedAt: null },
            data: { status: 'RESOLVED' },
        });
        expect(mockAuditLogCreate).toHaveBeenCalledWith({
            data: {
                actorId: claimantId,
                action: 'REPORT_STATUS_CHANGED',
                entityType: 'REPORT',
                entityId: reportId,
                details: {
                    from: 'ACTIVE',
                    to: 'RESOLVED',
                    source: 'HANDOVER_COMPLETED',
                    claimId,
                    handoverId,
                },
            },
        });
        expect(mockCreateNotification).toHaveBeenCalledTimes(2);
        expect(mockCreateNotification).toHaveBeenNthCalledWith(
            1,
            expect.any(Object),
            expect.objectContaining({ userId: ownerId }),
        );
        expect(mockCreateNotification).toHaveBeenNthCalledWith(
            2,
            expect.any(Object),
            expect.objectContaining({ userId: claimantId }),
        );
        expect(mockPublishNotification).toHaveBeenCalledTimes(2);
    });

    it('makes repeated confirmations idempotent and does not send duplicate notifications', async () => {
        mockHandoverRaw.mockResolvedValue([{
            id: handoverId,
            claimId,
            status: 'OWNER_CONFIRMED',
            ownerConfirmedAt,
            claimantConfirmedAt: null,
            completedAt: null,
        }]);

        await handoversService.confirmAsOwner(ownerId, claimId);

        expect(mockHandoverFindUniqueOrThrow).toHaveBeenCalledTimes(1);
        expect(mockHandoverUpdate).not.toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalled();
        expect(mockPublishNotification).not.toHaveBeenCalled();
    });

    it('rejects a user who invokes the other party confirmation endpoint', async () => {
        await expect(
            handoversService.confirmAsClaimant(ownerId, claimId),
        ).rejects.toThrow(NotFoundException);
        expect(mockHandoverUpdate).not.toHaveBeenCalled();
    });

    it('rejects confirmation if the report cannot be resolved atomically', async () => {
        mockHandoverRaw.mockResolvedValue([{
            id: handoverId,
            claimId,
            status: 'OWNER_CONFIRMED',
            ownerConfirmedAt,
            claimantConfirmedAt: null,
            completedAt: null,
        }]);
        mockReportUpdateMany.mockResolvedValue({ count: 0 });

        await expect(
            handoversService.confirmAsClaimant(claimantId, claimId),
        ).rejects.toThrow(ConflictException);
        expect(mockAuditLogCreate).not.toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalled();
        expect(mockPublishNotification).not.toHaveBeenCalled();
    });

    it('does not publish handover notifications if audit persistence fails', async () => {
        mockHandoverRaw.mockResolvedValue([{
            id: handoverId,
            claimId,
            status: 'OWNER_CONFIRMED',
            ownerConfirmedAt,
            claimantConfirmedAt: null,
            completedAt: null,
        }]);
        mockHandoverUpdate.mockImplementationOnce(({ data }) => ({
            id: handoverId,
            claimId,
            ...data,
        }));
        mockAuditLogCreate.mockRejectedValue(new Error('Audit insert failed'));

        await expect(
            handoversService.confirmAsClaimant(claimantId, claimId),
        ).rejects.toThrow('Audit insert failed');
        expect(mockCreateNotification).not.toHaveBeenCalled();
        expect(mockPublishNotification).not.toHaveBeenCalled();
    });
});
