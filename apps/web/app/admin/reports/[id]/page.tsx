'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/components/auth-provider';
import {
  approveReport,
  fetchModerationReport,
  rejectReport,
  type ReportItem,
} from '@/lib/api';

const STATUS_LABELS = {
  PENDING: 'Menunggu tinjauan',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
} as const;

function AdminModerationDetailContent({ reportId }: { reportId: string }) {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const [report, setReport] = useState<ReportItem | null>(null);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!authLoading && (!user || user.role !== 'ADMIN')) {
      router.replace(user ? '/' : '/login');
    }
  }, [authLoading, router, user]);

  useEffect(() => {
    if (authLoading || user?.role !== 'ADMIN' || !reportId) return;

    let active = true;
    const controller = new AbortController();
    fetchModerationReport(reportId, controller.signal)
      .then((result) => {
        if (active) setReport(result);
      })
      .catch((fetchError) => {
        if (
          active &&
          !(
            fetchError instanceof DOMException &&
            fetchError.name === 'AbortError'
          )
        ) {
          setError(
            fetchError instanceof Error
              ? fetchError.message
              : 'Detail laporan gagal dimuat.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [authLoading, reportId, user]);

  async function handleApprove() {
    if (!report) return;
    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      setReport(await approveReport(report.id));
      setSuccess('Laporan disetujui dan kini dapat dilihat publik.');
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : 'Laporan gagal disetujui.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!report) return;
    if (reason.trim().length < 3) {
      setError('Alasan penolakan harus berisi minimal 3 karakter.');
      return;
    }

    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      setReport(await rejectReport(report.id, reason.trim()));
      setReason('');
      setSuccess('Laporan ditolak dan alasan disimpan.');
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : 'Laporan gagal ditolak.',
      );
    } finally {
      setSubmitting(false);
    }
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
          <Link href="/admin?status=PENDING" className="secondary-button">
            Kembali ke daftar
          </Link>
        </div>
      </header>

      <section className="container-main max-w-4xl py-10 md:py-14">
        {loading ? (
          <div className="h-80 animate-pulse rounded-xl border border-gray-200 bg-white" />
        ) : error && !report ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6">
            <p className="form-error" role="alert">
              {error}
            </p>
            <Link href="/admin" className="secondary-button mt-4 inline-flex">
              Kembali ke daftar
            </Link>
          </div>
        ) : report ? (
          <>
            <div className="mb-6">
              <p className="eyebrow">TINJAUAN LAPORAN</p>
              <h1 className="section-title mt-2">{report.title}</h1>
              <p className="mt-2 text-sm text-gray-600">
                Dikirim oleh {report.user.name} · {report.category}
              </p>
            </div>

            {success && (
              <div
                className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
                role="status"
              >
                {success}
              </div>
            )}
            {error && (
              <div className="form-error mb-4" role="alert">
                {error}
              </div>
            )}

            <article className="rounded-xl border border-gray-200 bg-white p-5 md:p-7">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                  {report.type === 'LOST' ? 'Kehilangan' : 'Ditemukan'}
                </span>
                <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                  {report.location}
                </span>
                {report.moderationStatus && (
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
                    {STATUS_LABELS[report.moderationStatus]}
                  </span>
                )}
              </div>

              {report.images.length > 0 && (
                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {report.images.map((image) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={image.id}
                      src={image.imageUrl}
                      alt={report.title}
                      className="aspect-square w-full rounded-lg bg-gray-100 object-cover"
                    />
                  ))}
                </div>
              )}

              <h2 className="mt-6 text-sm font-semibold text-gray-900">
                Deskripsi
              </h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-7 text-gray-600">
                {report.description}
              </p>
              {report.moderationReason && (
                <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800">
                  Alasan sebelumnya: {report.moderationReason}
                </p>
              )}

              {report.moderationStatus === 'PENDING' ? (
                <div className="mt-7 grid gap-6 border-t border-gray-100 pt-6 md:grid-cols-2">
                  <div>
                    <h2 className="font-semibold text-gray-900">
                      Setujui laporan
                    </h2>
                    <p className="mt-1 text-sm text-gray-600">
                      Laporan akan tampil di daftar publik.
                    </p>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleApprove()}
                      className="primary-button mt-4 w-full"
                    >
                      {submitting ? 'Menyimpan...' : 'Setujui laporan'}
                    </button>
                  </div>

                  <form onSubmit={handleReject}>
                    <label htmlFor="rejection-reason" className="form-label">
                      Tolak dengan alasan
                    </label>
                    <textarea
                      id="rejection-reason"
                      required
                      minLength={3}
                      maxLength={1000}
                      rows={3}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      className="form-input h-auto resize-y py-3"
                      placeholder="Jelaskan apa yang perlu diperbaiki."
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="secondary-button mt-3 w-full border-red-200 text-red-700 hover:bg-red-50"
                    >
                      {submitting ? 'Menyimpan...' : 'Tolak laporan'}
                    </button>
                  </form>
                </div>
              ) : (
                <p className="mt-7 border-t border-gray-100 pt-5 text-sm text-gray-600">
                  Keputusan moderasi sudah tersimpan.
                </p>
              )}
            </article>
          </>
        ) : null}
      </section>
    </main>
  );
}

function AdminModerationDetailRoute() {
  const params = useParams<{ id: string }>();
  const reportId = params?.id ?? '';
  return <AdminModerationDetailContent reportId={reportId} />;
}

export default function AdminModerationDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gray-50/50">
          <div className="container-main py-16 text-center text-sm text-gray-500">
            Memuat laporan...
          </div>
        </main>
      }
    >
      <AdminModerationDetailRoute />
    </Suspense>
  );
}
