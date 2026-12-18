import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StorageService } from '../storage/storage.service.js';
import { ReportsService } from './reports.service.js';
import { ReportType } from './dto/create-report.dto.js';

describe('Report Image Upload Security', () => {
    const userId = 'user-1111-1111-1111-111111111111';
    const otherUserId = 'user-2222-2222-2222-222222222222';
    const validPath = `reports/${userId}/photo.jpg`;
    const validPublicUrl = `https://example.supabase.co/storage/v1/object/public/report-images/${validPath}`;

    let storageService: StorageService;
    let reportsService: ReportsService;
    let mockInfo: ReturnType<typeof vi.fn>;
    let mockDownload: ReturnType<typeof vi.fn>;
    let mockCreateSignedUploadUrl: ReturnType<typeof vi.fn>;
    let mockGetPublicUrl: ReturnType<typeof vi.fn>;
    let mockPrismaCreate: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        process.env.SUPABASE_URL = 'https://example.supabase.co';
        process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
        process.env.SUPABASE_STORAGE_BUCKET = 'report-images';

        storageService = new StorageService();
        mockInfo = vi.fn().mockResolvedValue({
            data: { size: 204800, contentType: 'image/jpeg' },
            error: null,
        });
        mockDownload = vi.fn().mockResolvedValue({
            data: new Blob([new Uint8Array([0xff, 0xd8, 0xff])]),
            error: null,
        });
        mockCreateSignedUploadUrl = vi.fn();
        mockGetPublicUrl = vi.fn((path: string) => ({
            data: {
                publicUrl: `https://example.supabase.co/storage/v1/object/public/report-images/${path}`,
            },
        }));

        // Inject mocked Supabase client into StorageService
        (storageService as unknown as { client: unknown }).client = {
            storage: {
                from: () => ({
                    createSignedUploadUrl: mockCreateSignedUploadUrl,
                    getPublicUrl: mockGetPublicUrl,
                    info: mockInfo,
                    download: mockDownload,
                }),
            },
        };

        mockPrismaCreate = vi.fn().mockResolvedValue({
            id: 'report-1',
            userId,
            images: [{ id: 'img-1', imageUrl: validPublicUrl, storagePath: validPath, sortOrder: 0 }],
        });

        const mockPrisma = {
            report: {
                create: mockPrismaCreate,
            },
        };

        reportsService = new ReportsService(mockPrisma as never, storageService);
    });

    it('rejects invalid MIME type when creating signed upload URL', async () => {
        await expect(
            storageService.createSignedUploadUrl(userId, 'doc.pdf', 'application/pdf', 1024),
        ).rejects.toThrow(BadRequestException);
    });

    it('rejects file size exceeding 5 MB limit', async () => {
        await expect(
            storageService.createSignedUploadUrl(
                userId,
                'large.jpg',
                'image/jpeg',
                5 * 1024 * 1024 + 1,
            ),
        ).rejects.toThrow(BadRequestException);
    });

    it('rejects storagePath belonging to another user', async () => {
        const otherPath = `reports/${otherUserId}/photo.jpg`;
        const otherUrl = `https://example.supabase.co/storage/v1/object/public/report-images/${otherPath}`;

        await expect(
            reportsService.create(userId, {
                type: ReportType.LOST,
                title: 'Dompet hilang',
                description: 'Dompet kulit warna hitam hilang di kampus.',
                category: 'Dompet',
                location: 'Perpustakaan',
                eventDate: '2026-12-03T10:00:00.000Z',
                images: [{ imageUrl: otherUrl, storagePath: otherPath }],
            }),
        ).rejects.toThrow(ForbiddenException);
        expect(mockPrismaCreate).not.toHaveBeenCalled();
    });

    it('rejects imageUrl that does not match storagePath', async () => {
        await expect(
            reportsService.create(userId, {
                type: ReportType.LOST,
                title: 'Dompet hilang',
                description: 'Dompet kulit warna hitam hilang di kampus.',
                category: 'Dompet',
                location: 'Perpustakaan',
                eventDate: '2026-12-03T10:00:00.000Z',
                images: [
                    {
                        imageUrl: 'https://evil.example.com/fake.jpg',
                        storagePath: validPath,
                    },
                ],
            }),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrismaCreate).not.toHaveBeenCalled();
    });

    it('rejects report creation when image has not been uploaded to storage', async () => {
        mockInfo.mockResolvedValue({
            data: null,
            error: { message: 'Object not found' },
        });

        await expect(
            reportsService.create(userId, {
                type: ReportType.LOST,
                title: 'Dompet hilang',
                description: 'Dompet kulit warna hitam hilang di kampus.',
                category: 'Dompet',
                location: 'Perpustakaan',
                eventDate: '2026-12-03T10:00:00.000Z',
                images: [{ imageUrl: validPublicUrl, storagePath: validPath }],
            }),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrismaCreate).not.toHaveBeenCalled();
    });

    it('rejects report creation when actual file size in storage exceeds 5 MB', async () => {
        mockInfo.mockResolvedValue({
            data: {
                size: 5 * 1024 * 1024 + 1,
                contentType: 'image/jpeg',
            },
            error: null,
        });

        await expect(
            reportsService.create(userId, {
                type: ReportType.LOST,
                title: 'Dompet hilang',
                description: 'Dompet kulit warna hitam hilang di kampus.',
                category: 'Dompet',
                location: 'Perpustakaan',
                eventDate: '2026-12-03T10:00:00.000Z',
                images: [{ imageUrl: validPublicUrl, storagePath: validPath }],
            }),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrismaCreate).not.toHaveBeenCalled();
    });

    it('rejects report creation when actual MIME type in storage is not JPEG, PNG, or WebP', async () => {
        mockInfo.mockResolvedValue({
            data: {
                size: 1024,
                contentType: 'application/pdf',
            },
            error: null,
        });

        await expect(
            reportsService.create(userId, {
                type: ReportType.LOST,
                title: 'Dompet hilang',
                description: 'Dompet kulit warna hitam hilang di kampus.',
                category: 'Dompet',
                location: 'Perpustakaan',
                eventDate: '2026-12-03T10:00:00.000Z',
                images: [{ imageUrl: validPublicUrl, storagePath: validPath }],
            }),
        ).rejects.toThrow(BadRequestException);
        expect(mockPrismaCreate).not.toHaveBeenCalled();
    });

    it('creates report and ReportImage relation when upload is valid', async () => {
        mockInfo.mockResolvedValue({
            data: {
                size: 204800,
                contentType: 'image/jpeg',
            },
            error: null,
        });

        const result = await reportsService.create(userId, {
            type: ReportType.FOUND,
            title: 'Kunci motor ditemukan',
            description: 'Kunci motor Honda ditemukan di parkiran gedung A.',
            category: 'Kunci',
            location: 'Parkiran Gedung A',
            eventDate: '2026-12-03T10:00:00.000Z',
            images: [{ imageUrl: validPublicUrl, storagePath: validPath }],
        });

        expect(mockPrismaCreate).toHaveBeenCalledTimes(1);
        expect(result.images).toHaveLength(1);
        expect(result.images[0].storagePath).toBe(validPath);
    });
});
