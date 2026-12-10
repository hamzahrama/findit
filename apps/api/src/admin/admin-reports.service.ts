import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import {
    AuditAction,
    AuditEntityType,
    ReportModerationStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { recordAuditLog } from '../audit-log/audit-log.service.js';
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
        await this.moderate(
            adminId,
            reportId,
            ReportModerationStatus.APPROVED,
            null,
        );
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

        await this.moderate(
            adminId,
            reportId,
            ReportModerationStatus.REJECTED,
            reason,
        );
        return this.findOne(reportId);
    }

    private async moderate(
        adminId: string,
        reportId: string,
        moderationStatus: ReportModerationStatus,
        moderationReason: string | null,
    ) {
        await this.prisma.$transaction(async (transaction) => {
            const updated = await transaction.report.updateMany({
                where: {
                    id: reportId,
                    deletedAt: null,
                    moderationStatus: ReportModerationStatus.PENDING,
                },
                data: {
                    moderationStatus,
                    moderationReason,
                    moderatedAt: new Date(),
                    moderatedById: adminId,
                },
            });
            await this.assertPendingReportWasUpdated(
                transaction,
                reportId,
                updated.count,
            );

            await recordAuditLog(transaction, {
                actorId: adminId,
                action:
                    moderationStatus === ReportModerationStatus.APPROVED
                        ? AuditAction.REPORT_MODERATION_APPROVED
                        : AuditAction.REPORT_MODERATION_REJECTED,
                entityType: AuditEntityType.REPORT,
                entityId: reportId,
                details: {
                    from: ReportModerationStatus.PENDING,
                    to: moderationStatus,
                    ...(moderationReason ? { reason: moderationReason } : {}),
                },
            });
        });
    }

    private async assertPendingReportWasUpdated(
        transaction: Prisma.TransactionClient,
        reportId: string,
        updatedCount: number,
    ) {
        if (updatedCount === 1) return;

        const report = await transaction.report.findFirst({
            where: { id: reportId, deletedAt: null },
            select: { id: true },
        });
        if (!report) {
            throw new NotFoundException('Report not found');
        }
        throw new ConflictException('Report has already been moderated');
    }
}
