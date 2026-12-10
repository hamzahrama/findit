'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/components/auth-provider';
import {
  ApiError,
  approveClaim,
  confirmHandoverAsClaimant,
  confirmHandoverAsOwner,
  fetchClaimById,
  fetchClaimHandover,
  fetchMyReportById,
  rejectClaim,
  type ClaimHandover,
  type ClaimDetail,
  type ClaimStatus,
} from '@/lib/api';

const STATUS_LABELS: Record<ClaimStatus, string> = {
  PENDING: 'Menunggu pemeriksaan',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
  CANCELLED: 'Dibatalkan',
};

const HANDOVER_STATUS_LABELS: Record<ClaimHandover['status'], string> = {
  PENDING: 'Menunggu konfirmasi kedua pihak',
  OWNER_CONFIRMED: 'Pemilik telah mengonfirmasi',
  CLAIMANT_CONFIRMED: 'Pengklaim telah mengonfirmasi',
  COMPLETED: 'Serah terima selesai',
  CANCELLED: 'Serah terima dibatalkan',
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

function detailErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) {
    return 'Sesi Anda berakhir. Masuk kembali untuk melihat klaim.';
  }
  if (error instanceof ApiError && error.status === 404) {
    return 'Klaim tidak ditemukan atau Anda tidak memiliki akses.';
  }
  return 'Gagal memuat detail klaim. Coba lagi.';
}

function decisionErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) {
    return 'Sesi Anda berakhir. Masuk kembali sebelum memutuskan klaim.';
  }
  if (error instanceof ApiError && error.status === 404) {
    return 'Klaim tidak ditemukan atau Anda tidak memiliki izin untuk memutuskan.';
  }
  if (error instanceof ApiError && error.status === 409) {
    return 'Status klaim berubah atau laporan sudah memiliki klaim disetujui. Status terbaru sedang dimuat.';
  }
  return 'Keputusan gagal disimpan. Coba lagi.';
}

function handoverErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) {
    return 'Sesi Anda berakhir. Masuk kembali untuk mengonfirmasi serah terima.';
  }
  if (error instanceof ApiError && error.status === 404) {
    return 'Serah terima tidak ditemukan atau Anda tidak memiliki akses.';
  }
  if (error instanceof ApiError && error.status === 409) {
    return 'Serah terima hanya dapat dikonfirmasi untuk klaim yang disetujui dan laporan yang aktif.';
  }
  return 'Status serah terima gagal diperbarui. Coba lagi.';
}

