import 'reflect-metadata';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageService } from '../storage/storage.service.js';
import { ReportType } from './dto/create-report.dto.js';
import { ReportsService } from './reports.service.js';

describe('ReportsService.findAll (search, filter, pagination)', () => {
    let reportsService: ReportsService;
    let mockFindMany: ReturnType<typeof vi.fn>;
    let mockCount: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        mockFindMany = vi.fn().mockResolvedValue([
            {
                id: 'report-1',
                type: ReportType.LOST,
                title: 'Dompet Kulit',
                category: 'Dompet & Tas',
                location: 'Perpustakaan',
            },
        ]);
        mockCount = vi.fn().mockResolvedValue(15);

        const mockPrisma = {
            report: {
                findMany: mockFindMany,
                count: mockCount,
            },
        };

        reportsService = new ReportsService(
            mockPrisma as never,
            {} as StorageService,
        );
    });

    it('applies search query (q) across title, description, and location', async () => {
        await reportsService.findAll({ q: '  dompet  ' });

        expect(mockFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    status: 'ACTIVE',
                    deletedAt: null,
                    OR: [
                        { title: { contains: 'dompet', mode: 'insensitive' } },
                        { description: { contains: 'dompet', mode: 'insensitive' } },
                        { location: { contains: 'dompet', mode: 'insensitive' } },
                    ],
                },
            }),
        );
    });

    it('applies type and category filters', async () => {
        await reportsService.findAll({
            type: ReportType.FOUND,
            category: 'Elektronik',
        });

        expect(mockFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    status: 'ACTIVE',
                    deletedAt: null,
                    type: ReportType.FOUND,
                    category: { equals: 'Elektronik', mode: 'insensitive' },
                },
            }),
        );
    });

    it('calculates pagination skip, take, and meta correctly', async () => {
        const result = await reportsService.findAll({ page: 2, limit: 6 });

        expect(mockFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
                skip: 6,
                take: 6,
            }),
        );
        expect(result.meta).toEqual({
            total: 15,
            page: 2,
            limit: 6,
            totalPages: 3,
        });
    });

    it('only lists active reports that have not been soft-deleted publicly', async () => {
        await reportsService.findAll();

        expect(mockFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({
                    status: 'ACTIVE',
                    deletedAt: null,
                }),
            }),
        );
        expect(mockCount).toHaveBeenCalledWith({
            where: expect.objectContaining({
                status: 'ACTIVE',
                deletedAt: null,
            }),
        });
    });
});
