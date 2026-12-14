'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { NotificationBell } from '@/components/notification-bell';
import {
  fetchReports,
  type ReportItem,
  type ReportType,
  type ReportStatus,
} from '@/lib/api';
import { getReportEmptyState } from '@/lib/report-empty-state';

const CATEGORIES = [
  'Elektronik',
  'Dompet & Tas',
  'Kunci',
  'Dokumen',
  'Aksesoris',
  'Lainnya',
];

const PAGE_LIMIT = 9;

function formatDate(dateString: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(dateString));
  } catch {
    return dateString;
  }
}

function isDateInputValue(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function isReportStatus(value: string | null): value is ReportStatus {
  return value === 'ACTIVE' || value === 'RESOLVED' || value === 'CLOSED';
}

export default function HomePage() {
  const { user, isLoading, logout } = useAuth();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedType, setSelectedType] = useState<ReportType | ''>('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('');
  const [debouncedLocation, setDebouncedLocation] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<ReportStatus | ''>('');
  const [page, setPage] = useState(1);
  const [urlInitialized, setUrlInitialized] = useState(false);

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingReports, setLoadingReports] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const applyUrlFilters = () => {
      const params = new URLSearchParams(window.location.search);
      const query = params.get('q') ?? '';
      const type = params.get('type');
      const status = params.get('status');
      const dateFromParam = params.get('dateFrom');
      const dateToParam = params.get('dateTo');
      let nextDateFrom = isDateInputValue(dateFromParam) ? dateFromParam : '';
      let nextDateTo = isDateInputValue(dateToParam) ? dateToParam : '';

      if (nextDateFrom && nextDateTo && nextDateFrom > nextDateTo) {
        nextDateFrom = '';
        nextDateTo = '';
      }

      setSearchInput(query);
      setDebouncedQuery(query.trim());
      setSelectedType(type === 'LOST' || type === 'FOUND' ? type : '');
      setSelectedCategory(params.get('category') ?? '');
      setSelectedLocation(params.get('location') ?? '');
      setDebouncedLocation(params.get('location') ?? '');
      setDateFrom(nextDateFrom);
      setDateTo(nextDateTo);
      setSelectedStatus(isReportStatus(status) ? status : '');

      const requestedPage = Number(params.get('page'));
      setPage(
        Number.isSafeInteger(requestedPage) && requestedPage > 0
          ? requestedPage
          : 1,
      );
      setUrlInitialized(true);
    };

    applyUrlFilters();
    window.addEventListener('popstate', applyUrlFilters);
    return () => window.removeEventListener('popstate', applyUrlFilters);
  }, []);

  useEffect(() => {
    if (!urlInitialized) return;

    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput);
    }, 350);

    return () => clearTimeout(timer);
  }, [searchInput, urlInitialized]);

  useEffect(() => {
    if (!urlInitialized) return;

    const timer = setTimeout(() => {
      setDebouncedLocation(selectedLocation);
    }, 350);

    return () => clearTimeout(timer);
  }, [selectedLocation, urlInitialized]);

  useEffect(() => {
    if (!urlInitialized) return;

    const controller = new AbortController();

    fetchReports(
      {
        q: debouncedQuery,
        type: selectedType,
        category: selectedCategory,
        location: debouncedLocation,
        dateFrom,
        dateTo,
        status: selectedStatus,
        page,
        limit: PAGE_LIMIT,
      },
      controller.signal,
    )
      .then((result) => {
        setReports(result.items);
        setTotal(result.meta.total);
        setTotalPages(result.meta.totalPages);
        setError('');
        setLoadingReports(false);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setError(
          err instanceof Error ? err.message : 'Gagal memuat daftar laporan.',
        );
        setLoadingReports(false);
      });

    return () => controller.abort();
  }, [
    debouncedQuery,
    selectedType,
    selectedCategory,
    debouncedLocation,
    dateFrom,
    dateTo,
    selectedStatus,
    page,
    reloadKey,
    urlInitialized,
  ]);

  useEffect(() => {
    if (!urlInitialized) return;

    const params = new URLSearchParams();
    if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
    if (selectedType) params.set('type', selectedType);
    if (selectedCategory.trim())
      params.set('category', selectedCategory.trim());
    if (debouncedLocation.trim())
      params.set('location', debouncedLocation.trim());
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (selectedStatus) params.set('status', selectedStatus);
    if (page > 1) params.set('page', String(page));

    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    window.history.replaceState(window.history.state, '', nextUrl);
  }, [
    debouncedQuery,
    selectedType,
    selectedCategory,
    debouncedLocation,
    dateFrom,
    dateTo,
    selectedStatus,
    page,
    urlInitialized,
  ]);

  function handleResetFilters() {
    setSearchInput('');
    setDebouncedQuery('');
    setSelectedType('');
    setSelectedCategory('');
    setSelectedLocation('');
    setDebouncedLocation('');
    setDateFrom('');
    setDateTo('');
    setSelectedStatus('');
    setPage(1);
  }

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
    selectedType ||
    selectedCategory ||
    selectedLocation.trim() ||
    dateFrom ||
    dateTo ||
    selectedStatus ||
    page > 1,
  );
  const emptyState = getReportEmptyState(hasActiveFilters);

  async function handleLogout() {
    await logout();
  }

  return (
    <main className="min-h-screen bg-white">
      <header className="site-header">
        <div className="container-main flex h-20 items-center justify-between">
          <Link href="/" className="brand">
            <span className="brand-icon">F</span>
            FindIt
          </Link>

          <nav className="flex items-center gap-2 sm:gap-3">
            {isLoading ? (
              <span className="text-sm text-gray-400">Memuat...</span>
            ) : user ? (
              <>
                <span className="hidden text-sm text-gray-600 sm:inline">
                  Halo, {user.name}
                </span>
                <NotificationBell />
                {user.role === 'ADMIN' && (
                  <Link
                    href="/admin"
                    className="secondary-button !hidden md:!inline-flex"
                  >
                    Admin
                  </Link>
                )}
                <Link href="/reports/new" className="nav-button px-3 sm:px-5">
                  <span className="sm:hidden">Lapor</span>
                  <span className="hidden sm:inline">Buat laporan</span>
                </Link>
                <Link
                  href="/reports/my"
                  className="secondary-button !hidden sm:!inline-flex"
                >
                  Laporan saya
                </Link>
                <button
                  onClick={handleLogout}
                  className="secondary-button px-2 sm:px-4"
                >
                  Keluar
                </button>
              </>
            ) : (
              <>
                <Link href="/login" className="nav-link">
                  Masuk
                </Link>
                <Link href="/register" className="nav-button">
                  Daftar
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <section className="hero-section">
        <div className="container-main grid items-center gap-12 py-16 md:grid-cols-2 md:py-24">
          <div>
            <span className="hero-tag">PLATFORM INFORMASI BARANG HILANG</span>

            <h1 className="hero-title mt-7">
              Barang hilang?
              <br />
              <span className="text-blue-600">Temukan kembali.</span>
            </h1>

            <p className="mt-6 max-w-lg text-lg leading-8 text-gray-600">
              FindIt membantu menghubungkan orang yang kehilangan barang dengan
              orang yang menemukannya. Satu informasi bisa membuat barang
              kembali ke pemiliknya.
            </p>

            <div className="mt-9 flex flex-wrap gap-4">
              {user ? (
                <>
                  <a href="#explore" className="primary-button max-w-52">
                    Jelajahi laporan
                  </a>
                  <Link href="/dashboard" className="secondary-button">
                    Dashboard saya
                  </Link>
                </>
              ) : (
                <>
                  <a href="#explore" className="primary-button max-w-52">
                    Jelajahi laporan
                  </a>
                  <Link href="/register" className="secondary-button px-7 py-3">
                    Buat laporan
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="hero-visual">
            <div className="hero-illustration">
              <div className="illustration-icon">⌕</div>
              <p className="mt-5 text-xl font-semibold text-gray-900">
                Setiap barang punya cerita.
              </p>
              <p className="mt-2 text-sm text-gray-500">
                Bantu ceritanya berakhir dengan baik.
              </p>
              <div className="mt-8 grid grid-cols-2 gap-3">
                <div className="stat-card">
                  <span className="text-2xl">🔎</span>
                  <span className="mt-2 text-sm font-medium">Cari barang</span>
                </div>
                <div className="stat-card">
                  <span className="text-2xl">🤝</span>
                  <span className="mt-2 text-sm font-medium">Bantu sesama</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="explore" className="container-main py-16">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="eyebrow">JELAJAHI LAPORAN</p>
            <h2 className="section-title mt-2">Laporan barang terbaru</h2>
          </div>
          <p className="text-sm text-gray-500">
            Menampilkan {reports.length} dari {total} laporan
          </p>
        </div>

        <div className="mt-8 grid gap-4 rounded-2xl border border-gray-200 bg-gray-50/70 p-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0 lg:col-span-2">
            <label htmlFor="search-reports" className="form-label">
              Kata kunci
            </label>
            <input
              id="search-reports"
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder="Cari judul, deskripsi, atau lokasi..."
              className="form-input"
            />
          </div>

          <fieldset className="min-w-0 lg:col-span-2">
            <legend className="form-label">Jenis laporan</legend>
            <div className="flex flex-wrap items-center gap-2">
              {[
                { label: 'Semua', value: '' as const },
                { label: 'Kehilangan', value: 'LOST' as const },
                { label: 'Ditemukan', value: 'FOUND' as const },
              ].map((option) => {
                const active = selectedType === option.value;
                return (
                  <button
                    key={option.label}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedType(option.value);
                      setPage(1);
                    }}
                    className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'border border-gray-200 bg-white text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="min-w-0">
            <label htmlFor="filter-category" className="form-label">
              Kategori
            </label>
            <select
              id="filter-category"
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value);
                setPage(1);
              }}
              className="form-input"
            >
              <option value="">Semua kategori</option>
              {CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0">
            <label htmlFor="filter-location" className="form-label">
              Lokasi
            </label>
            <input
              id="filter-location"
              type="search"
              value={selectedLocation}
              onChange={(event) => {
                setSelectedLocation(event.target.value);
                setPage(1);
              }}
              placeholder="Filter lokasi"
              className="form-input"
            />
          </div>

          <div className="min-w-0">
            <label htmlFor="filter-date-from" className="form-label">
              Tanggal dari
            </label>
            <input
              id="filter-date-from"
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(event) => {
                setDateFrom(event.target.value);
                setPage(1);
              }}
              className="form-input"
            />
          </div>

          <div className="min-w-0">
            <label htmlFor="filter-date-to" className="form-label">
              Tanggal sampai
            </label>
            <input
              id="filter-date-to"
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => {
                setDateTo(event.target.value);
                setPage(1);
              }}
              className="form-input"
            />
          </div>

          <div className="min-w-0">
            <label htmlFor="filter-status" className="form-label">
              Status
            </label>
            <select
              id="filter-status"
              value={selectedStatus}
              onChange={(event) => {
                const status = event.target.value;
                setSelectedStatus(isReportStatus(status) ? status : '');
                setPage(1);
              }}
              className="form-input"
            >
              <option value="">Status aktif (default)</option>
              <option value="ACTIVE">Aktif</option>
              <option value="RESOLVED">Selesai</option>
              <option value="CLOSED">Ditutup</option>
            </select>
          </div>

          {hasActiveFilters && (
            <div className="flex items-center lg:col-span-4 lg:justify-end">
              <button
                type="button"
                onClick={handleResetFilters}
                className="secondary-button"
              >
                Reset filter
              </button>
            </div>
          )}
        </div>

        {loadingReports ? (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="animate-pulse rounded-2xl border border-gray-200 p-5"
              >
                <div className="h-44 rounded-xl bg-gray-100" />
                <div className="mt-4 h-4 w-24 rounded bg-gray-100" />
                <div className="mt-3 h-5 w-3/4 rounded bg-gray-100" />
                <div className="mt-2 h-4 w-full rounded bg-gray-100" />
                <div className="mt-2 h-4 w-2/3 rounded bg-gray-100" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
            <p className="text-sm font-medium text-red-700">{error}</p>
            <button
              type="button"
              onClick={() => {
                setLoadingReports(true);
                setError('');
                setReloadKey((prev) => prev + 1);
              }}
              className="secondary-button mt-4"
            >
              Coba lagi
            </button>
          </div>
        ) : reports.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-gray-200 bg-gray-50 p-10 text-center">
            <h3 className="text-base font-semibold text-gray-900">
              {emptyState.title}
            </h3>
            <p className="mt-2 text-sm text-gray-600">
              {emptyState.description}
            </p>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="secondary-button mt-5"
              >
                Reset filter
              </button>
            ) : (
              <Link
                href={user ? '/reports/new' : '/register'}
                className="primary-button mt-5 max-w-56"
              >
                Buat laporan
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {reports.map((report) => {
                const thumbnail = report.images[0]?.imageUrl;
                const isLost = report.type === 'LOST';

                return (
                  <article
                    key={report.id}
                    className="flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-sm"
                  >
                    <div className="relative h-44 w-full bg-gray-100">
                      {thumbnail ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={thumbnail}
                          alt={report.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-sm text-gray-400">
                          Tidak ada foto
                        </div>
                      )}

                      <span
                        className={`absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-semibold ${
                          isLost
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {isLost ? 'Kehilangan' : 'Ditemukan'}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col p-5">
                      <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
                        <span className="font-medium text-blue-600">
                          {report.category}
                        </span>
                        <span>{formatDate(report.eventDate)}</span>
                      </div>

                      <h3 className="mt-2 line-clamp-1 text-lg font-semibold text-gray-900">
                        <Link
                          href={`/reports/${report.id}`}
                          className="hover:text-blue-600 hover:underline"
                        >
                          {report.title}
                        </Link>
                      </h3>

                      <p className="mt-2 line-clamp-2 text-sm leading-6 text-gray-600">
                        {report.description}
                      </p>

                      <div className="mt-auto flex items-center justify-between border-t border-gray-100 pt-4 text-xs text-gray-500">
                        <span className="truncate">📍 {report.location}</span>
                        <span className="shrink-0 font-medium text-gray-700">
                          {report.user.name}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="mt-10 flex items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  className="secondary-button disabled:cursor-not-allowed disabled:opacity-50"
                >
                  ← Sebelumnya
                </button>
                <span className="text-sm font-medium text-gray-600">
                  Halaman {page} dari {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() =>
                    setPage((prev) => Math.min(totalPages, prev + 1))
                  }
                  className="secondary-button disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Berikutnya →
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <footer className="border-t border-gray-100 py-8">
        <div className="container-main flex flex-col justify-between gap-3 text-sm text-gray-500 sm:flex-row">
          <span>© 2026 FindIt. Informasi Barang Hilang.</span>
          <span>Dibuat untuk membantu sesama.</span>
        </div>
      </footer>
    </main>
  );
}