function ClaimDetailContent({ claimId }: { claimId: string }) {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();

  const [claim, setClaim] = useState<ClaimDetail | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [ownershipChecked, setOwnershipChecked] = useState(false);
  const [ownershipError, setOwnershipError] = useState(false);
  const [handover, setHandover] = useState<ClaimHandover | null>(null);
  const [loadedHandoverKey, setLoadedHandoverKey] = useState('');
  const [handoverError, setHandoverError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [reason, setReason] = useState('');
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

    async function loadClaim() {
      try {
        const result = await fetchClaimById(claimId, controller.signal);
        if (!active) return;
        setClaim(result);
        setHandover(null);
        setHandoverError('');
        setIsOwner(false);
        setOwnershipChecked(false);
        setOwnershipError(false);

        try {
          await fetchMyReportById(result.report.id, controller.signal);
          if (active) {
            setIsOwner(true);
            setOwnershipChecked(true);
          }
        } catch (ownerError) {
          if (!active || (ownerError instanceof DOMException && ownerError.name === 'AbortError')) {
            return;
          }
          if (!(ownerError instanceof ApiError && ownerError.status === 404)) {
            setOwnershipError(true);
          }
          setOwnershipChecked(true);
        }
      } catch (err) {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setError(detailErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadClaim();

    return () => {
      active = false;
      controller.abort();
    };
  }, [authLoading, claimId, reloadKey, user]);

  const approvedClaimId =
    claim?.status === 'APPROVED' ? claim.id : null;
  const handoverRequestKey = approvedClaimId
    ? `${approvedClaimId}:${reloadKey}`
    : '';
  const handoverLoading = Boolean(
    approvedClaimId && loadedHandoverKey !== handoverRequestKey,
  );

  useEffect(() => {
    if (authLoading || !user || !approvedClaimId) return;

    let active = true;
    const controller = new AbortController();

    fetchClaimHandover(approvedClaimId, controller.signal)
      .then((result) => {
        if (active) {
          setHandover(result);
          setHandoverError('');
        }
      })
      .catch((errorValue) => {
        if (
          !active ||
          (errorValue instanceof DOMException &&
            errorValue.name === 'AbortError')
        ) {
          return;
        }
        setHandoverError(handoverErrorMessage(errorValue));
      })
      .finally(() => {
        if (active) setLoadedHandoverKey(handoverRequestKey);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [approvedClaimId, authLoading, handoverRequestKey, reloadKey, user]);

  async function handleApprove() {
    if (!claim || !isOwner || claim.status !== 'PENDING' || actionLoading) return;
    if (!window.confirm('Setujui klaim ini?')) return;

    setActionLoading(true);
    setError('');
    setNotice('');

    try {
      const result = await approveClaim(claim.id);
      setClaim((current) =>
        current ? { ...current, status: result.status } : current,
      );
      setNotice('Klaim disetujui.');
    } catch (err) {
      const message = decisionErrorMessage(err);
      if (err instanceof ApiError && err.status === 409) {
        try {
          const latest = await fetchClaimById(claim.id);
          setClaim(latest);
          setError(message);
        } catch (refreshError) {
          setError(`${message} ${detailErrorMessage(refreshError)}`);
        }
      } else {
        setError(message);
      }
    } finally {
      setActionLoading(false);
    }
  }

  async function handleReject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!claim || !isOwner || claim.status !== 'PENDING' || actionLoading) return;

    const cleanReason = reason.trim();
    if (cleanReason.length < 3 || cleanReason.length > 1000) {
      setError('Alasan penolakan harus terdiri dari 3 sampai 1000 karakter.');
      return;
    }

    setActionLoading(true);
    setError('');
    setNotice('');

    try {
      const result = await rejectClaim(claim.id, cleanReason);
      setClaim((current) =>
        current
          ? {
              ...current,
              status: result.status,
              rejectionReason: result.rejectionReason ?? cleanReason,
            }
          : current,
      );
      setShowRejectForm(false);
      setNotice('Klaim ditolak dan alasan sudah disimpan.');
    } catch (err) {
      const message = decisionErrorMessage(err);
      if (err instanceof ApiError && err.status === 409) {
        try {
          const latest = await fetchClaimById(claim.id);
          setClaim(latest);
          setError(message);
        } catch (refreshError) {
          setError(`${message} ${detailErrorMessage(refreshError)}`);
        }
      } else {
        setError(message);
      }
    } finally {
      setActionLoading(false);
    }
  }

  async function handleHandoverConfirmation() {
    if (
      !claim ||
      !handover ||
      !ownershipChecked ||
      ownershipError ||
      actionLoading ||
      handover.status === 'COMPLETED'
    ) {
      return;
    }

    if (
      (isOwner && handover.ownerConfirmedAt) ||
      (!isOwner && handover.claimantConfirmedAt)
    ) {
      return;
    }

    setActionLoading(true);
    setError('');
    setNotice('');

    try {
      const updated = isOwner
        ? await confirmHandoverAsOwner(claim.id)
        : await confirmHandoverAsClaimant(claim.id);
      setHandover(updated);

      if (updated.status === 'COMPLETED') {
        setClaim((current) =>
          current
            ? {
                ...current,
                report: { ...current.report, status: 'RESOLVED' },
              }
            : current,
        );
        setNotice('Serah terima selesai. Laporan ditandai selesai.');
      } else {
        setNotice('Konfirmasi tersimpan. Menunggu konfirmasi pihak lain.');
      }
    } catch (handoverError) {
      setError(handoverErrorMessage(handoverError));
    } finally {
      setActionLoading(false);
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

  return (
    <main className="min-h-screen bg-gray-50/50">
      <header className="site-header">
        <div className="container-main flex h-20 items-center justify-between">
          <Link href="/" className="brand">
            <span className="brand-icon">F</span>
            FindIt
          </Link>
          <Link
            href={
              claim && isOwner
                ? `/reports/my/${claim.report.id}/claims`
                : claim
                  ? `/reports/${claim.report.id}`
                  : '/reports/my'
            }
            className="secondary-button"
          >
            Kembali ke laporan
          </Link>
        </div>
      </header>

      <section className="container-main max-w-3xl py-10 md:py-14">
        {loading ? (
          <div
            className="animate-pulse rounded-2xl border border-gray-200 bg-white p-7"
            aria-label="Memuat detail klaim"
          >
            <div className="h-7 w-1/2 rounded bg-gray-100" />
            <div className="mt-6 h-32 rounded-xl bg-gray-100" />
            <div className="mt-5 h-24 rounded-xl bg-gray-100" />
          </div>
        ) : error && !claim ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
            <p className="form-error" role="alert">{error}</p>
            {error.includes('Masuk kembali') ? (
              <Link href="/login" className="primary-button mt-5 w-auto">
                Masuk
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setError('');
                  setOwnershipError(false);
                  setIsOwner(false);
                  setReloadKey((current) => current + 1);
                }}
                className="secondary-button mt-5"
              >
                Coba lagi
              </button>
            )}
          </div>
        ) : claim ? (
          <>
            <div className="mb-7 flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="eyebrow">DETAIL KLAIM</p>
                <h1 className="mt-3 text-3xl font-bold tracking-tight text-gray-900">
                  {claim.report.title}
                </h1>
                <p className="mt-2 text-sm text-gray-600">
                  Diajukan oleh {claim.claimant.name} pada {formatDate(claim.createdAt)}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1.5 text-sm font-semibold ${statusStyle(claim.status)}`}
              >
                {STATUS_LABELS[claim.status]}
              </span>
            </div>

            <div className="space-y-5 rounded-2xl border border-gray-200 bg-white p-5 md:p-7">
              <Link
                href={`/claims/${claim.id}/messages`}
                className="secondary-button w-full sm:w-auto"
              >
                Buka percakapan
              </Link>

              <section>
                <h2 className="text-sm font-semibold text-gray-700">
                  Bukti kepemilikan
                </h2>
                <p className="mt-2 rounded-xl border-l-4 border-blue-600 bg-blue-50 px-4 py-4 text-sm leading-7 text-blue-950">
                  {claim.description}
                </p>
              </section>

              {claim.rejectionReason && (
                <section className="rounded-xl border border-red-200 bg-red-50 px-4 py-4">
                  <h2 className="text-sm font-semibold text-red-900">
                    Alasan penolakan
                  </h2>
                  <p className="mt-2 whitespace-pre-line text-sm leading-6 text-red-800">
                    {claim.rejectionReason}
                  </p>
                </section>
              )}

              {claim.status === 'APPROVED' && (
                <section className="border-t border-gray-100 pt-5">
                  <h2 className="text-sm font-semibold text-gray-700">
                    Serah terima barang
                  </h2>
                  {handoverLoading ? (
                    <p className="mt-2 text-sm text-gray-500" role="status">
                      Memuat status serah terima...
                    </p>
                  ) : handoverError ? (
                    <div className="mt-3" role="alert">
                      <p className="text-sm text-red-700">{handoverError}</p>
                      <button
                        type="button"
                        onClick={() => setReloadKey((current) => current + 1)}
                        className="secondary-button mt-3"
                      >
                        Coba lagi
                      </button>
                    </div>
                  ) : handover ? (
                    <>
                      <p className="mt-2 text-sm font-medium text-gray-900">
                        {HANDOVER_STATUS_LABELS[handover.status]}
                      </p>
                      <div className="mt-3 grid gap-2 text-sm text-gray-600 sm:grid-cols-2">
                        <p>
                          Pemilik:{' '}
                          {handover.ownerConfirmedAt
                            ? 'Sudah mengonfirmasi'
                            : 'Menunggu konfirmasi'}
                        </p>
                        <p>
                          Pengklaim:{' '}
                          {handover.claimantConfirmedAt
                            ? 'Sudah mengonfirmasi'
                            : 'Menunggu konfirmasi'}
                        </p>
                      </div>
                      {ownershipChecked &&
                        !ownershipError &&
                        handover.status !== 'COMPLETED' &&
                        !(isOwner
                          ? handover.ownerConfirmedAt
                          : handover.claimantConfirmedAt) && (
                          <button
                            type="button"
                            onClick={() => void handleHandoverConfirmation()}
                            disabled={actionLoading}
                            className="primary-button mt-4 w-auto disabled:opacity-50"
                          >
                            {actionLoading
                              ? 'Menyimpan...'
                              : isOwner
                                ? 'Konfirmasi serah terima'
                                : 'Konfirmasi barang diterima'}
                          </button>
                        )}
                    </>
                  ) : (
                    <p className="mt-2 text-sm text-gray-500" role="status">
                      Status serah terima belum tersedia.
                    </p>
                  )}
                </section>
              )}

              {error && (
                <div className="form-error" role="alert">
                  {error}
                </div>
              )}
              {notice && (
                <div
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
                  role="status"
                >
                  {notice}
                </div>
              )}
              {ownershipError && (
                <p className="text-sm text-amber-800" role="status">
                  Hak pemilik belum dapat diverifikasi. Aksi pemilik dan serah terima dinonaktifkan.
                </p>
              )}

              {isOwner && claim.status === 'PENDING' && !ownershipError && (
                <div className="border-t border-gray-100 pt-5">
                  {showRejectForm ? (
                    <form onSubmit={handleReject} className="space-y-4">
                      <div>
                        <label htmlFor="rejection-reason" className="form-label">
                          Alasan penolakan
                        </label>
                        <textarea
                          id="rejection-reason"
                          required
                          minLength={3}
                          maxLength={1000}
                          rows={4}
                          value={reason}
                          onChange={(event) => setReason(event.target.value)}
                          className="form-input h-auto min-h-28 resize-y py-3"
                          disabled={actionLoading}
                        />
                        <p className="mt-1 text-right text-xs text-gray-500">
                          {reason.length}/1000
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="submit"
                          disabled={actionLoading}
                          className="rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-50"
                        >
                          {actionLoading ? 'Menyimpan...' : 'Kirim penolakan'}
                        </button>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => {
                            setShowRejectForm(false);
                            setError('');
                          }}
                          className="secondary-button"
                        >
                          Batal
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => void handleApprove()}
                        className="primary-button w-auto"
                      >
                        {actionLoading ? 'Memproses...' : 'Setujui klaim'}
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => setShowRejectForm(true)}
                        className="secondary-button border-red-200 text-red-700 hover:bg-red-50"
                      >
                        Tolak klaim
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        ) : null}
      </section>
    </main>
  );
}

function ClaimDetailRoute() {
  const params = useParams<{ id: string }>();
  const claimId = params?.id ?? '';

  return <ClaimDetailContent key={claimId} claimId={claimId} />;
}

export default function ClaimDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gray-50/50">
          <div className="container-main py-16 text-center text-sm text-gray-500">
            Memuat detail klaim...
          </div>
        </main>
      }
    >
      <ClaimDetailRoute />
    </Suspense>
  );
}
