'use client';

import Link from 'next/link';
import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/auth-provider';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login } = useAuth();

  const isRegistered = searchParams.get('registered') === '1';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setLoading(true);

    try {
      await login(email, password);
      router.replace('/');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Login gagal.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-card">
      <Link href="/" className="brand">
        <span className="brand-icon">F</span>
        FindIt
      </Link>

      <div className="mt-8">
        <p className="eyebrow">SELAMAT DATANG KEMBALI</p>
        <h1 className="auth-title">Masuk ke akunmu</h1>
        <p className="auth-description">
          Temukan kembali barang yang hilang dan bantu orang lain.
        </p>
      </div>

      {isRegistered && (
        <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Akun berhasil dibuat. Silakan masuk dengan email dan passwordmu.
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-7 space-y-5">
        <div>
          <label htmlFor="email" className="form-label">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@email.com"
            className="form-input"
          />
        </div>

        <div>
          <label htmlFor="password" className="form-label">
            Password
          </label>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password"
              className="form-input pr-16"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-semibold text-gray-500 transition hover:bg-gray-100 hover:text-gray-800"
              aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
            >
              {showPassword ? 'Tutup' : 'Lihat'}
            </button>
          </div>
        </div>

        {error && (
          <div className="form-error flex items-start gap-2" role="alert">
            <span className="font-semibold">!</span>
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="primary-button"
        >
          {loading ? 'Memproses...' : 'Masuk'}
        </button>
      </form>

      <p className="mt-7 text-center text-sm text-gray-600">
        Belum punya akun?{' '}
        <Link href="/register" className="text-link">
          Daftar sekarang
        </Link>
      </p>

      <Link href="/" className="back-link">
        ← Kembali ke beranda
      </Link>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="auth-background">
      <Suspense
        fallback={
          <div className="auth-card text-center text-sm text-gray-500">
            Memuat halaman login...
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </main>
  );
}
