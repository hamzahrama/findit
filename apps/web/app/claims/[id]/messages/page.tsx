'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { io } from 'socket.io-client';
import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { useAuth } from '@/components/auth-provider';
import {
  API_SOCKET_URL,
  ApiError,
  fetchClaimById,
  fetchClaimMessages,
  getAccessToken,
  refreshAccessToken,
  sendClaimMessage,
  type ClaimDetail,
  type ClaimMessage,
} from '@/lib/api';

const MAX_MESSAGE_LENGTH = 2000;

type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

function mergeMessages(
  current: ClaimMessage[],
  incoming: ClaimMessage[],
): ClaimMessage[] {
  const messages = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) messages.set(message.id, message);

  return [...messages.values()].sort(
    (first, second) =>
      new Date(first.createdAt).getTime() -
        new Date(second.createdAt).getTime() ||
      first.id.localeCompare(second.id),
  );
}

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
  const [syncError, setSyncError] = useState('');
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('connecting');
  const [reloadKey, setReloadKey] = useState(0);
  const socketRef = useRef<ReturnType<typeof io> | null>(null);
  const roomJoinedRef = useRef(false);
  const messageEndRef = useRef<HTMLDivElement>(null);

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
        setMessages((current) => mergeMessages(current, messageData));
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

  useEffect(() => {
    if (authLoading || !user || !claimId) return;

    let active = true;
    let refreshingToken = false;
    const socket = io(API_SOCKET_URL, {
      autoConnect: false,
      reconnection: true,
      retries: 0,
      auth: (callback) => callback({ token: getAccessToken() }),
    });
    socketRef.current = socket;

    const syncMessages = async () => {
      try {
        const latest = await fetchClaimMessages(claimId);
        if (active) {
          setMessages((current) => mergeMessages(current, latest));
          setSyncError('');
        }
      } catch {
        if (active) {
          setSyncError('Pesan terbaru gagal disinkronkan. Mencoba lagi...');
        }
      }
    };

    const handleConnect = () => {
      if (!active) return;
      roomJoinedRef.current = false;
      setConnectionStatus('connected');
      socket
        .timeout(10_000)
        .emit(
          'claim:join',
          { claimId },
          (timeoutError: Error | null, result: { joined?: boolean }) => {
            if (!active) return;
            if (timeoutError || !result?.joined) {
              roomJoinedRef.current = false;
              setConnectionStatus('error');
              setSyncError('Tidak dapat bergabung ke percakapan ini.');
              return;
            }
            roomJoinedRef.current = true;
            setSyncError('');
            void syncMessages();
          },
        );
    };
    const handleMessage = (message: ClaimMessage) => {
      if (active) {
        setMessages((current) => mergeMessages(current, [message]));
      }
    };
    const handleException = () => {
      if (active) {
        setSyncError('Koneksi realtime ditolak. Riwayat tetap dimuat melalui REST.');
      }
    };
    const handleDisconnect = () => {
      roomJoinedRef.current = false;
      if (active) setConnectionStatus('disconnected');
    };
    const handleReconnectAttempt = () => {
      if (active) setConnectionStatus('connecting');
    };
    const handleConnectError = (connectionError: Error) => {
      if (!active) return;
      setConnectionStatus('error');
      if (
        connectionError.message !== 'Unauthorized' ||
        refreshingToken
      ) {
        return;
      }

      refreshingToken = true;
      setConnectionStatus('connecting');
      void refreshAccessToken()
        .then((refreshed) => {
          refreshingToken = false;
          if (!active) return;
          if (refreshed) socket.connect();
          else setConnectionStatus('error');
        })
        .catch((error: unknown) => {
          refreshingToken = false;
          if (!active) return;
          setConnectionStatus('error');
          setSyncError(
            error instanceof Error
              ? error.message
              : 'Sesi tidak dapat diperbarui. Masuk kembali.',
          );
        });
    };

    socket.on('connect', handleConnect);
    socket.on('message:new', handleMessage);
    socket.on('exception', handleException);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.io.on('reconnect_attempt', handleReconnectAttempt);
    socket.connect();

    return () => {
      active = false;
      socket.off('connect', handleConnect);
      socket.off('message:new', handleMessage);
      socket.off('exception', handleException);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.io.off('reconnect_attempt', handleReconnectAttempt);
      socket.disconnect();
      socketRef.current = null;
      roomJoinedRef.current = false;
    };
  }, [authLoading, claimId, user]);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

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

    const socket = socketRef.current;
    const sentOverSocket = Boolean(socket?.connected && roomJoinedRef.current);

    try {
      const sent =
        sentOverSocket && socket
          ? await new Promise<ClaimMessage>((resolve, reject) => {
              socket
                .timeout(10_000)
                .emit(
                  'message:send',
                  { claimId, content: cleanContent },
                  (timeoutError: Error | null, message: ClaimMessage) => {
                    if (timeoutError) reject(timeoutError);
                    else resolve(message);
                  },
                );
            })
          : await sendClaimMessage(claimId, cleanContent);
      setMessages((current) =>
        mergeMessages(current, [sent]),
      );
      setContent('');
    } catch (err) {
      if (sentOverSocket) {
        void fetchClaimMessages(claimId)
          .then((latest) => {
            setMessages((current) => mergeMessages(current, latest));
            setSendError(
              'Status pengiriman belum terkonfirmasi. Riwayat percakapan telah diperbarui; periksa sebelum mengirim ulang.',
            );
          })
          .catch(() => {
            setSendError(
              'Status pengiriman belum terkonfirmasi. Periksa riwayat sebelum mencoba lagi.',
            );
          });
      } else {
        setSendError(
          err instanceof ApiError && err.status === 404
            ? 'Percakapan tidak ditemukan atau Anda tidak memiliki akses.'
            : err instanceof ApiError && err.status === 400
              ? 'Pesan tidak valid. Isi pesan dan coba lagi.'
              : 'Pesan gagal dikirim. Periksa koneksi lalu coba lagi.',
        );
      }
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

  const connectionStatusLabel: Record<ConnectionStatus, string> = {
    connecting: 'Menghubungkan...',
    connected: 'Realtime terhubung',
    disconnected: 'Terputus',
    error: 'Koneksi bermasalah',
  };
  const connectionStatusStyle: Record<ConnectionStatus, string> = {
    connecting: 'bg-amber-50 text-amber-700',
    connected: 'bg-green-50 text-green-700',
    disconnected: 'bg-gray-100 text-gray-600',
    error: 'bg-red-50 text-red-700',
  };
  const connectionIndicatorStyle: Record<ConnectionStatus, string> = {
    connecting: 'bg-amber-500',
    connected: 'bg-green-500',
    disconnected: 'bg-gray-400',
    error: 'bg-red-500',
  };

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
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold text-blue-700">
                  Percakapan klaim
                </p>
                <span
                  className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ${connectionStatusStyle[connectionStatus]}`}
                  role="status"
                  aria-live="polite"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${connectionIndicatorStyle[connectionStatus]}`}
                  />
                  {connectionStatusLabel[connectionStatus]}
                </span>
              </div>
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
              {syncError && (
                <p className="text-center text-xs text-amber-700" role="status">
                  {syncError}
                </p>
              )}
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
              <div ref={messageEndRef} />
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
