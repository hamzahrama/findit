import { describe, expect, it } from 'vitest';
import { scoreReportMatch } from './matching-score.js';

const lostReport = {
  type: 'LOST' as const,
  title: 'Dompet kulit cokelat',
  description: 'Ada kartu perpustakaan dengan nama pemilik di dalamnya.',
  category: 'Dompet & Tas',
  location: 'Perpustakaan Pusat, Depok',
  eventDate: new Date('2026-12-01T10:00:00.000Z'),
};

describe('scoreReportMatch', () => {
  it('scores matching category, keywords, nearby dates, and shared area', () => {
    expect(
      scoreReportMatch(lostReport, {
        type: 'FOUND',
        title: 'Dompet coklat ditemukan',
        description: 'Kartu perpustakaan masih ada di dalam.',
        category: 'Dompet & Tas',
        location: 'Depok, dekat perpustakaan',
        eventDate: new Date('2026-12-02T10:00:00.000Z'),
      }),
    ).toBeGreaterThanOrEqual(70);
  });

  it('does not score reports with the same type or no shared criteria', () => {
    const unrelated = {
      type: 'FOUND' as const,
      title: 'Payung merah',
      description: 'Ditemukan di terminal bus.',
      category: 'Aksesoris',
      location: 'Bandung',
      eventDate: new Date('2026-02-01T10:00:00.000Z'),
    };

    expect(scoreReportMatch(lostReport, { ...unrelated, type: 'LOST' })).toBe(
      0,
    );
    expect(scoreReportMatch(lostReport, unrelated)).toBe(0);
  });

  it('scores area text overlap even when exact location strings differ', () => {
    expect(
      scoreReportMatch(lostReport, {
        type: 'FOUND',
        title: 'Benda kulit',
        description: 'Ada kartu nama di dalam.',
        category: 'Lainnya',
        location: 'Depok Jawa Barat',
        eventDate: new Date('2026-12-02T10:00:00.000Z'),
      }),
    ).toBeGreaterThan(0);
  });
});
