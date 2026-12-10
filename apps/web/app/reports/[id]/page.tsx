'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import {
  ApiError,
  fetchMyReportById,
  fetchReportById,
  fetchReportMatches,
  type ReportMatchItem,
  type ReportItem,
} from '@/lib/api';

function formatDate(dateString: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(dateString));
  } catch {
    return dateString;
  }
}

function MatchRecommendations({ reportId }: { reportId: string }) {
  const [matches, setMatches] = useState<ReportMatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    fetchReportMatches(reportId, controller.signal)
      .then((result) => {
        if (active) setMatches(result.items);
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
            : 'Rekomendasi laporan gagal dimuat.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [reportId, reloadKey]);

  return (
    <section
      aria-labelledby="matches-heading"
      className="mt-8 border-t border-gray-200 pt-6"
    >
      <div>
        <h2
          id="matches-heading"
          className="text-xl font-semibold text-gray-900"
        >
          Laporan yang mungkin cocok
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          Berdasarkan kategori, detail barang, tanggal, dan area lokasi.
        </p>
      </div>

      {loading ? (
        <p className="mt-5 text-sm text-gray-500" role="status">
          Mencari laporan terkait...
        </p>
      ) : error ? (
        <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-700" role="alert">
            {error}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setError('');
              setReloadKey((current) => current + 1);
            }}
            className="secondary-button mt-3"
          >
            Coba lagi
          </button>
        </div>
      ) : matches.length === 0 ? (
        <p className="mt-5 text-sm text-gray-600">
          Belum ada laporan aktif yang cukup mirip.
        </p>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {matches.map((match) => {
            const image = match.images[0]?.imageUrl;
            return (
              <Link
                key={match.id}
                href={`/reports/${match.id}`}
                className="overflow-hidden rounded-xl border border-gray-200 bg-white transition hover:border-blue-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                <div className="h-36 bg-gray-100">
                  {image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={image}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-gray-500">
                      Tidak ada foto
                    </div>
                  )}
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-blue-700">
                      {match.category}
                    </span>
                    <span className="font-semibold text-emerald-700">
                      {match.score}% cocok
                    </span>
                  </div>
                  <h3 className="mt-2 line-clamp-1 font-semibold text-gray-900">
                    {match.title}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-sm text-gray-600">
                    {match.description}
                  </p>
                  <p className="mt-3 truncate text-xs text-gray-500">
                    {match.location}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

function ReportDetailContent({ reportId }: { reportId: string }) {
  const { user } = useAuth();

  const [report, setReport] = useState<ReportItem | null>(null);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [loading, setLoading] = useState(Boolean(reportId));
  const [notFound, setNotFound] = useState(!reportId);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    if (!reportId) {
      return () => {
        active = false;
        controller.abort();
      };
    }

    fetchReportById(reportId, controller.signal)
      .then((data) => {
        if (!active) return;
        setReport(data);
        setNotFound(false);
        setLoading(false);
      })
      .catch(async (err) => {
        if (
          !active ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }
        if (
          err instanceof ApiError &&
          (err.status === 404 || err.status === 400)
        ) {
          if (user) {
            try {
              const ownedReport = await fetchMyReportById(
                reportId,
                controller.signal,
              );
              if (!active) return;
              setReport(ownedReport);
              setNotFound(false);
            } catch (ownerError) {
              if (
                !active ||
                (ownerError instanceof DOMException &&
                  ownerError.name === 'AbortError')
              ) {
                return;
              }
              if (
                ownerError instanceof ApiError &&
                (ownerError.status === 404 || ownerError.status === 400)
              ) {
                setNotFound(true);
              } else {
                setError(
                  ownerError instanceof Error
                    ? ownerError.message
                    : 'Gagal memuat detail laporan.',
                );
              }
            }
          } else {
            setNotFound(true);
          }
        } else {
          setError(
            err instanceof Error ? err.message : 'Gagal memuat detail laporan.',
          );
        }
        setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [reportId, user]);

  const isOwner = Boolean(user && report && user.id === report.user.id);

  const canClaim =
    report?.type === 'FOUND' &&
    report.status === 'ACTIVE' &&
    report.moderationStatus !== 'PENDING' &&
    report.moderationStatus !== 'REJECTED' &&
    !isOwner;

  return (
    <main className="min-h-screen bg-gray-50/50">
      <header className="site-header">
        <div className="container-main flex h-20 items-center justify-between">
          <Link href="/" className="brand">
            <span className="brand-icon">F</span>
            FindIt
          </Link>

          <Link href="/" className="secondary-button">
            ← Kembali ke beranda
          </Link>
        </div>
      </header>

      <div className="container-main py-10">
        {loading ? (
          <div className="animate-pulse rounded-2xl border border-gray-200 bg-white p-6 md:p-8">
            <div className="grid gap-8 md:grid-cols-2">
              <div className="h-80 rounded-xl bg-gray-100" />
              <div className="space-y-4">
                <div className="h-6 w-28 rounded-full bg-gray-100" />
                <div className="h-8 w-3/4 rounded bg-gray-100" />
                <div className="h-4 w-1/2 rounded bg-gray-100" />
                <div className="h-24 w-full rounded bg-gray-100" />
              </div>
            </div>
          </div>
        ) : notFound ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-12 text-center">
            <p className="text-sm font-semibold text-blue-600">404</p>
            <h1 className="mt-2 text-2xl font-bold text-gray-900">
              Laporan tidak ditemukan
            </h1>
            <p className="mt-2 text-sm text-gray-500">
              Laporan yang Anda cari tidak tersedia atau ID tidak valid.
            </p>
            <Link href="/" className="nav-button mt-6 inline-flex">
              Kembali ke daftar laporan
            </Link>
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
            <p className="text-sm font-medium text-red-700">{error}</p>
            <Link href="/" className="secondary-button mt-4 inline-flex">
              Kembali ke beranda
            </Link>
          </div>
        ) : report ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-6 md:p-8">
            {isOwner && report.moderationStatus === 'PENDING' && (
              <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                Laporan ini sedang ditinjau dan belum terlihat oleh pengguna
                lain.
              </p>
            )}
            {isOwner &&
              report.moderationStatus === 'REJECTED' &&
              report.moderationReason && (
                <p className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                  Laporan ini belum disetujui. Alasan: {report.moderationReason}
                </p>
              )}
            <div className="grid gap-8 md:grid-cols-2">
              <div>
                <div className="relative h-80 w-full overflow-hidden rounded-xl bg-gray-100 sm:h-96">
                  {report.images.length > 0 ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={report.images[selectedImageIndex]?.imageUrl}
                      alt={report.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-sm text-gray-400">
                      Tidak ada foto
                    </div>
                  )}
                </div>

                {report.images.length > 1 && (
                  <div className="mt-3 grid grid-cols-5 gap-2">
                    {report.images.map((img, idx) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setSelectedImageIndex(idx)}
                        aria-label={`Lihat foto ${idx + 1} dari ${report.images.length}`}
                        aria-pressed={idx === selectedImageIndex}
                        className={`h-16 overflow-hidden rounded-lg border-2 transition ${
                          idx === selectedImageIndex
                            ? 'border-blue-600'
                            : 'border-transparent opacity-70 hover:opacity-100'
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={img.imageUrl}
                          alt={`${report.title} ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-col">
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
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                    {report.category}
                  </span>
                </div>

                <h1 className="mt-4 text-2xl font-bold text-gray-900 md:text-3xl">
                  {report.title}
                </h1>

                <div className="mt-4 space-y-2 text-sm text-gray-600">
                  <p>📍 Lokasi: {report.location}</p>
                  <p>📅 Tanggal kejadian: {formatDate(report.eventDate)}</p>
                  <p>👤 Pelapor: {report.user.name}</p>
                </div>

                <div className="mt-6 border-t border-gray-100 pt-5">
                  <h2 className="text-sm font-semibold text-gray-900">
                    Deskripsi
                  </h2>
                  <p className="mt-2 whitespace-pre-line text-sm leading-7 text-gray-600">
                    {report.description}
                  </p>
                </div>

                <div className="mt-auto pt-8">
                  {!user ? (
                    <Link
                      href="/login"
                      className="primary-button inline-flex text-center"
                    >
                      Masuk untuk mengajukan klaim
                    </Link>
                  ) : isOwner ? (
                    <button type="button" disabled className="primary-button">
                      Ini laporan Anda
                    </button>
                  ) : report.type !== 'FOUND' ? (
                    <button type="button" disabled className="primary-button">
                      Klaim hanya untuk barang ditemukan
                    </button>
                  ) : report.status !== 'ACTIVE' ? (
                    <button type="button" disabled className="primary-button">
                      Laporan ini tidak aktif
                    </button>
                  ) : canClaim ? (
                    <Link
                      href={`/reports/${report.id}/claim`}
                      className="primary-button"
                    >
                      Ajukan klaim
                    </Link>
                  ) : (
                    <button type="button" disabled className="primary-button">
                      Klaim tidak tersedia
                    </button>
                  )}
                </div>
              </div>
            </div>
            {report.status === 'ACTIVE' &&
              report.moderationStatus === 'APPROVED' && (
                <MatchRecommendations reportId={report.id} />
              )}
          </div>
        ) : null}
      </div>
    </main>
  );
}

function ReportDetailRoute() {
  const params = useParams<{ id: string }>();
  const reportId = params?.id ?? '';

  return <ReportDetailContent key={reportId} reportId={reportId} />;
}

export default function ReportDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gray-50/50">
          <div className="container-main py-10 text-center text-sm text-gray-500">
            Memuat detail laporan...
          </div>
        </main>
      }
    >
      <ReportDetailRoute />
    </Suspense>
  );
}
