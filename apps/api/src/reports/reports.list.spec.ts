import 'reflect-metadata';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { StorageService } from '../storage/storage.service.js';
import { ReportType } from './dto/create-report.dto.js';
import { ListReportsDto, ReportStatusFilter } from './dto/list-reports.dto.js';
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
                    moderationStatus: 'APPROVED',
                    OR: [
                        { title: { contains: 'dompet', mode: 'insensitive' } },
                        {
                            description: {
                                contains: 'dompet',
                                mode: 'insensitive',
                            },
                        },
                        {
                            location: {
                                contains: 'dompet',
                                mode: 'insensitive',
                            },
                        },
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
                    moderationStatus: 'APPROVED',
                    type: ReportType.FOUND,
                    category: { equals: 'Elektronik', mode: 'insensitive' },
                },
            }),
        );
    });

    it('combines location, inclusive event-date range, and explicit status filters', async () => {
        await reportsService.findAll({
            location: '  Central Park  ',
            dateFrom: '2025-03-01',
            dateTo: '2025-03-31',
            status: ReportStatusFilter.CLOSED,
        });

        expect(mockFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: {
                    deletedAt: null,
                    status: ReportStatusFilter.CLOSED,
                    moderationStatus: 'APPROVED',
                    location: {
                        contains: 'Central Park',
                        mode: 'insensitive',
                    },
                    eventDate: {
                        gte: new Date('2025-03-01T00:00:00.000Z'),
                        lt: new Date('2025-04-01T00:00:00.000Z'),
                    },
                },
            }),
        );
    });

    it('rejects reversed date ranges before querying Prisma', async () => {
        await expect(
            reportsService.findAll({
                dateFrom: '2025-04-01',
                dateTo: '2025-03-31',
            }),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(mockFindMany).not.toHaveBeenCalled();
    });

    it('validates date-only inputs and status values', () => {
        const valid = plainToInstance(ListReportsDto, {
            dateFrom: '2025-03-01',
            dateTo: '2025-03-31',
            status: 'RESOLVED',
        });
        const invalidDate = plainToInstance(ListReportsDto, {
            dateFrom: '2025-02-30',
        });
        const invalidStatus = plainToInstance(ListReportsDto, {
            status: 'PENDING',
        });

        expect(validateSync(valid)).toHaveLength(0);
        expect(
            validateSync(invalidDate).map((error) => error.property),
        ).toContain('dateFrom');
        expect(
            validateSync(invalidStatus).map((error) => error.property),
        ).toContain('status');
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

    it('only lists approved active reports that have not been soft-deleted publicly', async () => {
        await reportsService.findAll();

        expect(mockFindMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({
                    status: 'ACTIVE',
                    deletedAt: null,
                    moderationStatus: 'APPROVED',
                }),
            }),
        );
        expect(mockCount).toHaveBeenCalledWith({
            where: expect.objectContaining({
                status: 'ACTIVE',
                deletedAt: null,
                moderationStatus: 'APPROVED',
            }),
        });
    });
});
