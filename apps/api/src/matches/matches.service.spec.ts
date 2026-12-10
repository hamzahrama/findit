import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { MatchesService } from './matches.service.js';

describe('MatchesService', () => {
  const lostReportId = '11111111-1111-4111-8111-111111111111';
  const foundReportId = '22222222-2222-4222-8222-222222222222';
  const sourceReport = {
    id: lostReportId,
    type: 'LOST',
    title: 'Dompet kulit cokelat',
    description: 'Kartu perpustakaan ada di dalamnya.',
    category: 'Dompet & Tas',
    location: 'Perpustakaan Pusat, Depok',
    eventDate: new Date('2026-12-01T10:00:00.000Z'),
  };
  const candidateReport = {
    id: foundReportId,
    type: 'FOUND',
    title: 'Dompet cokelat ditemukan',
    description: 'Kartu perpustakaan masih ada.',
    category: 'Dompet & Tas',
    location: 'Depok, dekat perpustakaan',
    eventDate: new Date('2026-12-02T10:00:00.000Z'),
    createdAt: new Date('2026-12-03T10:00:00.000Z'),
    user: { id: '33333333-3333-4333-8333-333333333333', name: 'Reporter' },
    images: [],
  };

  let service: MatchesService;
  let mockReportFindFirst: ReturnType<typeof vi.fn>;
  let mockReportFindMany: ReturnType<typeof vi.fn>;
  let mockMatchUpsert: ReturnType<typeof vi.fn>;
  let mockTransaction: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockReportFindFirst = vi.fn().mockResolvedValue(sourceReport);
    mockReportFindMany = vi.fn().mockResolvedValue([candidateReport]);
    mockMatchUpsert = vi.fn().mockResolvedValue({ id: 'match-1' });
    const transaction = { match: { upsert: mockMatchUpsert } };
    mockTransaction = vi.fn(
      (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    );
    service = new MatchesService({
      report: {
        findFirst: mockReportFindFirst,
        findMany: mockReportFindMany,
      },
      $transaction: mockTransaction,
    } as unknown as PrismaService);
  });

  it('matches only active public opposite-type reports and persists suggestions', async () => {
    const result = await service.findCandidates(lostReportId);

    expect(mockReportFindFirst).toHaveBeenCalledWith({
      where: {
        id: lostReportId,
        status: 'ACTIVE',
        moderationStatus: 'APPROVED',
        deletedAt: null,
      },
      select: expect.any(Object),
    });
    expect(mockReportFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: { not: lostReportId },
          type: 'FOUND',
          status: 'ACTIVE',
          moderationStatus: 'APPROVED',
          deletedAt: null,
        },
      }),
    );
    expect(mockMatchUpsert).toHaveBeenCalledWith({
      where: {
        lostReportId_foundReportId: {
          lostReportId,
          foundReportId,
        },
      },
      create: {
        lostReportId,
        foundReportId,
        score: expect.any(Number),
        status: 'SUGGESTED',
      },
      update: { score: expect.any(Number) },
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0].score).toBeGreaterThanOrEqual(35);
    expect(result.items[0].title).toBe(candidateReport.title);
  });

  it('normalizes pair orientation when the requested report is FOUND', async () => {
    mockReportFindFirst.mockResolvedValue({
      ...candidateReport,
      type: 'FOUND',
    });
    mockReportFindMany.mockResolvedValue([sourceReport]);

    await service.findCandidates(foundReportId);

    expect(mockReportFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ type: 'LOST' }),
      }),
    );
    expect(mockMatchUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          lostReportId_foundReportId: {
            lostReportId,
            foundReportId,
          },
        },
      }),
    );
  });

  it('does not expose inactive, pending, or deleted source reports', async () => {
    mockReportFindFirst.mockResolvedValue(null);

    await expect(service.findCandidates(lostReportId)).rejects.toThrow(
      NotFoundException,
    );
    expect(mockReportFindMany).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it('does not persist results when no candidate reaches the threshold', async () => {
    mockReportFindMany.mockResolvedValue([
      {
        ...candidateReport,
        title: 'Payung merah',
        description: 'Ditemukan di terminal bus.',
        category: 'Aksesoris',
        location: 'Bandung',
        eventDate: new Date('2026-02-01T10:00:00.000Z'),
      },
    ]);

    const result = await service.findCandidates(lostReportId);

    expect(result.items).toEqual([]);
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(mockMatchUpsert).not.toHaveBeenCalled();
  });
});
