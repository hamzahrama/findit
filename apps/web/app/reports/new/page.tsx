'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from '@/components/auth-provider';
import { createReport, uploadReportImage, type ReportType } from '@/lib/api';
import LocationPickerField from '@/components/location-picker-field';
import type { SelectedLocation } from '@/lib/location-picker';

const CATEGORIES = [
  'Elektronik',
  'Dompet & Tas',
  'Kunci',
  'Dokumen',
  'Aksesoris',
  'Lainnya',
];
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const MAX_IMAGE_COUNT = 5;

interface SelectedImage {
  file: File;
  previewUrl: string;
}

export default function CreateReportPage() {
  const router = useRouter();
  const { user, isLoading } = useAuth();

  const [type, setType] = useState<ReportType>('LOST');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [location, setLocation] = useState<SelectedLocation | null>(null);
  const [eventDate, setEventDate] = useState('');
  const [images, setImages] = useState<SelectedImage[]>([]);
  const previewUrls = useRef(new Set<string>());
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState('');
  const [createdReportId, setCreatedReportId] = useState('');

  useEffect(
    () => () => {
      previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
      previewUrls.current.clear();
    },
    [],
  );

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace('/login');
    }
  }, [isLoading, router, user]);

  function handleImageSelection(files: FileList | null) {
    if (!files?.length) return;

    const selected = Array.from(files);

    if (images.length + selected.length > MAX_IMAGE_COUNT) {
      setError(`Pilih maksimal ${MAX_IMAGE_COUNT} gambar.`);
      return;
    }

    const invalidFile = selected.find(
      (file) =>
        !ALLOWED_IMAGE_TYPES.includes(file.type) ||
        file.size <= 0 ||
        file.size > MAX_IMAGE_SIZE,
    );

    if (invalidFile) {
      setError(
        'Gunakan gambar JPEG, PNG, atau WebP dengan ukuran maksimal 5 MB per file.',
      );
      return;
    }

    setError('');
    const previews = selected.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      previewUrls.current.add(previewUrl);
      return { file, previewUrl };
    });
    setImages((current) => [...current, ...previews]);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    const cleanCategory = category.trim();
    const cleanLocation = location?.address.trim() ?? '';

    if (
      cleanTitle.length < 3 ||
      cleanDescription.length < 10 ||
      cleanCategory.length < 2 ||
      cleanLocation.length < 2 ||
      cleanLocation.length > 200 ||
      !location ||
      !eventDate
    ) {
      setError('Lengkapi semua informasi dengan benar sebelum mengirim.');
      return;
    }
    if (
      !Number.isFinite(location.latitude) ||
      location.latitude < -90 ||
      location.latitude > 90 ||
      !Number.isFinite(location.longitude) ||
      location.longitude < -180 ||
      location.longitude > 180
    ) {
      setError('Pilih titik lokasi yang valid sebelum mengirim laporan.');
      return;
    }

    setSubmitting(true);

    try {
      const uploadedImages = [];
      for (let index = 0; index < images.length; index += 1) {
        setProgress(`Mengunggah gambar ${index + 1} dari ${images.length}...`);
        uploadedImages.push(await uploadReportImage(images[index].file));
      }

      setProgress('Menyimpan laporan...');
      const report = await createReport({
        type,
        title: cleanTitle,
        description: cleanDescription,
        category: cleanCategory,
        location: cleanLocation,
        latitude: location.latitude,
        longitude: location.longitude,
        eventDate,
        images: uploadedImages,
      });

      previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
      previewUrls.current.clear();
      setImages([]);
      setCreatedReportId(report.id);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Laporan gagal dikirim. Silakan coba lagi.',
      );
    } finally {
      setSubmitting(false);
      setProgress('');
    }
  }

  if (isLoading || !user) {
    return (
      <main className="min-h-screen bg-gray-50/50">
        <div className="container-main py-16 text-center text-sm text-gray-500">
          {isLoading ? 'Memeriksa sesi...' : 'Mengalihkan ke halaman masuk...'}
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

      <section className="container-main max-w-3xl py-10 md:py-14">
        {createdReportId ? (
          <div
            className="rounded-2xl border border-emerald-200 bg-white p-8 text-center md:p-12"
            role="status"
          >
            <p className="text-sm font-semibold text-emerald-700">
              Laporan berhasil dibuat
            </p>
            <h1 className="mt-2 text-2xl font-bold text-gray-900">
              Laporanmu sedang ditinjau.
            </h1>
            <p className="mt-3 text-sm text-gray-600">
              Laporan akan tampil kepada komunitas FindIt setelah disetujui.
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Link href="/reports/my" className="primary-button w-auto">
                Lihat laporan saya
              </Link>
              <Link href="/" className="secondary-button">
                Kembali ke beranda
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-8">
              <p className="eyebrow">BANTU BARANG MENEMUKAN JALAN PULANG</p>
              <h1 className="mt-3 text-3xl font-bold tracking-tight text-gray-900">
                Buat laporan
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-gray-600">
                Ceritakan barang yang hilang atau ditemukan. Informasi yang
                jelas membantu orang lain mengenalinya.
              </p>
            </div>

            <form
              onSubmit={handleSubmit}
              className="space-y-7 rounded-2xl border border-gray-200 bg-white p-5 md:p-8"
            >
              <fieldset disabled={submitting} className="space-y-6">
                <legend className="form-label mb-3">Jenis laporan</legend>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { value: 'LOST' as const, label: 'Barang hilang' },
                    { value: 'FOUND' as const, label: 'Barang ditemukan' },
                  ].map((option) => (
                    <label
                      key={option.value}
                      className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4 text-sm font-semibold transition-colors focus-within:ring-2 focus-within:ring-blue-500 ${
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
                    placeholder="Contoh: Dompet kulit warna cokelat"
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
                      <option value="">Pilih kategori</option>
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

                <LocationPickerField
                  value={location}
                  onChange={setLocation}
                  disabled={submitting}
                />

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
                    placeholder="Jelaskan ciri-ciri barang dan informasi lain yang membantu."
                    className="form-input h-auto min-h-32 resize-y py-3"
                  />
                  <p className="mt-1 text-right text-xs text-gray-500">
                    {description.length}/2000
                  </p>
                </div>

                <div>
                  <label htmlFor="report-images" className="form-label">
                    Foto barang{' '}
                    <span className="font-normal text-gray-500">
                      (opsional)
                    </span>
                  </label>
                  <p className="mb-3 text-xs leading-5 text-gray-500">
                    Maksimal 5 foto. Format JPEG, PNG, atau WebP; ukuran tiap
                    foto maksimal 5 MB.
                  </p>
                  <input
                    id="report-images"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={images.length >= MAX_IMAGE_COUNT}
                    onChange={(event) => {
                      handleImageSelection(event.currentTarget.files);
                      event.currentTarget.value = '';
                    }}
                    className="block w-full text-sm text-gray-600 file:mr-4 file:rounded-lg file:border-0 file:bg-blue-50 file:px-4 file:py-2.5 file:font-semibold file:text-blue-700 hover:file:bg-blue-100 disabled:opacity-50"
                  />
                  {images.length > 0 && (
                    <ul
                      className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3"
                      aria-label="Pratinjau foto terpilih"
                    >
                      {images.map((image) => (
                        <li
                          key={image.previewUrl}
                          className="overflow-hidden rounded-xl border border-gray-200 bg-white"
                        >
                          <div className="relative aspect-square bg-gray-100">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={image.previewUrl}
                              alt={`Pratinjau ${image.file.name}`}
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2 p-2.5">
                            <span
                              className="min-w-0 truncate text-xs text-gray-600"
                              title={image.file.name}
                            >
                              {image.file.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                URL.revokeObjectURL(image.previewUrl);
                                previewUrls.current.delete(image.previewUrl);
                                setImages((current) =>
                                  current.filter(
                                    (item) =>
                                      item.previewUrl !== image.previewUrl,
                                  ),
                                );
                              }}
                              className="shrink-0 rounded px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                              aria-label={`Hapus foto ${image.file.name}`}
                            >
                              Hapus
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </fieldset>

              {error && (
                <div className="form-error" role="alert">
                  {error}
                </div>
              )}

              {progress && (
                <p
                  className="text-sm text-blue-700"
                  role="status"
                  aria-live="polite"
                >
                  {progress}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="primary-button"
              >
                {submitting ? 'Mengirim laporan...' : 'Kirim laporan'}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
