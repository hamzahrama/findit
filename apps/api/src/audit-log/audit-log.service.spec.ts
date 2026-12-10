import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditLogService } from './audit-log.service.js';

describe('AuditLogService', () => {
    let service: AuditLogService;
    let mockFindMany: ReturnType<typeof vi.fn>;
    let mockCount: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        mockFindMany = vi.fn().mockResolvedValue([]);
        mockCount = vi.fn().mockResolvedValue(0);
        service = new AuditLogService({
            auditLog: {
                findMany: mockFindMany,
                count: mockCount,
            },
        } as unknown as PrismaService);
    });

    it('returns a bounded page with actor identity and no owner-controlled filter', async () => {
        await service.findAll({ page: 2, limit: 10 });

        expect(mockFindMany).toHaveBeenCalledWith({
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: 10,
            take: 10,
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
        });
        expect(mockCount).toHaveBeenCalled();
    });
});
