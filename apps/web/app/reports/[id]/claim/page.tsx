'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/components/auth-provider';
import { ApiError, createClaim, fetchReportById, type ReportItem } from '@/lib/api';

function formatDate(dateString: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(dateString));
}

function claimErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return 'Sesi Anda berakhir. Masuk kembali untuk mengajukan klaim.';
    }
    if (error.status === 404) {
      return 'Laporan ini sudah tidak tersedia.';
    }
    if (error.status === 409) {
      return 'Anda sudah pernah mengajukan klaim untuk laporan ini.';
    }
    if (error.status === 400 && error.message.includes('own report')) {
      return 'Anda tidak dapat mengajukan klaim pada laporan sendiri.';
    }
    if (error.status === 400 && error.message.includes('found-item')) {
      return 'Klaim hanya dapat diajukan pada laporan barang ditemukan.';
    }
    if (error.status === 400 && error.message.includes('active reports')) {
      return 'Laporan ini sudah tidak aktif dan tidak menerima klaim.';
    }
  }

  return 'Klaim gagal dikirim. Periksa koneksi lalu coba lagi.';
}

function ReportClaimContent({ reportId }: { reportId: string }) {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();

  const [report, setReport] = useState<ReportItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [createdClaimId, setCreatedClaimId] = useState('');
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

    fetchReportById(reportId, controller.signal)
      .then((result) => {
        if (active) setReport(result);
      })
      .catch((err) => {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setError(
          err instanceof ApiError && err.status === 404
            ? 'Laporan ini sudah tidak tersedia.'
            : 'Gagal memuat laporan. Coba muat ulang halaman.',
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const cleanDescription = description.trim();
    if (cleanDescription.length < 10 || cleanDescription.length > 2000) {
      setError('Bukti kepemilikan harus terdiri dari 10 sampai 2000 karakter.');
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const claim = await createClaim(reportId, cleanDescription);
      setCreatedClaimId(claim.id);
    } catch (err) {
      setError(claimErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (authLoading || !user) {
    return (
      <main className="min-h-screen bg-gray-50/50">
        <div className="container-main py-16 text-center text-sm text-gray-500">
          {authLoading ? 'Memeriksa sesi...' : 'Mengalihkan ke halaman masuk...'}
        </div>
      </main>
    );
  }

  const unavailableReason = report
    ? report.user.id === user.id
      ? 'Anda tidak dapat mengajukan klaim pada laporan sendiri.'
      : report.type !== 'FOUND'
        ? 'Klaim hanya tersedia untuk laporan barang ditemukan.'
        : report.status !== 'ACTIVE'
          ? 'Laporan ini sudah tidak aktif dan tidak menerima klaim.'
          : ''
    : '';

  return (
    <main className="min-h-screen bg-gray-50/50">
      <header className="site-header">
        <div className="container-main flex h-20 items-center justify-between">
          <Link href="/" className="brand">
            <span className="brand-icon">F</span>
            FindIt
          </Link>
          <Link
            href={report ? `/reports/${report.id}` : '/'}
            className="secondary-button"
          >
            Kembali ke laporan
          </Link>
        </div>
      </header>

      <section className="container-main max-w-5xl py-10 md:py-14">
        {createdClaimId ? (
          <div
            className="rounded-2xl border border-emerald-200 bg-white p-8 text-center md:p-12"
            role="status"
          >
            <p className="text-sm font-semibold text-emerald-700">
              Klaim berhasil dikirim
            </p>
            <h1 className="mt-2 text-2xl font-bold text-gray-900">
              Bukti kepemilikan sudah diteruskan.
            </h1>
            <p className="mt-3 text-sm text-gray-600">
              Pemilik laporan dapat memeriksa bukti yang Anda berikan.
            </p>
            <Link
              href={`/claims/${createdClaimId}`}
              className="primary-button mt-7 w-auto"
            >
              Lihat status klaim
            </Link>
          </div>
        ) : loading ? (
          <div
            className="animate-pulse rounded-2xl border border-gray-200 bg-white p-8"
            aria-label="Memuat laporan"
          >
            <div className="h-7 w-2/3 rounded bg-gray-100" />
            <div className="mt-6 h-48 rounded-xl bg-gray-100" />
            <div className="mt-6 h-32 rounded-xl bg-gray-100" />
          </div>
        ) : error && !report ? (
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
            <Link href="/" className="secondary-button mt-5 ml-3">
              Kembali ke daftar laporan
            </Link>
          </div>
        ) : report ? (
          <>
            <div className="mb-8">
              <p className="eyebrow">VERIFIKASI KEPEMILIKAN</p>
              <h1 className="mt-3 text-3xl font-bold tracking-tight text-gray-900">
                Ajukan klaim
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-gray-600">
                Berikan detail yang membantu pemilik memastikan barang ini
                benar milik Anda.
              </p>
            </div>

            <div className="grid items-start gap-6 md:grid-cols-[0.8fr_1.2fr]">
              <aside className="rounded-2xl border border-gray-200 bg-white p-5 md:sticky md:top-6">
                <p className="text-xs font-semibold text-gray-500">
                  LAPORAN BARANG DITEMUKAN
                </p>
                <h2 className="mt-2 text-xl font-semibold text-gray-900">
                  {report.title}
                </h2>
                <p className="mt-2 text-sm text-gray-600">
                  {report.category} · {report.location}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Ditemukan {formatDate(report.eventDate)}
                </p>
                <p className="mt-4 whitespace-pre-line border-t border-gray-100 pt-4 text-sm leading-6 text-gray-600">
                  {report.description}
                </p>
              </aside>

              {unavailableReason ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
                  <h2 className="font-semibold text-amber-900">
                    Klaim tidak tersedia
                  </h2>
                  <p className="mt-2 text-sm text-amber-800">
                    {unavailableReason}
                  </p>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  className="rounded-2xl border border-gray-200 bg-white p-5 md:p-7"
                  aria-busy={submitting}
                >
                  <div className="rounded-xl border-l-4 border-blue-600 bg-blue-50 px-4 py-4">
                    <h2 className="text-sm font-semibold text-blue-950">
                      Jelaskan ciri khusus barang yang menunjukkan bahwa barang
                      tersebut milik Anda.
                    </h2>
                    <p className="mt-2 text-xs leading-5 text-blue-800">
                      Jangan sertakan kata sandi, nomor identitas, atau informasi
                      sensitif lainnya.
                    </p>
                  </div>

                  <div className="mt-6">
                    <label htmlFor="claim-evidence" className="form-label">
                      Bukti kepemilikan
                    </label>
                    <textarea
                      id="claim-evidence"
                      required
                      minLength={10}
                      maxLength={2000}
                      rows={7}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      placeholder="Contoh: Jelaskan tanda khusus yang tidak terlihat pada foto."
                      className="form-input h-auto min-h-40 resize-y py-3"
                      disabled={submitting}
                      aria-describedby="claim-evidence-help claim-evidence-count"
                    />
                    <div className="mt-2 flex justify-between gap-3 text-xs text-gray-500">
                      <p id="claim-evidence-help">
                        Masukkan 10–2000 karakter. Jawaban ini hanya dapat
                        dilihat oleh Anda dan pemilik laporan.
                      </p>
                      <p id="claim-evidence-count" className="shrink-0">
                        {description.length}/2000
                      </p>
                    </div>
                  </div>

                  {error && (
                    <div className="form-error mt-5" role="alert">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="primary-button mt-6"
                  >
                    {submitting ? 'Mengirim klaim...' : 'Kirim klaim'}
                  </button>
                </form>
              )}
            </div>
          </>
        ) : null}
      </section>
    </main>
  );
}

function ReportClaimRoute() {
  const params = useParams<{ id: string }>();
  const reportId = params?.id ?? '';

  return <ReportClaimContent key={reportId} reportId={reportId} />;
}

export default function ReportClaimPage() {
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
      <ReportClaimRoute />
    </Suspense>
  );
}
