'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/auth-provider';

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setLoading(true);

    try {
      await register(name, email, password);
      router.push('/login?registered=1');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Registrasi gagal.',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-background">
      <div className="auth-card">
        <Link href="/" className="brand">
          <span className="brand-icon">F</span>
          FindIt
        </Link>

        <div className="mt-9">
          <p className="eyebrow">GABUNG DENGAN FINDIT</p>
          <h1 className="auth-title">Buat akun baru</h1>
          <p className="auth-description">
            Mulai perjalanan menemukan dan mengembalikan barang.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div>
            <label htmlFor="name" className="form-label">
              Nama lengkap
            </label>
            <input
              id="name"
              type="text"
              autoComplete="name"
              minLength={2}
              maxLength={100}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama kamu"
              className="form-input"
            />
          </div>

          <div>
            <label htmlFor="email" className="form-label">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              maxLength={255}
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
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
              className="form-input"
            />
          </div>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="primary-button"
          >
            {loading ? 'Memproses...' : 'Buat akun'}
          </button>
        </form>

        <p className="mt-7 text-center text-sm text-gray-600">
          Sudah punya akun?{' '}
          <Link href="/login" className="text-link">
            Masuk
          </Link>
        </p>

        <Link href="/" className="back-link">
          ← Kembali ke beranda
        </Link>
      </div>
    </main>
  );
}
