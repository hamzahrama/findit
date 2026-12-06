'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import {
  ApiError,
  fetchClaimsForReport,
  type ClaimStatus,
  type ClaimsForReportResponse,
} from '@/lib/api';

const STATUS_LABELS: Record<ClaimStatus, string> = {
  PENDING: 'Menunggu pemeriksaan',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
  CANCELLED: 'Dibatalkan',
};

function statusStyle(status: ClaimStatus): string {
  if (status === 'PENDING') return 'bg-amber-100 text-amber-800';
  if (status === 'APPROVED') return 'bg-emerald-100 text-emerald-800';
  if (status === 'REJECTED') return 'bg-red-100 text-red-800';
  return 'bg-gray-100 text-gray-700';
}

function formatDate(dateString: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(dateString));
}

function ReportClaimsContent({ reportId }: { reportId: string }) {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();

  const [data, setData] = useState<ClaimsForReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    }
  }, [authLoading, router, user]);

  useEffect(() => {
    if (authLoading || !user) return;

    let active = true;
    const controller = new AbortController();

    fetchClaimsForReport(reportId, controller.signal)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setError(
          err instanceof ApiError && err.status === 404
            ? 'Laporan tidak ditemukan atau Anda tidak memiliki akses.'
            : 'Gagal memuat klaim. Coba lagi.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [authLoading, reloadKey, reportId, user]);

  if (authLoading || !user) {
    return (
      <main className="min-h-screen bg-gray-50/50">
        <div className="container-main py-16 text-center text-sm text-gray-500">
          {authLoading ? 'Memeriksa sesi...' : 'Mengalihkan ke halaman masuk...'}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50/50">
      <header className="site-header">
        <div className="container-main flex h-20 items-center justify-between">
          <Link href="/" className="brand">
            <span className="brand-icon">F</span>
            FindIt
          </Link>
          <Link href="/reports/my" className="secondary-button">
            Kembali ke laporan saya
          </Link>
        </div>
      </header>

      <section className="container-main max-w-4xl py-10 md:py-14">
        {loading ? (
          <div className="space-y-4" aria-label="Memuat daftar klaim">
            <div className="h-24 animate-pulse rounded-2xl bg-gray-200" />
            <div className="h-28 animate-pulse rounded-2xl bg-gray-200" />
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
            <p className="form-error" role="alert">{error}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setError('');
                setReloadKey((current) => current + 1);
              }}
              className="secondary-button mt-5"
            >
              Coba lagi
            </button>
          </div>
        ) : data ? (
          <>
            <div className="mb-8">
              <p className="eyebrow">PEMERIKSAAN KLAIM</p>
              <h1 className="mt-3 text-3xl font-bold tracking-tight text-gray-900">
                Klaim untuk {data.report.title}
              </h1>
              <p className="mt-2 text-sm text-gray-600">
                Periksa bukti kepemilikan sebelum mengambil keputusan.
              </p>
            </div>

            {data.items.length === 0 ? (
              <div className="rounded-2xl border border-gray-200 bg-white px-6 py-14 text-center">
                <h2 className="text-lg font-semibold text-gray-900">
                  Belum ada klaim
                </h2>
                <p className="mt-2 text-sm text-gray-600">
                  Klaim yang diajukan untuk laporan ini akan tampil di sini.
                </p>
              </div>
            ) : (
              <ul className="space-y-3">
                {data.items.map((claim) => (
                  <li key={claim.id}>
                    <Link
                      href={`/claims/${claim.id}`}
                      className="group flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-5 transition-colors hover:border-blue-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="font-semibold text-gray-900 group-hover:text-blue-800">
                          Klaim dari {claim.claimant.name}
                        </p>
                        <p className="mt-1 text-sm text-gray-500">
                          Diajukan {formatDate(claim.createdAt)}
                        </p>
                      </div>
                      <span
                        className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${statusStyle(claim.status)}`}
                      >
                        {STATUS_LABELS[claim.status]}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </section>
    </main>
  );
}

function ReportClaimsRoute() {
  const params = useParams<{ id: string }>();
  const reportId = params?.id ?? '';

  return <ReportClaimsContent key={reportId} reportId={reportId} />;
}

export default function ReportClaimsPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gray-50/50">
          <div className="container-main py-16 text-center text-sm text-gray-500">
            Memuat daftar klaim...
          </div>
        </main>
      }
    >
      <ReportClaimsRoute />
    </Suspense>
  );
}
