import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { ReportModerationStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ListModerationReportsDto } from './dto/list-moderation-reports.dto.js';
import { RejectReportModerationDto } from './dto/reject-report-moderation.dto.js';

const MODERATION_INCLUDE = {
    user: {
        select: { id: true, name: true },
    },
    images: {
        orderBy: { sortOrder: 'asc' as const },
    },
    moderator: {
        select: { id: true, name: true },
    },
};

@Injectable()
export class AdminReportsService {
    constructor(private readonly prisma: PrismaService) {}

    async findAll(query: ListModerationReportsDto) {
        const page = query.page ?? 1;
        const limit = query.limit ?? 20;
        const where = {
            deletedAt: null,
            ...(query.status ? { moderationStatus: query.status } : {}),
        };
        const [items, total] = await Promise.all([
            this.prisma.report.findMany({
                where,
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                skip: (page - 1) * limit,
                take: limit,
                include: MODERATION_INCLUDE,
            }),
            this.prisma.report.count({ where }),
        ]);

        return {
            items,
            meta: {
                total,
                page,
                limit,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        };
    }

    async findOne(reportId: string) {
        const report = await this.prisma.report.findFirst({
            where: { id: reportId, deletedAt: null },
            include: MODERATION_INCLUDE,
        });
        if (!report) {
            throw new NotFoundException('Report not found');
        }
        return report;
    }

    async approve(adminId: string, reportId: string) {
        const updated = await this.prisma.report.updateMany({
            where: {
                id: reportId,
                deletedAt: null,
                moderationStatus: ReportModerationStatus.PENDING,
            },
            data: {
                moderationStatus: ReportModerationStatus.APPROVED,
                moderationReason: null,
                moderatedAt: new Date(),
                moderatedById: adminId,
            },
        });
        await this.assertPendingReportWasUpdated(reportId, updated.count);
        return this.findOne(reportId);
    }

    async reject(
        adminId: string,
        reportId: string,
        dto: RejectReportModerationDto,
    ) {
        const reason = dto.reason.trim();
        if (reason.length < 3) {
            throw new BadRequestException(
                'Moderation reason must contain at least 3 non-whitespace characters',
            );
        }

        const updated = await this.prisma.report.updateMany({
            where: {
                id: reportId,
                deletedAt: null,
                moderationStatus: ReportModerationStatus.PENDING,
            },
            data: {
                moderationStatus: ReportModerationStatus.REJECTED,
                moderationReason: reason,
                moderatedAt: new Date(),
                moderatedById: adminId,
            },
        });
        await this.assertPendingReportWasUpdated(reportId, updated.count);
        return this.findOne(reportId);
    }

    private async assertPendingReportWasUpdated(
        reportId: string,
        updatedCount: number,
    ) {
        if (updatedCount === 1) return;

        const report = await this.prisma.report.findFirst({
            where: { id: reportId, deletedAt: null },
            select: { id: true },
        });
        if (!report) {
            throw new NotFoundException('Report not found');
        }
        throw new ConflictException('Report has already been moderated');
    }
}
