'use client';

import Link from 'next/link';
import { useAuth } from '@/components/auth-provider';

export default function HomePage() {
  const { user, isLoading, logout } = useAuth();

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

          <nav className="flex items-center gap-3">
            {isLoading ? (
              <span className="text-sm text-gray-400">Memuat...</span>
            ) : user ? (
              <>
                <span className="hidden text-sm text-gray-600 sm:inline">
                  Halo, {user.name}
                </span>
                <button
                  onClick={handleLogout}
                  className="secondary-button"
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
        <div className="container-main grid items-center gap-12 py-24 md:grid-cols-2 md:py-32">
          <div>
            <span className="hero-tag">
              PLATFORM INFORMASI BARANG HILANG
            </span>

            <h1 className="hero-title mt-7">
              Barang hilang?
              <br />
              <span className="text-blue-600">
                Temukan kembali.
              </span>
            </h1>

            <p className="mt-6 max-w-lg text-lg leading-8 text-gray-600">
              FindIt membantu menghubungkan orang yang kehilangan
              barang dengan orang yang menemukannya. Satu informasi
              bisa membuat barang kembali ke pemiliknya.
            </p>

            <div className="mt-9 flex flex-wrap gap-4">
              {user ? (
                <button className="primary-button max-w-52">
                  Mulai jelajahi
                </button>
              ) : (
                <>
                  <Link href="/register" className="nav-button px-7 py-3">
                    Mulai sekarang →
                  </Link>
                  <Link href="/login" className="secondary-button px-7 py-3">
                    Masuk akun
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

      <section className="container-main py-20">
        <div className="text-center">
          <p className="eyebrow">MUDAH DAN PRAKTIS</p>
          <h2 className="section-title mt-3">
            Temukan barang dengan lebih mudah
          </h2>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {[
            {
              number: '01',
              title: 'Laporkan barang',
              description:
                'Bagikan informasi barang yang hilang atau ditemukan.',
            },
            {
              number: '02',
              title: 'Temukan kecocokan',
              description:
                'Telusuri informasi dan temukan barang yang sesuai.',
            },
            {
              number: '03',
              title: 'Kembalikan barang',
              description:
                'Hubungi pihak terkait dan bantu barang kembali.',
            },
          ].map((item) => (
            <article key={item.number} className="feature-card">
              <span className="feature-number">{item.number}</span>
              <h3 className="mt-5 text-lg font-semibold text-gray-900">
                {item.title}
              </h3>
              <p className="mt-3 text-sm leading-7 text-gray-600">
                {item.description}
              </p>
            </article>
          ))}
        </div>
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
