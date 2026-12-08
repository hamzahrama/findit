'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '@/components/auth-provider';
import {
  ApiError,
  fetchClaimById,
  fetchClaimMessages,
  sendClaimMessage,
  type ClaimDetail,
  type ClaimMessage,
} from '@/lib/api';

const MAX_MESSAGE_LENGTH = 2000;

function formatMessageDate(dateString: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(dateString));
}

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) {
    return 'Sesi Anda berakhir. Masuk kembali untuk membuka percakapan.';
  }
  if (error instanceof ApiError && error.status === 404) {
    return 'Percakapan tidak ditemukan atau Anda tidak memiliki akses.';
  }
  return 'Percakapan gagal dimuat. Coba lagi.';
}

function ConversationContent({ claimId }: { claimId: string }) {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();

  const [claim, setClaim] = useState<ClaimDetail | null>(null);
  const [messages, setMessages] = useState<ClaimMessage[]>([]);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sendError, setSendError] = useState('');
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

    Promise.all([
      fetchClaimById(claimId, controller.signal),
      fetchClaimMessages(claimId, controller.signal),
    ])
      .then(([claimData, messageData]) => {
        if (!active) return;
        setClaim(claimData);
        setMessages(messageData);
        setError('');
      })
      .catch((err) => {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [authLoading, claimId, reloadKey, user]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const cleanContent = content.trim();
    if (!cleanContent || cleanContent.length > MAX_MESSAGE_LENGTH) {
      setSendError('Pesan wajib diisi dan maksimal 2000 karakter.');
      return;
    }

    setSubmitting(true);
    setSendError('');

    try {
      const sent = await sendClaimMessage(claimId, cleanContent);
      setMessages((current) =>
        current.some((message) => message.id === sent.id)
          ? current
          : [...current, sent],
      );
      setContent('');
    } catch (err) {
      setSendError(
        err instanceof ApiError && err.status === 404
          ? 'Percakapan tidak ditemukan atau Anda tidak memiliki akses.'
          : err instanceof ApiError && err.status === 400
            ? 'Pesan tidak valid. Isi pesan dan coba lagi.'
            : 'Pesan gagal dikirim. Periksa koneksi lalu coba lagi.',
      );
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

  return (
    <main className="min-h-screen bg-gray-50/50">
      <header className="site-header">
        <div className="container-main flex h-20 items-center justify-between">
          <Link href="/" className="brand">
            <span className="brand-icon">F</span>
            FindIt
          </Link>
          <Link href={`/claims/${claimId}`} className="secondary-button">
            Kembali ke klaim
          </Link>
        </div>
      </header>

      <section className="container-main max-w-3xl py-8 md:py-12">
        {loading ? (
          <div
            className="animate-pulse rounded-2xl border border-gray-200 bg-white p-6"
            aria-label="Memuat percakapan"
          >
            <div className="h-6 w-1/2 rounded bg-gray-100" />
            <div className="mt-8 h-20 w-2/3 rounded-xl bg-gray-100" />
            <div className="ml-auto mt-5 h-20 w-2/3 rounded-xl bg-gray-100" />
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
                  setReloadKey((current) => current + 1);
                }}
                className="secondary-button mt-5"
              >
                Coba lagi
              </button>
            )}
          </div>
        ) : claim ? (
          <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
            <div className="border-b border-gray-100 px-5 py-5 md:px-7">
              <p className="text-sm font-semibold text-blue-700">
                Percakapan klaim
              </p>
              <h1 className="mt-1 text-xl font-bold text-gray-900">
                {claim.report.title}
              </h1>
              <p className="mt-1 text-sm text-gray-600">
                {claim.claimant.name} dan {claim.report.owner.name}
              </p>
            </div>

            <div
              className="max-h-[min(60vh,640px)] min-h-72 space-y-4 overflow-y-auto bg-gray-50/70 px-4 py-6 sm:px-6"
              role="log"
              aria-label="Riwayat pesan"
              aria-live="polite"
              aria-relevant="additions text"
            >
              {messages.length === 0 ? (
                <div className="flex min-h-60 items-center justify-center">
                  <p className="max-w-sm text-center text-sm leading-6 text-gray-500">
                    Belum ada pesan. Mulai percakapan untuk mengatur langkah
                    berikutnya terkait barang ini.
                  </p>
                </div>
              ) : (
                messages.map((message) => {
                  const isOwnMessage = message.sender.id === user.id;

                  return (
                    <article
                      key={message.id}
                      className={`flex ${isOwnMessage ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-2xl px-4 py-3 sm:max-w-[75%] ${
                          isOwnMessage
                            ? 'rounded-br-md bg-blue-600 text-white'
                            : 'rounded-bl-md border border-gray-200 bg-white text-gray-800'
                        }`}
                      >
                        <p
                          className={`mb-1 text-xs font-semibold ${
                            isOwnMessage ? 'text-blue-100' : 'text-blue-700'
                          }`}
                        >
                          {isOwnMessage ? 'Anda' : message.sender.name}
                        </p>
                        <p className="whitespace-pre-wrap break-words text-sm leading-6">
                          {message.content}
                        </p>
                        <time
                          dateTime={message.createdAt}
                          className={`mt-2 block text-right text-[11px] ${
                            isOwnMessage ? 'text-blue-100' : 'text-gray-500'
                          }`}
                        >
                          {formatMessageDate(message.createdAt)}
                        </time>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleSubmit}
              className="border-t border-gray-100 bg-white p-4 sm:p-5"
              aria-busy={submitting}
            >
              <label htmlFor="conversation-message" className="form-label">
                Tulis pesan
              </label>
              <textarea
                id="conversation-message"
                required
                maxLength={MAX_MESSAGE_LENGTH}
                rows={3}
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="Sampaikan pesan terkait klaim atau serah terima barang."
                className="form-input h-auto min-h-24 resize-y py-3"
                disabled={submitting}
                aria-describedby="message-count"
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <p id="message-count" className="text-xs text-gray-500">
                  {content.length}/{MAX_MESSAGE_LENGTH}
                </p>
                <button
                  type="submit"
                  disabled={submitting || !content.trim()}
                  className="primary-button w-auto"
                >
                  {submitting ? 'Mengirim...' : 'Kirim pesan'}
                </button>
              </div>
              {sendError && (
                <p className="form-error mt-3" role="alert">
                  {sendError}
                </p>
              )}
            </form>
          </div>
        ) : null}
      </section>
    </main>
  );
}

function ConversationRoute() {
  const params = useParams<{ id: string }>();
  const claimId = params?.id ?? '';

  return <ConversationContent key={claimId} claimId={claimId} />;
}

export default function ConversationPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-gray-50/50">
          <div className="container-main py-16 text-center text-sm text-gray-500">
            Memuat percakapan...
          </div>
        </main>
      }
    >
      <ConversationRoute />
    </Suspense>
  );
}
