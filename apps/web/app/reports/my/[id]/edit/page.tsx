'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/components/auth-provider';
import {
  ApiError,
  fetchMyReportById,
  updateMyReport,
  type ReportItem,
  type ReportType,
} from '@/lib/api';

const CATEGORIES = [
  'Elektronik',
  'Dompet & Tas',
  'Kunci',
  'Dokumen',
  'Aksesoris',
  'Lainnya',
];

function EditReportContent({ reportId }: { reportId: string }) {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();

  const [report, setReport] = useState<ReportItem | null>(null);
  const [type, setType] = useState<ReportType>('LOST');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [loading, setLoading] = useState(Boolean(reportId));
  const [notFound, setNotFound] = useState(!reportId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    }
  }, [authLoading, router, user]);

  useEffect(() => {
    if (authLoading || !user || !reportId) return;

    let active = true;
    const controller = new AbortController();

    fetchMyReportById(reportId, controller.signal)
      .then((data) => {
        if (!active) return;
        setReport(data);
        setType(data.type);
        setTitle(data.title);
        setDescription(data.description);
        setCategory(data.category);
        setLocation(data.location);
        setEventDate(new Date(data.eventDate).toISOString().slice(0, 10));
        setNotFound(false);
        setLoading(false);
      })
      .catch((err) => {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
        } else {
          setError(
            err instanceof Error
              ? err.message
              : 'Gagal memuat laporan untuk diedit.',
          );
        }
        setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [authLoading, reportId, user]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');

    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    const cleanCategory = category.trim();
    const cleanLocation = location.trim();

    if (
      cleanTitle.length < 3 ||
      cleanDescription.length < 10 ||
      cleanCategory.length < 2 ||
      cleanLocation.length < 2 ||
      !eventDate
    ) {
      setError('Lengkapi semua informasi dengan benar sebelum menyimpan.');
      return;
    }

    setSaving(true);
    try {
      const updated = await updateMyReport(reportId, {
        type,
        title: cleanTitle,
        description: cleanDescription,
        category: cleanCategory,
        location: cleanLocation,
        eventDate,
      });
      setReport(updated);
      setSuccess('Perubahan laporan berhasil disimpan.');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Laporan gagal diperbarui.',
      );
    } finally {
      setSaving(false);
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
          <Link href="/reports/my" className="secondary-button">
            Kembali ke laporan saya
          </Link>
        </div>
      </header>

      <section className="container-main max-w-3xl py-10 md:py-14">
        {loading ? (
          <div className="animate-pulse rounded-2xl border border-gray-200 bg-white p-8">
            <div className="h-7 w-48 rounded bg-gray-100" />
            <div className="mt-7 h-12 rounded bg-gray-100" />
            <div className="mt-5 h-32 rounded bg-gray-100" />
          </div>
        ) : notFound ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center">
            <h1 className="text-xl font-bold text-gray-900">
              Laporan tidak ditemukan
            </h1>
            <p className="mt-2 text-sm text-gray-600">
              Laporan mungkin sudah dihapus atau bukan milik akun Anda.
            </p>
            <Link href="/reports/my" className="nav-button mt-5">
              Kembali ke laporan saya
            </Link>
          </div>
        ) : error && !report ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
            <p className="form-error" role="alert">{error}</p>
            <Link href="/reports/my" className="secondary-button mt-4">
              Kembali ke laporan saya
            </Link>
          </div>
        ) : report ? (
          <>
            <div className="mb-7">
              <h1 className="text-3xl font-bold tracking-tight text-gray-900">
                Edit laporan
              </h1>
              <p className="mt-2 text-sm text-gray-600">
                Perbarui informasi laporan Anda. Foto yang sudah terpasang tetap dipertahankan.
              </p>
            </div>

            <form
              onSubmit={handleSubmit}
              className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 md:p-8"
            >
              <fieldset disabled={saving} className="space-y-6">
                <legend className="form-label mb-3">Jenis laporan</legend>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { value: 'LOST' as const, label: 'Barang hilang' },
                    { value: 'FOUND' as const, label: 'Barang ditemukan' },
                  ].map((option) => (
                    <label
                      key={option.value}
                      className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4 text-sm font-semibold focus-within:ring-2 focus-within:ring-blue-500 ${
                        type === option.value
                          ? 'border-blue-600 bg-blue-50 text-blue-800'
                          : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="type"
                        value={option.value}
                        checked={type === option.value}
                        onChange={() => setType(option.value)}
                        className="accent-blue-600"
                      />
                      {option.label}
                    </label>
                  ))}
                </div>

                <div>
                  <label htmlFor="report-title" className="form-label">
                    Nama barang
                  </label>
                  <input
                    id="report-title"
                    type="text"
                    required
                    minLength={3}
                    maxLength={150}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    className="form-input"
                  />
                </div>

                <div className="grid gap-6 sm:grid-cols-2">
                  <div>
                    <label htmlFor="report-category" className="form-label">
                      Kategori
                    </label>
                    <select
                      id="report-category"
                      required
                      value={category}
                      onChange={(event) => setCategory(event.target.value)}
                      className="form-input"
                    >
                      {CATEGORIES.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="event-date" className="form-label">
                      Tanggal kejadian
                    </label>
                    <input
                      id="event-date"
                      type="date"
                      required
                      value={eventDate}
                      onChange={(event) => setEventDate(event.target.value)}
                      className="form-input"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="report-location" className="form-label">
                    Lokasi
                  </label>
                  <input
                    id="report-location"
                    type="text"
                    required
                    minLength={2}
                    maxLength={200}
                    value={location}
                    onChange={(event) => setLocation(event.target.value)}
                    className="form-input"
                  />
                </div>

                <div>
                  <label htmlFor="report-description" className="form-label">
                    Deskripsi
                  </label>
                  <textarea
                    id="report-description"
                    required
                    minLength={10}
                    maxLength={2000}
                    rows={5}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    className="form-input h-auto min-h-32 resize-y py-3"
                  />
                </div>
              </fieldset>

              {error && (
                <div className="form-error" role="alert">
                  {error}
                </div>
              )}
              {success && (
                <p className="text-sm text-emerald-700" role="status">
                  {success}
                </p>
              )}

              <div className="flex flex-col gap-3 sm:flex-row">
                <button
                  type="submit"
                  disabled={saving}
                  className="primary-button"
                >
                  {saving ? 'Menyimpan...' : 'Simpan perubahan'}
                </button>
                <Link
                  href={`/reports/${report.id}`}
                  className="secondary-button"
                >
                  Lihat laporan
                </Link>
              </div>
            </form>
          </>
        ) : null}
      </section>
    </main>
  );
}

function EditReportRoute() {
  const params = useParams<{ id: string }>();
  const reportId = params?.id ?? '';

  return <EditReportContent key={reportId} reportId={reportId} />;
}

export default function EditReportPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gray-50/50">
          <div className="container-main py-10 text-center text-sm text-gray-500">
            Memuat laporan...
          </div>
        </main>
      }
    >
      <EditReportRoute />
    </Suspense>
  );
}
