import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { DashboardService } from './dashboard.service.js';

describe('DashboardService', () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const reportId = '22222222-2222-4222-8222-222222222222';
    const claimId = '33333333-3333-4333-8333-333333333333';
    const handoverId = '44444444-4444-4444-8444-444444444444';
    const recentDate = new Date('2026-12-10T10:00:00.000Z');

    let dashboard: DashboardService;
    let mockReportCount: ReturnType<typeof vi.fn>;
    let mockClaimCount: ReturnType<typeof vi.fn>;
    let mockHandoverCount: ReturnType<typeof vi.fn>;
    let mockReportFindMany: ReturnType<typeof vi.fn>;
    let mockClaimFindMany: ReturnType<typeof vi.fn>;
    let mockHandoverFindMany: ReturnType<typeof vi.fn>;
    let mockNotificationFindMany: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        mockReportCount = vi.fn()
            .mockResolvedValueOnce(4)
            .mockResolvedValueOnce(2);
        mockClaimCount = vi.fn().mockResolvedValue(3);
        mockHandoverCount = vi.fn().mockResolvedValue(1);
        mockReportFindMany = vi.fn().mockResolvedValue([{
            id: reportId,
            title: 'Dompet biru',
            createdAt: new Date('2026-12-08T10:00:00.000Z'),
        }]);
        mockClaimFindMany = vi.fn().mockResolvedValue([{
            id: claimId,
            status: 'APPROVED',
            updatedAt: new Date('2026-12-09T10:00:00.000Z'),
            report: { title: 'Kunci rumah' },
        }]);
        mockHandoverFindMany = vi.fn().mockResolvedValue([{
            id: handoverId,
            status: 'COMPLETED',
            updatedAt: recentDate,
            claim: { id: claimId, report: { title: 'Tas hitam' } },
        }]);
        mockNotificationFindMany = vi.fn().mockResolvedValue([{
            id: 'notification-1',
            title: 'Pesan baru',
            body: 'Anda menerima pesan baru.',
            createdAt: new Date('2026-12-07T10:00:00.000Z'),
        }]);

        dashboard = new DashboardService({
            report: {
                count: mockReportCount,
                findMany: mockReportFindMany,
            },
            claim: {
                count: mockClaimCount,
                findMany: mockClaimFindMany,
            },
            handover: {
                count: mockHandoverCount,
                findMany: mockHandoverFindMany,
            },
            notification: { findMany: mockNotificationFindMany },
        } as unknown as PrismaService);
    });

    it('returns account-scoped counts and newest-first activity from stored records', async () => {
        const result = await dashboard.findForUser(userId);

        expect(result.stats).toEqual({
            totalReports: 4,
            activeReports: 2,
            claimsSubmitted: 3,
            returnedItems: 1,
        });
        expect(result.recentActivity.map((item) => item.title)).toEqual([
            'Serah terima selesai',
            'Klaim disetujui',
            'Laporan dibuat',
            'Pesan baru',
        ]);
        expect(mockReportCount).toHaveBeenNthCalledWith(1, {
            where: { userId, deletedAt: null },
        });
        expect(mockReportCount).toHaveBeenNthCalledWith(2, {
            where: { userId, deletedAt: null, status: 'ACTIVE' },
        });
        expect(mockClaimCount).toHaveBeenCalledWith({
            where: { claimantId: userId },
        });
        expect(mockNotificationFindMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: { userId } }),
        );
        expect(result.recentActivity).toHaveLength(4);
        expect(result.recentActivity.map((item) => item.href)).toEqual([
            `/claims/${claimId}`,
            `/claims/${claimId}`,
            `/reports/my/${reportId}`,
            '/notifications',
        ]);
    });

    it('counts completed handovers only for the current claimant or report owner', async () => {
        await dashboard.findForUser(userId);

        expect(mockHandoverCount).toHaveBeenCalledWith({
            where: {
                claim: {
                    is: {
                        OR: [
                            { claimantId: userId },
                            { report: { is: { userId } } },
                        ],
                    },
                },
                status: 'COMPLETED',
            },
        });
        expect(mockHandoverFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    claim: {
                        is: {
                            OR: [
                                { claimantId: userId },
                                { report: { is: { userId } } },
                            ],
                        },
                    },
                },
            }),
        );
    });
});
