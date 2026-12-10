export interface MatchableReport {
  type: 'LOST' | 'FOUND';
  title: string;
  description: string;
  category: string;
  location: string;
  eventDate: Date | string;
}

const KEYWORD_STOP_WORDS = new Set([
  'akan',
  'ada',
  'atau',
  'barang',
  'dan',
  'dari',
  'di',
  'ditemukan',
  'hilang',
  'ini',
  'itu',
  'ke',
  'pada',
  'saat',
  'saya',
  'sebuah',
  'yang',
]);

const LOCATION_STOP_WORDS = new Set([
  'belakang',
  'dekat',
  'depan',
  'gang',
  'jl',
  'jalan',
  'kecamatan',
  'kelurahan',
  'no',
  'nomor',
  'rt',
  'rw',
]);

function tokens(value: string, stopWords: Set<string>): Set<string> {
  const normalized = value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

  return new Set(
    normalized
      .split(/[^\p{L}\p{N}]+/u)
      .filter((token) => token.length >= 3 && !stopWords.has(token)),
  );
}

function jaccard(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) {
    if (right.has(token)) shared += 1;
  }
  return shared / (left.size + right.size - shared);
}

function locationOverlap(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) {
    if (right.has(token)) shared += 1;
  }
  return shared / Math.min(left.size, right.size);
}

function datePoints(left: Date | string, right: Date | string): number {
  const daysApart =
    Math.abs(new Date(left).getTime() - new Date(right).getTime()) / 86_400_000;

  if (daysApart <= 3) return 15;
  if (daysApart <= 14) return 10;
  if (daysApart <= 30) return 5;
  return 0;
}

export function scoreReportMatch(
  source: MatchableReport,
  candidate: MatchableReport,
): number {
  if (source.type === candidate.type) return 0;

  const categoryPoints =
    source.category.trim().toLocaleLowerCase() ===
    candidate.category.trim().toLocaleLowerCase()
      ? 30
      : 0;
  const keywords = Math.round(
    40 *
      jaccard(
        tokens(`${source.title} ${source.description}`, KEYWORD_STOP_WORDS),
        tokens(
          `${candidate.title} ${candidate.description}`,
          KEYWORD_STOP_WORDS,
        ),
      ),
  );
  const location = Math.round(
    15 *
      locationOverlap(
        tokens(source.location, LOCATION_STOP_WORDS),
        tokens(candidate.location, LOCATION_STOP_WORDS),
      ),
  );

  return (
    categoryPoints +
    keywords +
    datePoints(source.eventDate, candidate.eventDate) +
    location
  );
}
