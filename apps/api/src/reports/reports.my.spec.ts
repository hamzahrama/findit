import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageService } from '../storage/storage.service.js';
import { ReportType } from './dto/create-report.dto.js';
import { ReportsService } from './reports.service.js';

describe('ReportsService owner-scoped report management', () => {
    const ownerId = '11111111-1111-4111-8111-111111111111';
    const otherUserId = '22222222-2222-4222-8222-222222222222';
    const reportId = '33333333-3333-4333-8333-333333333333';

    let reportsService: ReportsService;
    let mockFindMany: ReturnType<typeof vi.fn>;
    let mockCount: ReturnType<typeof vi.fn>;
    let mockFindFirst: ReturnType<typeof vi.fn>;
    let mockFindUnique: ReturnType<typeof vi.fn>;
    let mockUpdateMany: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        mockFindMany = vi.fn().mockResolvedValue([]);
        mockCount = vi.fn().mockResolvedValue(0);
        mockFindFirst = vi.fn().mockResolvedValue({
            id: reportId,
            userId: ownerId,
            type: ReportType.LOST,
            status: 'ACTIVE',
            images: [],
        });
        mockFindUnique = vi.fn().mockResolvedValue(null);
        mockUpdateMany = vi.fn().mockResolvedValue({ count: 0 });

        reportsService = new ReportsService(
            {
                report: {
                    findMany: mockFindMany,
                    count: mockCount,
                    findFirst: mockFindFirst,
                    findUnique: mockFindUnique,
                    updateMany: mockUpdateMany,
                },
            } as never,
            {} as StorageService,
        );
    });

    it('limits My Reports to the authenticated user and excludes deleted reports', async () => {
        await reportsService.findMine(ownerId);

        const [query] = mockFindMany.mock.calls[0];
        expect(query.where).toEqual(
            expect.objectContaining({
                userId: ownerId,
                deletedAt: null,
            }),
        );
        expect(query.where).not.toHaveProperty('status');
    });

    it('does not expose soft-deleted reports through the public detail endpoint', async () => {
        await expect(reportsService.findOne(reportId)).rejects.toThrow(
            NotFoundException,
        );

        expect(mockFindUnique).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    id: reportId,
                    deletedAt: null,
                    moderationStatus: 'APPROVED',
                },
            }),
        );
        expect(mockFindUnique.mock.calls[0][0].omit).toEqual(
            expect.objectContaining({
                moderationReason: true,
                moderatedById: true,
                moderatedAt: true,
            }),
        );
    });

    it('does not update a report when it is not owned by the requesting user', async () => {
        await expect(
            reportsService.updateMine(otherUserId, reportId, {
                title: 'Updated report',
            }),
        ).rejects.toThrow(NotFoundException);

        expect(mockUpdateMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    id: reportId,
                    userId: otherUserId,
                    deletedAt: null,
                },
            }),
        );
        expect(mockFindFirst).not.toHaveBeenCalled();
    });

    it('does not delete a report when it is not owned by the requesting user', async () => {
        await expect(
            reportsService.deleteMine(otherUserId, reportId),
        ).rejects.toThrow(NotFoundException);

        expect(mockUpdateMany).toHaveBeenCalledWith({
            where: {
                id: reportId,
                userId: otherUserId,
                deletedAt: null,
            },
            data: { deletedAt: expect.any(Date) },
        });
    });

    it('does not close a report when it is not owned by the requesting user', async () => {
        await expect(
            reportsService.closeMine(otherUserId, reportId),
        ).rejects.toThrow(NotFoundException);

        expect(mockUpdateMany).toHaveBeenCalledWith({
            where: {
                id: reportId,
                userId: otherUserId,
                deletedAt: null,
            },
            data: { status: 'CLOSED' },
        });
    });

    it('returns owner reports regardless of moderation status', async () => {
        await reportsService.findMine(ownerId);

        expect(mockFindMany.mock.calls[0][0].where).not.toHaveProperty(
            'moderationStatus',
        );
    });

    it('resets moderation when an owner edits a report', async () => {
        mockUpdateMany.mockResolvedValue({ count: 1 });

        await reportsService.updateMine(ownerId, reportId, {
            title: 'Updated report',
        });

        expect(mockUpdateMany).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    title: 'Updated report',
                    moderationStatus: 'PENDING',
                    moderationReason: null,
                    moderatedAt: null,
                    moderatedById: null,
                }),
            }),
        );
    });

    it('soft-deletes an owned report without deleting related records', async () => {
        mockUpdateMany.mockResolvedValue({ count: 1 });

        const result = await reportsService.deleteMine(ownerId, reportId);

        expect(result).toEqual({
            id: reportId,
            deletedAt: expect.any(Date),
        });
        expect(mockUpdateMany).toHaveBeenCalledWith({
            where: {
                id: reportId,
                userId: ownerId,
                deletedAt: null,
            },
            data: { deletedAt: expect.any(Date) },
        });
    });
});
