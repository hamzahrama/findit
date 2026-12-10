import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import {
    AuditAction,
    AuditEntityType,
    NotificationType,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { recordAuditLog } from '../audit-log/audit-log.service.js';
import { CLAIM_VERIFICATION_QUESTION } from './claims.constants.js';
import { CreateClaimDto } from './dto/create-claim.dto.js';
import { RejectClaimDto } from './dto/reject-claim.dto.js';

interface ClaimDecisionRecord {
    id: string;
    reportId: string;
    claimantId: string;
    claimStatus: string;
    ownerId: string;
    reportStatus: string;
    reportModerationStatus: string;
    reportDeletedAt: Date | null;
}

function isPrismaUniqueConstraintError(
    error: unknown,
): error is { code: 'P2002' } {
    return (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
    );
}

@Injectable()
export class ClaimsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly notifications: NotificationsService,
    ) {}

    private async lockClaimForDecision(
        transaction: Prisma.TransactionClient,
        claimId: string,
    ): Promise<ClaimDecisionRecord | null> {
        const [claim] = await transaction.$queryRaw<ClaimDecisionRecord[]>`
            SELECT
                c."id",
                c."reportId",
                c."claimantId",
                c."status" AS "claimStatus",
                r."userId" AS "ownerId",
                r."status" AS "reportStatus",
                r."moderationStatus" AS "reportModerationStatus",
                r."deletedAt" AS "reportDeletedAt"
            FROM "claims" c
            INNER JOIN "reports" r ON r."id" = c."reportId"
            WHERE c."id" = ${claimId}::uuid
            FOR UPDATE OF r, c
        `;

        return claim ?? null;
    }

    private assertOwnerCanDecide(
        claim: ClaimDecisionRecord | null,
        ownerId: string,
    ): asserts claim is ClaimDecisionRecord {
        if (!claim || claim.ownerId !== ownerId || claim.reportDeletedAt) {
            throw new NotFoundException('Claim not found');
        }

        if (claim.reportStatus !== 'ACTIVE') {
            throw new ConflictException(
                'Claims can only be decided while the report is active',
            );
        }

        if (claim.reportModerationStatus !== 'APPROVED') {
            throw new ConflictException(
                'Claims can only be decided for approved reports',
            );
        }

        if (claim.claimStatus !== 'PENDING') {
            throw new ConflictException('Only pending claims can be decided');
        }
    }

    async create(claimantId: string, reportId: string, dto: CreateClaimDto) {
        const description = dto.description.trim();
        if (description.length < 10) {
            throw new BadRequestException(
                'Claim description must contain at least 10 non-whitespace characters',
            );
        }

        try {
            const result = await this.prisma.$transaction(
                async (transaction) => {
                    const [report] = await transaction.$queryRaw<
                        {
                            id: string;
                            userId: string;
                            type: string;
                            status: string;
                            moderationStatus: string;
                        }[]
                    >`
                    SELECT "id", "userId", "type", "status", "moderationStatus"
                    FROM "reports"
                    WHERE "id" = ${reportId}::uuid
                      AND "deletedAt" IS NULL
                    FOR UPDATE
                `;

                    if (!report) {
                        throw new NotFoundException('Report not found');
                    }

                    if (report.moderationStatus !== 'APPROVED') {
                        throw new NotFoundException('Report not found');
                    }

                    if (report.userId === claimantId) {
                        throw new BadRequestException(
                            'You cannot claim your own report',
                        );
                    }

                    if (report.type !== 'FOUND') {
                        throw new BadRequestException(
                            'Claims can only be submitted for found-item reports',
                        );
                    }

                    if (report.status !== 'ACTIVE') {
                        throw new BadRequestException(
                            'Claims can only be submitted for active reports',
                        );
                    }

                    const existingClaim = await transaction.claim.findUnique({
                        where: {
                            reportId_claimantId: {
                                reportId,
                                claimantId,
                            },
                        },
                        select: { id: true },
                    });

                    if (existingClaim) {
                        throw new ConflictException(
                            'You have already submitted a claim for this report',
                        );
                    }

                    const claim = await transaction.claim.create({
                        data: {
                            reportId,
                            claimantId,
                            description,
                        },
                        include: {
                            claimant: {
                                select: {
                                    id: true,
                                    name: true,
                                },
                            },
                            report: {
                                select: {
                                    id: true,
                                    title: true,
                                    type: true,
                                    status: true,
                                },
                            },
                        },
                    });

                    const notification =
                        await this.notifications.createInTransaction(
                            transaction,
                            {
                                userId: report.userId,
                                type: NotificationType.NEW_CLAIM,
                                title: 'Klaim baru',
                                body: 'Ada pengguna yang mengajukan klaim pada laporan Anda.',
                                data: { claimId: claim.id, reportId },
                            },
                        );

                    return {
                        claim: {
                            ...claim,
                            verificationQuestion: CLAIM_VERIFICATION_QUESTION,
                        },
                        notification,
                    };
                },
            );

            this.notifications.publish(result.notification);
            return result.claim;
        } catch (error) {
            if (isPrismaUniqueConstraintError(error)) {
                throw new ConflictException(
                    'You have already submitted a claim for this report',
                );
            }

            throw error;
        }
    }

    async findById(userId: string, claimId: string) {
        const claim = await this.prisma.claim.findUnique({
            where: { id: claimId },
            select: {
                id: true,
                reportId: true,
                claimantId: true,
                description: true,
                rejectionReason: true,
                status: true,
                createdAt: true,
                updatedAt: true,
                claimant: {
                    select: {
                        name: true,
                    },
                },
                report: {
                    select: {
                        id: true,
                        title: true,
                        type: true,
                        status: true,
                        userId: true,
                        user: {
                            select: {
                                name: true,
                            },
                        },
                    },
                },
            },
        });

        if (
            !claim ||
            (claim.claimantId !== userId && claim.report.userId !== userId)
        ) {
            throw new NotFoundException('Claim not found');
        }

        return {
            id: claim.id,
            status: claim.status,
            description: claim.description,
            rejectionReason: claim.rejectionReason,
            verificationQuestion: CLAIM_VERIFICATION_QUESTION,
            createdAt: claim.createdAt,
            updatedAt: claim.updatedAt,
            claimant: { name: claim.claimant.name },
            report: {
                id: claim.report.id,
                title: claim.report.title,
                type: claim.report.type,
                status: claim.report.status,
                owner: { name: claim.report.user.name },
            },
        };
    }

    async findForReport(ownerId: string, reportId: string) {
        const report = await this.prisma.report.findFirst({
            where: { id: reportId, userId: ownerId },
            select: {
                id: true,
                title: true,
                type: true,
                status: true,
            },
        });

        if (!report) {
            throw new NotFoundException('Report not found');
        }

        const items = await this.prisma.claim.findMany({
            where: { reportId },
            orderBy: { createdAt: 'desc' },
            select: {
                id: true,
                status: true,
                createdAt: true,
                claimant: {
                    select: { name: true },
                },
            },
        });

        return { report, items };
    }

    async approve(ownerId: string, claimId: string) {
        const result = await this.prisma.$transaction(async (transaction) => {
            const claim = await this.lockClaimForDecision(transaction, claimId);
            this.assertOwnerCanDecide(claim, ownerId);

            const approvedClaim = await transaction.claim.findFirst({
                where: {
                    reportId: claim.reportId,
                    status: 'APPROVED',
                },
                select: { id: true },
            });

            if (approvedClaim) {
                throw new ConflictException(
                    'Another claim has already been approved for this report',
                );
            }

            const updated = await transaction.claim.updateMany({
                where: {
                    id: claimId,
                    status: 'PENDING',
                },
                data: { status: 'APPROVED' },
            });

            if (updated.count !== 1) {
                throw new ConflictException(
                    'Only pending claims can be decided',
                );
            }

            await recordAuditLog(transaction, {
                actorId: ownerId,
                action: AuditAction.CLAIM_APPROVED,
                entityType: AuditEntityType.CLAIM,
                entityId: claimId,
                details: {
                    from: 'PENDING',
                    to: 'APPROVED',
                    reportId: claim.reportId,
                },
            });

            await transaction.handover.upsert({
                where: { claimId },
                create: { claimId },
                update: {},
            });

            const notification = await this.notifications.createInTransaction(
                transaction,
                {
                    userId: claim.claimantId,
                    type: NotificationType.CLAIM_APPROVED,
                    title: 'Klaim disetujui',
                    body: 'Klaim Anda telah disetujui oleh pemilik laporan.',
                    data: { claimId, reportId: claim.reportId },
                },
            );

            return {
                claim: { id: claimId, status: 'APPROVED' as const },
                notification,
            };
        });

        this.notifications.publish(result.notification);
        return result.claim;
    }

    async reject(ownerId: string, claimId: string, dto: RejectClaimDto) {
        const reason = dto.reason.trim();
        if (reason.length < 3) {
            throw new BadRequestException(
                'Rejection reason must contain at least 3 non-whitespace characters',
            );
        }

        const result = await this.prisma.$transaction(async (transaction) => {
            const claim = await this.lockClaimForDecision(transaction, claimId);
            this.assertOwnerCanDecide(claim, ownerId);

            const updated = await transaction.claim.updateMany({
                where: {
                    id: claimId,
                    status: 'PENDING',
                },
                data: {
                    status: 'REJECTED',
                    rejectionReason: reason,
                },
            });

            if (updated.count !== 1) {
                throw new ConflictException(
                    'Only pending claims can be decided',
                );
            }

            await recordAuditLog(transaction, {
                actorId: ownerId,
                action: AuditAction.CLAIM_REJECTED,
                entityType: AuditEntityType.CLAIM,
                entityId: claimId,
                details: {
                    from: 'PENDING',
                    to: 'REJECTED',
                    reportId: claim.reportId,
                    reason,
                },
            });

            const notification = await this.notifications.createInTransaction(
                transaction,
                {
                    userId: claim.claimantId,
                    type: NotificationType.CLAIM_REJECTED,
                    title: 'Klaim ditolak',
                    body: 'Klaim Anda belum disetujui oleh pemilik laporan.',
                    data: { claimId, reportId: claim.reportId },
                },
            );

            return {
                claim: {
                    id: claimId,
                    status: 'REJECTED' as const,
                    rejectionReason: reason,
                },
                notification,
            };
        });

        this.notifications.publish(result.notification);
        return result.claim;
    }
}
