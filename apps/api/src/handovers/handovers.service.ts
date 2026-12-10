import {
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import {
    AuditAction,
    AuditEntityType,
    HandoverStatus,
    NotificationType,
    Prisma,
} from '../generated/prisma/client.js';
import { recordAuditLog } from '../audit-log/audit-log.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { StoredNotification } from '../notifications/notifications.types.js';

const HANDOVER_SELECT = {
    id: true,
    claimId: true,
    status: true,
    ownerConfirmedAt: true,
    claimantConfirmedAt: true,
    completedAt: true,
    createdAt: true,
    updatedAt: true,
} satisfies Prisma.HandoverSelect;

interface LockedClaim {
    id: string;
    reportId: string;
    claimantId: string;
    claimStatus: string;
    ownerId: string;
    reportStatus: string;
    reportDeletedAt: Date | null;
}

interface LockedHandover {
    id: string;
    claimId: string;
    status: HandoverStatus;
    ownerConfirmedAt: Date | null;
    claimantConfirmedAt: Date | null;
    completedAt: Date | null;
}

type ConfirmationRole = 'owner' | 'claimant';

@Injectable()
export class HandoversService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly notifications: NotificationsService,
    ) {}

    async findForClaim(userId: string, claimId: string) {
        const claim = await this.prisma.claim.findUnique({
            where: { id: claimId },
            select: {
                id: true,
                claimantId: true,
                status: true,
                report: {
                    select: { id: true, userId: true },
                },
            },
        });

        if (
            !claim ||
            (claim.claimantId !== userId && claim.report.userId !== userId)
        ) {
            throw new NotFoundException('Handover not found');
        }
        if (claim.status !== 'APPROVED') {
            throw new ConflictException(
                'A handover is available only for an approved claim',
            );
        }

        return this.prisma.handover.upsert({
            where: { claimId },
            create: { claimId },
            update: {},
            select: HANDOVER_SELECT,
        });
    }

    confirmAsOwner(userId: string, claimId: string) {
        return this.confirm(userId, claimId, 'owner');
    }

    confirmAsClaimant(userId: string, claimId: string) {
        return this.confirm(userId, claimId, 'claimant');
    }

    private async confirm(
        userId: string,
        claimId: string,
        role: ConfirmationRole,
    ) {
        const result = await this.prisma.$transaction(async (transaction) => {
            const [claim] = await transaction.$queryRaw<LockedClaim[]>`
                SELECT
                    c."id",
                    c."reportId",
                    c."claimantId",
                    c."status" AS "claimStatus",
                    r."userId" AS "ownerId",
                    r."status" AS "reportStatus",
                    r."deletedAt" AS "reportDeletedAt"
                FROM "claims" c
                INNER JOIN "reports" r ON r."id" = c."reportId"
                WHERE c."id" = ${claimId}::uuid
                FOR UPDATE OF r, c
            `;

            if (!claim || claim.reportDeletedAt) {
                throw new NotFoundException('Handover not found');
            }

            const isOwner = claim.ownerId === userId;
            const isClaimant = claim.claimantId === userId;
            if (
                (role === 'owner' && !isOwner) ||
                (role === 'claimant' && !isClaimant)
            ) {
                throw new NotFoundException('Handover not found');
            }
            if (claim.claimStatus !== 'APPROVED') {
                throw new ConflictException(
                    'A handover can only be confirmed for an approved claim',
                );
            }

            const handover = await transaction.handover.upsert({
                where: { claimId },
                create: { claimId },
                update: {},
                select: { id: true },
            });
            const [current] = await transaction.$queryRaw<LockedHandover[]>`
                SELECT
                    "id",
                    "claimId",
                    "status",
                    "ownerConfirmedAt",
                    "claimantConfirmedAt",
                    "completedAt"
                FROM "handovers"
                WHERE "id" = ${handover.id}::uuid
                FOR UPDATE
            `;

            if (!current) {
                throw new NotFoundException('Handover not found');
            }

            const alreadyConfirmed =
                role === 'owner'
                    ? current.ownerConfirmedAt !== null
                    : current.claimantConfirmedAt !== null;
            if (alreadyConfirmed) {
                return {
                    handover: await transaction.handover.findUniqueOrThrow({
                        where: { id: current.id },
                        select: HANDOVER_SELECT,
                    }),
                    notifications: [] as StoredNotification[],
                };
            }

            if (claim.reportStatus !== 'ACTIVE') {
                throw new ConflictException(
                    'The report is no longer active for handover',
                );
            }

            const confirmedAt = new Date();
            const ownerConfirmedAt =
                role === 'owner' ? confirmedAt : current.ownerConfirmedAt;
            const claimantConfirmedAt =
                role === 'claimant'
                    ? confirmedAt
                    : current.claimantConfirmedAt;
            const completed =
                ownerConfirmedAt !== null && claimantConfirmedAt !== null;
            const status = completed
                ? HandoverStatus.COMPLETED
                : role === 'owner'
                  ? HandoverStatus.OWNER_CONFIRMED
                  : HandoverStatus.CLAIMANT_CONFIRMED;

            const updatedHandover = await transaction.handover.update({
                where: { id: current.id },
                data: {
                    status,
                    ownerConfirmedAt,
                    claimantConfirmedAt,
                    ...(completed ? { completedAt: confirmedAt } : {}),
                },
                select: HANDOVER_SELECT,
            });

            if (completed) {
                const updatedReport = await transaction.report.updateMany({
                    where: {
                        id: claim.reportId,
                        status: 'ACTIVE',
                        deletedAt: null,
                    },
                    data: { status: 'RESOLVED' },
                });
                if (updatedReport.count !== 1) {
                    throw new ConflictException(
                        'The report status changed during handover confirmation',
                    );
                }
                await recordAuditLog(transaction, {
                    actorId: userId,
                    action: AuditAction.REPORT_STATUS_CHANGED,
                    entityType: AuditEntityType.REPORT,
                    entityId: claim.reportId,
                    details: {
                        from: 'ACTIVE',
                        to: 'RESOLVED',
                        source: 'HANDOVER_COMPLETED',
                        claimId,
                        handoverId: current.id,
                    },
                });
            }

            const notificationData = {
                claimId,
                reportId: claim.reportId,
                handoverId: current.id,
                status,
            };
            const recipientIds = completed
                ? [claim.ownerId, claim.claimantId]
                : [role === 'owner' ? claim.claimantId : claim.ownerId];
            const title = completed
                ? 'Serah terima selesai'
                : 'Konfirmasi serah terima';
            const body = completed
                ? 'Kedua pihak telah mengonfirmasi serah terima. Laporan ditandai selesai.'
                : role === 'owner'
                  ? 'Pemilik telah mengonfirmasi serah terima. Konfirmasikan penerimaan jika barang sudah diterima.'
                  : 'Pengklaim telah mengonfirmasi penerimaan. Konfirmasikan serah terima jika barang sudah diserahkan.';
            const notifications: StoredNotification[] = [];

            for (const recipientId of recipientIds) {
                notifications.push(
                    await this.notifications.createInTransaction(
                        transaction,
                        {
                            userId: recipientId,
                            type: NotificationType.HANDOVER_UPDATE,
                            title,
                            body,
                            data: notificationData,
                        },
                    ),
                );
            }

            return { handover: updatedHandover, notifications };
        });

        for (const notification of result.notifications) {
            this.notifications.publish(notification);
        }

        return result.handover;
    }
}
