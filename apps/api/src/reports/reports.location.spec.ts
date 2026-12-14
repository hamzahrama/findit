import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageService } from '../storage/storage.service.js';
import { CreateReportDto, ReportType } from './dto/create-report.dto.js';
import { ReportsService } from './reports.service.js';

describe('Report location coordinates', () => {
    const ownerId = '11111111-1111-4111-8111-111111111111';
    const reportId = '22222222-2222-4222-8222-222222222222';
    const updatedAt = new Date('2026-12-10T10:00:00.000Z');
    let service: ReportsService;
    let create: ReturnType<typeof vi.fn>;
    let transactionUpdate: ReturnType<typeof vi.fn>;
    let ownerFind: ReturnType<typeof vi.fn>;
    let transaction: ReturnType<typeof vi.fn>;
    let findMany: ReturnType<typeof vi.fn>;
    let count: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        create = vi.fn().mockResolvedValue({ id: reportId });
        findMany = vi.fn().mockResolvedValue([]);
        count = vi.fn().mockResolvedValue(0);
        transactionUpdate = vi.fn().mockResolvedValue({ count: 1 });
        ownerFind = vi.fn().mockResolvedValue({
            id: reportId,
            userId: ownerId,
            updatedAt,
            moderationStatus: 'APPROVED',
        });
        const tx = {
            report: {
                findFirst: vi.fn().mockResolvedValue({
                    updatedAt,
                    moderationStatus: 'APPROVED',
                }),
                updateMany: transactionUpdate,
            },
            auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-1' }) },
        };
        transaction = vi.fn(
            (callback: (client: typeof tx) => Promise<unknown>) =>
                callback(tx),
        );
        service = new ReportsService(
            {
                report: { create, findFirst: ownerFind, findMany, count },
                $transaction: transaction,
            } as never,
            {} as StorageService,
        );
    });

    const reportInput = {
        type: ReportType.LOST,
        title: 'Lost wallet',
        description: 'A wallet was lost near the library.',
        category: 'Wallet',
        location: 'City library',
        eventDate: '2026-12-01',
    };

    it('saves valid coordinates on create and permits legacy coordinate-free input', async () => {
        await service.create(ownerId, {
            ...reportInput,
            latitude: -6.2,
            longitude: 106.8,
        });
        await service.create(ownerId, reportInput);

        expect(create.mock.calls[0][0].data).toMatchObject({
            location: 'City library',
            latitude: -6.2,
            longitude: 106.8,
        });
        expect(create.mock.calls[1][0].data).not.toHaveProperty('latitude');
        expect(create.mock.calls[1][0].data).not.toHaveProperty('longitude');
    });

    it('rejects invalid or incomplete coordinate pairs before writing', async () => {
        await expect(
            service.create(ownerId, {
                ...reportInput,
                latitude: 91,
                longitude: 106.8,
            }),
        ).rejects.toBeInstanceOf(BadRequestException);
        await expect(
            service.create(ownerId, {
                ...reportInput,
                latitude: -6.2,
            }),
        ).rejects.toBeInstanceOf(BadRequestException);

        expect(create).not.toHaveBeenCalled();
    });

    it('updates the address and coordinates together', async () => {
        await service.updateMine(ownerId, reportId, {
            location: 'New address',
            latitude: -6.3,
            longitude: 106.9,
        });

        expect(transactionUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    location: 'New address',
                    latitude: -6.3,
                    longitude: 106.9,
                }),
            }),
        );
    });

    it('clears stale coordinates when the address changes without new coordinates', async () => {
        await service.updateMine(ownerId, reportId, {
            location: 'Manually entered address',
        });

        expect(transactionUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    location: 'Manually entered address',
                    latitude: null,
                    longitude: null,
                }),
            }),
        );
    });

    it('validates coordinate range in the request DTO', () => {
        const dto = plainToInstance(CreateReportDto, {
            ...reportInput,
            latitude: -91,
            longitude: 106,
        });

        expect(validateSync(dto).map((error) => error.property)).toEqual(
            expect.arrayContaining(['latitude']),
        );
    });

    it('does not expose precise coordinates in public report results', async () => {
        await service.findAll();

        expect(findMany.mock.calls[0][0].omit).toMatchObject({
            latitude: true,
            longitude: true,
        });
    });
});
