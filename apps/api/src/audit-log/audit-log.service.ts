import { Injectable } from '@nestjs/common';
import {
    AuditAction,
    AuditEntityType,
    Prisma,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ListAuditLogsDto } from './dto/list-audit-logs.dto.js';

interface CreateAuditLogInput {
    actorId: string;
    action: AuditAction;
    entityType: AuditEntityType;
    entityId: string;
    details: Prisma.InputJsonValue;
}

export function recordAuditLog(
    transaction: Prisma.TransactionClient,
    input: CreateAuditLogInput,
) {
    return transaction.auditLog.create({ data: input });
}

@Injectable()
export class AuditLogService {
    constructor(private readonly prisma: PrismaService) {}

    async findAll(query: ListAuditLogsDto) {
        const page = query.page ?? 1;
        const limit = query.limit ?? 50;
        const [items, total] = await Promise.all([
            this.prisma.auditLog.findMany({
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                skip: (page - 1) * limit,
                take: limit,
                select: {
                    id: true,
                    actorId: true,
                    actor: { select: { id: true, name: true } },
                    action: true,
                    entityType: true,
                    entityId: true,
                    details: true,
                    createdAt: true,
                },
            }),
            this.prisma.auditLog.count(),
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
}
