import {
    BadRequestException,
    ConflictException,
    NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { ReportModerationStatus } from '../generated/prisma/client.js';
import { AdminReportsService } from './admin-reports.service.js';

describe('AdminReportsService', () => {
    const adminId = '11111111-1111-4111-8111-111111111111';
    const reportId = '22222222-2222-4222-8222-222222222222';

    let service: AdminReportsService;
    let mockFindMany: ReturnType<typeof vi.fn>;
    let mockCount: ReturnType<typeof vi.fn>;
    let mockFindFirst: ReturnType<typeof vi.fn>;
    let mockUpdateMany: ReturnType<typeof vi.fn>;
    let mockAuditLogCreate: ReturnType<typeof vi.fn>;
    let mockTransaction: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        mockFindMany = vi.fn().mockResolvedValue([]);
        mockCount = vi.fn().mockResolvedValue(0);
        mockFindFirst = vi.fn().mockResolvedValue({
            id: reportId,
            moderationStatus: ReportModerationStatus.APPROVED,
        });
        mockUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
        mockAuditLogCreate = vi.fn().mockResolvedValue({ id: 'audit-1' });
        const transaction = {
            report: {
                findFirst: mockFindFirst,
                updateMany: mockUpdateMany,
            },
            auditLog: { create: mockAuditLogCreate },
        };
        mockTransaction = vi.fn(
            (callback: (tx: typeof transaction) => Promise<unknown>) =>
                callback(transaction),
        );
        service = new AdminReportsService({
            report: {
                findMany: mockFindMany,
                count: mockCount,
                findFirst: mockFindFirst,
                updateMany: mockUpdateMany,
            },
            $transaction: mockTransaction,
        } as unknown as PrismaService);
    });

    it('lists only non-deleted reports in the requested moderation state', async () => {
        await service.findAll({
            status: ReportModerationStatus.REJECTED,
            page: 2,
            limit: 10,
        });

        expect(mockFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    deletedAt: null,
                    moderationStatus: ReportModerationStatus.REJECTED,
                },
                skip: 10,
                take: 10,
            }),
        );
        expect(mockCount).toHaveBeenCalledWith({
            where: {
                deletedAt: null,
                moderationStatus: ReportModerationStatus.REJECTED,
            },
        });
    });

    it('can list reports across all moderation states', async () => {
        await service.findAll({ page: 1, limit: 20 });

        expect(mockFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { deletedAt: null },
            }),
        );
        expect(mockCount).toHaveBeenCalledWith({
            where: { deletedAt: null },
        });
    });

    it('approves only a pending report and records the moderator identity', async () => {
        await service.approve(adminId, reportId);

        expect(mockUpdateMany).toHaveBeenCalledWith({
            where: {
                id: reportId,
                deletedAt: null,
                moderationStatus: ReportModerationStatus.PENDING,
            },
            data: {
                moderationStatus: ReportModerationStatus.APPROVED,
                moderationReason: null,
                moderatedAt: expect.any(Date),
                moderatedById: adminId,
            },
        });
        expect(mockFindFirst).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: reportId, deletedAt: null },
            }),
        );
        expect(mockAuditLogCreate).toHaveBeenCalledWith({
            data: {
                actorId: adminId,
                action: 'REPORT_MODERATION_APPROVED',
                entityType: 'REPORT',
                entityId: reportId,
                details: {
                    from: 'PENDING',
                    to: 'APPROVED',
                },
            },
        });
    });

    it('trims and stores a rejection reason', async () => {
        await service.reject(adminId, reportId, {
            reason: '  Foto tidak menunjukkan barang dengan jelas.  ',
        });

        expect(mockUpdateMany).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    moderationStatus: ReportModerationStatus.REJECTED,
                    moderationReason:
                        'Foto tidak menunjukkan barang dengan jelas.',
                    moderatedById: adminId,
                }),
            }),
        );
        expect(mockAuditLogCreate).toHaveBeenCalledWith({
            data: {
                actorId: adminId,
                action: 'REPORT_MODERATION_REJECTED',
                entityType: 'REPORT',
                entityId: reportId,
                details: {
                    from: 'PENDING',
                    to: 'REJECTED',
                    reason: 'Foto tidak menunjukkan barang dengan jelas.',
                },
            },
        });
    });

    it('rejects blank reasons and non-pending decisions', async () => {
        await expect(
            service.reject(adminId, reportId, { reason: '   ' }),
        ).rejects.toThrow(BadRequestException);
        expect(mockUpdateMany).not.toHaveBeenCalled();

        mockUpdateMany.mockResolvedValue({ count: 0 });
        await expect(service.approve(adminId, reportId)).rejects.toThrow(
            ConflictException,
        );
        expect(mockAuditLogCreate).not.toHaveBeenCalled();
    });

    it('returns not found when the moderation target does not exist', async () => {
        mockUpdateMany.mockResolvedValue({ count: 0 });
        mockFindFirst.mockResolvedValue(null);

        await expect(service.approve(adminId, reportId)).rejects.toThrow(
            NotFoundException,
        );
    });
});
