'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import {
  closeMyReport,
  deleteMyReport,
  fetchMyReports,
  type ReportItem,
  type ReportStatus,
} from '@/lib/api';

const PAGE_LIMIT = 10;

const STATUS_LABELS: Record<ReportStatus, string> = {
  ACTIVE: 'Aktif',
  RESOLVED: 'Selesai',
  CLOSED: 'Ditutup',
};

const MODERATION_LABELS = {
  PENDING: 'Menunggu tinjauan',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
} as const;

export default function MyReportsPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [pendingId, setPendingId] = useState('');

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    }
  }, [authLoading, router, user]);

  useEffect(() => {
    if (authLoading || !user) return;

    let active = true;
    const controller = new AbortController();

    fetchMyReports({ page, limit: PAGE_LIMIT }, controller.signal)
      .then((result) => {
        if (!active) return;
        setReports(result.items);
        setTotal(result.meta.total);
        setTotalPages(result.meta.totalPages);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (
          !active ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }
        setError(
          err instanceof Error ? err.message : 'Gagal memuat laporan Anda.',
        );
        setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [authLoading, page, reloadKey, user]);

  async function handleClose(report: ReportItem) {
    const confirmed = window.confirm(
      `Tutup "${report.title}"? Laporan tidak lagi muncul di daftar publik aktif, tetapi tetap tersimpan di sini.`,
    );
    if (!confirmed) return;

    setPendingId(report.id);
    setActionError('');

    try {
      const updated = await closeMyReport(report.id);
      setReports((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Laporan gagal ditutup.',
      );
    } finally {
      setPendingId('');
    }
  }

  async function handleDelete(report: ReportItem) {
    const confirmed = window.confirm(
      `Hapus "${report.title}" dari daftar laporan Anda? Riwayat terkait tetap disimpan.`,
    );
    if (!confirmed) return;

    setPendingId(report.id);
    setActionError('');

    try {
      await deleteMyReport(report.id);
      if (reports.length === 1 && page > 1) {
        setPage((current) => current - 1);
      } else {
        setReloadKey((current) => current + 1);
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Laporan gagal dihapus.',
      );
    } finally {
      setPendingId('');
    }
  }

  if (authLoading || !user) {
    return (
      <main className="min-h-screen bg-gray-50/50">
        <div className="container-main py-16 text-center text-sm text-gray-500">
          {authLoading
            ? 'Memeriksa sesi...'
            : 'Mengalihkan ke halaman masuk...'}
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
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-gray-900">
              Laporan saya
            </h1>
            <p className="mt-2 text-sm text-gray-600">
              Kelola laporan yang Anda buat. Laporan ditutup tetap tersimpan di
              sini.
            </p>
          </div>
          <Link href="/reports/new" className="nav-button">
            Buat laporan
          </Link>
        </div>

        {actionError && (
          <div className="form-error mb-5" role="alert">
            {actionError}
          </div>
        )}

        {loading ? (
          <div className="space-y-4" aria-label="Memuat laporan">
            {Array.from({ length: 3 }).map((_, index) => (
              <div
                key={index}
                className="h-36 animate-pulse rounded-2xl border border-gray-200 bg-white"
              />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
            <p className="form-error" role="alert">
              {error}
            </p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setReloadKey((current) => current + 1);
              }}
              className="secondary-button mt-4"
            >
              Coba lagi
            </button>
          </div>
        ) : reports.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-white px-6 py-14 text-center">
            <h2 className="text-lg font-semibold text-gray-900">
              Belum ada laporan
            </h2>
            <p className="mt-2 text-sm text-gray-600">
              Laporan yang Anda buat akan muncul di halaman ini.
            </p>
            <Link href="/reports/new" className="nav-button mt-5">
              Buat laporan pertama
            </Link>
          </div>
        ) : (
          <>
            <p className="mb-4 text-sm text-gray-500">
              {total} {total === 1 ? 'laporan' : 'laporan'} Anda
            </p>

            <div className="space-y-4">
              {reports.map((report) => {
                const thumbnail = report.images[0]?.imageUrl;
                const isPending = pendingId === report.id;

                return (
                  <article
                    key={report.id}
                    className="grid gap-4 rounded-2xl border border-gray-200 bg-white p-4 sm:grid-cols-[128px_1fr] sm:gap-5 sm:p-5"
                  >
                    <div className="h-36 overflow-hidden rounded-xl bg-gray-100 sm:h-32">
                      {thumbnail ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumbnail}
                          alt={report.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-gray-400">
                          Tidak ada foto
                        </div>
                      )}
                    </div>

                    <div className="flex min-w-0 flex-col">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${
                            report.type === 'LOST'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {report.type === 'LOST' ? 'Kehilangan' : 'Ditemukan'}
                        </span>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${
                            report.status === 'ACTIVE'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {STATUS_LABELS[report.status]}
                        </span>
                        <span className="text-xs text-gray-500">
                          {report.category}
                        </span>
                        {report.moderationStatus && (
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${
                              report.moderationStatus === 'PENDING'
                                ? 'bg-amber-100 text-amber-800'
                                : report.moderationStatus === 'APPROVED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {MODERATION_LABELS[report.moderationStatus]}
                          </span>
                        )}
                      </div>

                      <h2 className="mt-2 truncate text-lg font-semibold text-gray-900">
                        {report.title}
                      </h2>
                      <p className="mt-1 line-clamp-2 text-sm text-gray-600">
                        {report.description}
                      </p>
                      <p className="mt-2 text-xs text-gray-500">
                        📍 {report.location}
                      </p>
                      {report.moderationStatus === 'REJECTED' &&
                        report.moderationReason && (
                          <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                            Alasan penolakan: {report.moderationReason}
                          </p>
                        )}

                      <div className="mt-4 flex flex-wrap gap-2 border-t border-gray-100 pt-4">
                        <Link
                          href={`/reports/${report.id}`}
                          className="secondary-button min-h-9 px-3 text-xs"
                        >
                          Lihat
                        </Link>
                        <Link
                          href={`/reports/my/${report.id}/edit`}
                          className="secondary-button min-h-9 px-3 text-xs"
                        >
                          Edit
                        </Link>
                        {report.type === 'FOUND' && (
                          <Link
                            href={`/reports/my/${report.id}/claims`}
                            className="secondary-button min-h-9 px-3 text-xs"
                          >
                            Lihat klaim
                          </Link>
                        )}
                        {report.status === 'ACTIVE' && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => void handleClose(report)}
                            className="secondary-button min-h-9 px-3 text-xs disabled:opacity-50"
                          >
                            {isPending ? 'Memproses...' : 'Tutup laporan'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => void handleDelete(report)}
                          className="min-h-9 rounded-lg px-3 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="mt-8 flex items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => {
                    setLoading(true);
                    setPage((current) => Math.max(1, current - 1));
                  }}
                  className="secondary-button disabled:cursor-not-allowed disabled:opacity-50"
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
                    setPage((current) => Math.min(totalPages, current + 1));
                  }}
                  className="secondary-button disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Berikutnya
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}
