'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import {
  fetchModerationReports,
  type ReportItem,
  type ReportModerationStatus,
} from '@/lib/api';

const PAGE_LIMIT = 20;

const STATUS_LABELS: Record<ReportModerationStatus, string> = {
  PENDING: 'Menunggu tinjauan',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
};

function AdminDashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoading: authLoading } = useAuth();
  const selectedStatus = searchParams.get('status') ?? 'PENDING';
  const status: ReportModerationStatus | undefined =
    selectedStatus === 'ALL'
      ? undefined
      : selectedStatus === 'APPROVED' || selectedStatus === 'REJECTED'
        ? selectedStatus
        : 'PENDING';

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!authLoading && (!user || user.role !== 'ADMIN')) {
      router.replace(user ? '/' : '/login');
    }
  }, [authLoading, router, user]);

  useEffect(() => {
    if (authLoading || user?.role !== 'ADMIN') return;

    let active = true;
    const controller = new AbortController();
    fetchModerationReports(
      { status, page, limit: PAGE_LIMIT },
      controller.signal,
    )
      .then((result) => {
        if (!active) return;
        setReports(result.items);
        setTotal(result.meta.total);
        setTotalPages(result.meta.totalPages);
        setError('');
      })
      .catch((fetchError) => {
        if (
          !active ||
          (fetchError instanceof DOMException &&
            fetchError.name === 'AbortError')
        ) {
          return;
        }
        setError(
          fetchError instanceof Error
            ? fetchError.message
            : 'Daftar laporan gagal dimuat.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [authLoading, page, reloadKey, status, user]);

  function changeStatus(value: string) {
    setLoading(true);
    setPage(1);
    const params = new URLSearchParams(searchParams.toString());
    params.set('status', value);
    router.replace(`/admin${params.size ? `?${params.toString()}` : ''}`);
  }

  if (authLoading || !user || user.role !== 'ADMIN') {
    return (
      <main className="min-h-screen bg-gray-50/50">
        <div className="container-main py-16 text-center text-sm text-gray-500">
          Memeriksa akses admin...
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
          <Link href="/" className="secondary-button">
            Kembali ke beranda
          </Link>
        </div>
      </header>

      <section className="container-main py-10 md:py-14">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="eyebrow">RUANG ADMIN</p>
            <h1 className="section-title mt-2">Moderasi laporan</h1>
            <p className="mt-2 text-sm text-gray-600">
              Tinjau laporan sebelum ditampilkan kepada komunitas.
            </p>
          </div>
          <label className="grid gap-1.5 text-sm font-medium text-gray-700">
            Tampilkan
            <select
              value={status ?? 'ALL'}
              onChange={(event) => changeStatus(event.target.value)}
              className="form-input min-w-48"
            >
              <option value="PENDING">Menunggu tinjauan</option>
              <option value="APPROVED">Disetujui</option>
              <option value="REJECTED">Ditolak</option>
              <option value="ALL">Semua laporan</option>
            </select>
          </label>
        </div>

        <p className="mt-7 text-sm text-gray-500">
          {total} {total === 1 ? 'laporan' : 'laporan'}
        </p>

        {loading ? (
          <div className="mt-4 space-y-3" aria-label="Memuat laporan">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="h-28 animate-pulse rounded-xl border border-gray-200 bg-white"
              />
            ))}
          </div>
        ) : error ? (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-6">
            <p className="form-error" role="alert">
              {error}
            </p>
            <button
              type="button"
              onClick={() => setReloadKey((value) => value + 1)}
              className="secondary-button mt-4"
            >
              Coba lagi
            </button>
          </div>
        ) : reports.length === 0 ? (
          <div className="mt-4 rounded-xl border border-gray-200 bg-white px-6 py-12 text-center">
            <h2 className="text-lg font-semibold text-gray-900">
              Tidak ada laporan
            </h2>
            <p className="mt-2 text-sm text-gray-600">
              {status === 'PENDING'
                ? 'Semua laporan sudah ditinjau.'
                : 'Belum ada laporan pada pilihan ini.'}
            </p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
            {reports.map((report) => (
              <Link
                key={report.id}
                href={`/admin/reports/${report.id}`}
                className="flex flex-col gap-3 p-4 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-blue-600 sm:flex-row sm:items-center sm:justify-between sm:px-5"
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-gray-900">
                    {report.title}
                  </span>
                  <span className="mt-1 block text-sm text-gray-500">
                    {report.type === 'LOST' ? 'Kehilangan' : 'Ditemukan'} ·{' '}
                    {report.category} · {report.user.name}
                  </span>
                </span>
                <span
                  className={`w-fit shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
                    report.moderationStatus === 'PENDING'
                      ? 'bg-amber-100 text-amber-800'
                      : report.moderationStatus === 'APPROVED'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                  }`}
                >
                  {report.moderationStatus
                    ? STATUS_LABELS[report.moderationStatus]
                    : 'Status tidak tersedia'}
                </span>
              </Link>
            ))}
          </div>
        )}

        {!loading && totalPages > 1 && (
          <div className="mt-7 flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => {
                setLoading(true);
                setPage((value) => Math.max(1, value - 1));
              }}
              className="secondary-button disabled:opacity-50"
            >
              Sebelumnya
            </button>
            <span className="text-sm text-gray-600">
              Halaman {page} dari {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => {
                setLoading(true);
                setPage((value) => Math.min(totalPages, value + 1));
              }}
              className="secondary-button disabled:opacity-50"
            >
              Berikutnya
            </button>
          </div>
        )}
      </section>
    </main>
  );
}

export default function AdminDashboardPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gray-50/50">
          <div className="container-main py-16 text-center text-sm text-gray-500">
            Memuat moderasi...
          </div>
        </main>
      }
    >
      <AdminDashboardContent />
    </Suspense>
  );
}
