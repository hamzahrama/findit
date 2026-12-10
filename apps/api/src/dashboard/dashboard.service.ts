import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

const RECENT_ACTIVITY_LIMIT = 10;

const claimStatusTitle = {
    PENDING: 'Klaim menunggu pemeriksaan',
    APPROVED: 'Klaim disetujui',
    REJECTED: 'Klaim ditolak',
    CANCELLED: 'Klaim dibatalkan',
} as const;

const handoverStatusTitle = {
    PENDING: 'Serah terima dimulai',
    OWNER_CONFIRMED: 'Pemilik mengonfirmasi serah terima',
    CLAIMANT_CONFIRMED: 'Pengklaim mengonfirmasi penerimaan',
    COMPLETED: 'Serah terima selesai',
    CANCELLED: 'Serah terima dibatalkan',
} as const;

export interface DashboardActivity {
    id: string;
    type: 'REPORT' | 'CLAIM' | 'HANDOVER' | 'NOTIFICATION';
    title: string;
    description: string;
    href: string;
    createdAt: Date;
}

@Injectable()
export class DashboardService {
    constructor(private readonly prisma: PrismaService) {}

    async findForUser(userId: string) {
        const relatedHandoverWhere = {
            claim: {
                is: {
                    OR: [
                        { claimantId: userId },
                        { report: { is: { userId } } },
                    ],
                },
            },
        };

        const [
            totalReports,
            activeReports,
            claimsSubmitted,
            returnedItems,
            reports,
            claims,
            handovers,
            notifications,
        ] = await Promise.all([
            this.prisma.report.count({
                where: { userId, deletedAt: null },
            }),
            this.prisma.report.count({
                where: { userId, deletedAt: null, status: 'ACTIVE' },
            }),
            this.prisma.claim.count({ where: { claimantId: userId } }),
            this.prisma.handover.count({
                where: {
                    ...relatedHandoverWhere,
                    status: 'COMPLETED',
                },
            }),
            this.prisma.report.findMany({
                where: { userId, deletedAt: null },
                orderBy: { createdAt: 'desc' },
                take: 5,
                select: { id: true, title: true, createdAt: true },
            }),
            this.prisma.claim.findMany({
                where: { claimantId: userId },
                orderBy: { updatedAt: 'desc' },
                take: 5,
                select: {
                    id: true,
                    status: true,
                    updatedAt: true,
                    report: { select: { title: true } },
                },
            }),
            this.prisma.handover.findMany({
                where: relatedHandoverWhere,
                orderBy: { updatedAt: 'desc' },
                take: 5,
                select: {
                    id: true,
                    status: true,
                    updatedAt: true,
                    claim: {
                        select: {
                            id: true,
                            report: { select: { title: true } },
                        },
                    },
                },
            }),
            this.prisma.notification.findMany({
                where: { userId },
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                take: 5,
                select: {
                    id: true,
                    title: true,
                    body: true,
                    createdAt: true,
                },
            }),
        ]);

        const activity: DashboardActivity[] = [
            ...reports.map((report) => ({
                id: `report:${report.id}`,
                type: 'REPORT' as const,
                title: 'Laporan dibuat',
                description: report.title,
                href: `/reports/my/${report.id}`,
                createdAt: report.createdAt,
            })),
            ...claims.map((claim) => ({
                id: `claim:${claim.id}`,
                type: 'CLAIM' as const,
                title: claimStatusTitle[claim.status],
                description: claim.report.title,
                href: `/claims/${claim.id}`,
                createdAt: claim.updatedAt,
            })),
            ...handovers.map((handover) => ({
                id: `handover:${handover.id}`,
                type: 'HANDOVER' as const,
                title: handoverStatusTitle[handover.status],
                description: handover.claim.report.title,
                href: `/claims/${handover.claim.id}`,
                createdAt: handover.updatedAt,
            })),
            ...notifications.map((notification) => ({
                id: `notification:${notification.id}`,
                type: 'NOTIFICATION' as const,
                title: notification.title,
                description: notification.body,
                href: '/notifications',
                createdAt: notification.createdAt,
            })),
        ];

        activity.sort(
            (left, right) =>
                right.createdAt.getTime() - left.createdAt.getTime(),
        );

        return {
            stats: {
                totalReports,
                activeReports,
                claimsSubmitted,
                returnedItems,
            },
            recentActivity: activity.slice(0, RECENT_ACTIVITY_LIMIT),
        };
    }
}
