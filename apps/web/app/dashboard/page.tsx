'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { NotificationBell } from '@/components/notification-bell';
import { fetchUserDashboard, type UserDashboard } from '@/lib/api';

const STAT_LABELS = [
  { key: 'totalReports', label: 'Laporan saya' },
  { key: 'activeReports', label: 'Laporan aktif' },
  { key: 'claimsSubmitted', label: 'Klaim diajukan' },
  { key: 'returnedItems', label: 'Barang dikembalikan' },
] as const;

function formatActivityDate(dateString: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(dateString));
}

export default function DashboardPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const [dashboard, setDashboard] = useState<UserDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, router, user]);

  useEffect(() => {
    if (authLoading || !user) return;

    let active = true;
    const controller = new AbortController();
    fetchUserDashboard(controller.signal)
      .then((result) => {
        if (!active) return;
        setDashboard(result);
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
            : 'Dashboard gagal dimuat.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [authLoading, reloadKey, user]);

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
        <div className="container-main flex h-20 items-center justify-between gap-3">
          <Link href="/" className="brand">
            <span className="brand-icon">F</span>
            FindIt
          </Link>
          <nav className="flex items-center gap-3">
            <NotificationBell />
            <Link href="/reports/my" className="secondary-button px-3 sm:px-4">
              Laporan saya
            </Link>
            <Link
              href="/"
              className="secondary-button hidden px-3 sm:inline-flex sm:px-4"
            >
              Jelajahi
            </Link>
          </nav>
        </div>
      </header>

      <section className="container-main py-10 sm:py-14">
        <div>
          <p className="eyebrow">RINGKASAN AKUN</p>
          <h1 className="section-title mt-2">Halo, {user.name}</h1>
          <p className="mt-2 text-sm text-gray-600">
            Laporan, klaim, dan pengembalian barang Anda.
          </p>
        </div>

        {loading ? (
          <div
            className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            aria-label="Memuat ringkasan akun"
          >
            {STAT_LABELS.map((stat) => (
              <div
                key={stat.key}
                className="animate-pulse rounded-2xl border border-gray-200 bg-white p-5"
              >
                <div className="h-4 w-32 rounded bg-gray-100" />
                <div className="mt-4 h-8 w-12 rounded bg-gray-100" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
            <p className="text-sm font-medium text-red-700" role="alert">
              {error}
            </p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setError('');
                setReloadKey((current) => current + 1);
              }}
              className="secondary-button mt-4"
            >
              Coba lagi
            </button>
          </div>
        ) : dashboard ? (
          <>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STAT_LABELS.map((stat) => (
                <article
                  key={stat.key}
                  className="rounded-2xl border border-gray-200 bg-white p-5"
                >
                  <h2 className="text-sm font-medium text-gray-600">
                    {stat.label}
                  </h2>
                  <p className="mt-3 text-3xl font-bold tracking-tight text-gray-900">
                    {dashboard.stats[stat.key]}
                  </p>
                </article>
              ))}
            </div>

            <section className="mt-10">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold text-gray-900">
                    Aktivitas terbaru
                  </h2>
                  <p className="mt-1 text-sm text-gray-600">
                    Perubahan terbaru pada akun Anda.
                  </p>
                </div>
                <Link
                  href="/notifications"
                  className="text-sm font-semibold text-blue-700 hover:underline"
                >
                  Semua notifikasi
                </Link>
              </div>

              {dashboard.recentActivity.length === 0 ? (
                <div className="mt-5 rounded-2xl border border-gray-200 bg-white p-8 text-center">
                  <p className="font-semibold text-gray-900">
                    Belum ada aktivitas
                  </p>
                  <p className="mt-2 text-sm text-gray-600">
                    Laporan, klaim, dan pembaruan akan muncul di sini.
                  </p>
                </div>
              ) : (
                <ol className="mt-5 divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
                  {dashboard.recentActivity.map((activity) => (
                    <li
                      key={activity.id}
                      className="flex flex-col gap-1 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-5 sm:p-5"
                    >
                      <div className="min-w-0">
                        <h3 className="font-semibold text-gray-900">
                          <Link
                            href={activity.href}
                            className="rounded-sm hover:text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                          >
                            {activity.title}
                          </Link>
                        </h3>
                        <p className="mt-1 break-words text-sm text-gray-600">
                          {activity.description}
                        </p>
                      </div>
                      <time
                        className="shrink-0 text-xs text-gray-500"
                        dateTime={activity.createdAt}
                      >
                        {formatActivityDate(activity.createdAt)}
                      </time>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>
        ) : null}
      </section>
    </main>
  );
}
