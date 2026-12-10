'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { NotificationBell } from '@/components/notification-bell';
import { useNotifications } from '@/components/notifications-provider';
import {
  fetchNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  type NotificationItem,
} from '@/lib/api';

const PAGE_SIZE = 20;

function notificationHref(notification: NotificationItem): string {
  const data = notification.data;
  if (
    !data ||
    typeof data !== 'object' ||
    !('claimId' in data) ||
    typeof data.claimId !== 'string'
  ) {
    return '/';
  }
  return notification.type === 'NEW_CLAIM'
    ? `/claims/${encodeURIComponent(data.claimId)}`
    : `/claims/${encodeURIComponent(data.claimId)}/messages`;
}

function formatNotificationDate(dateString: string): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(dateString));
}

export default function NotificationsPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const {
    connectionStatus,
    refreshUnreadCount,
    syncError,
    syncVersion,
    unreadCount,
  } = useNotifications();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionInProgress, setActionInProgress] = useState(false);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login');
  }, [authLoading, router, user]);

  useEffect(() => {
    if (authLoading || !user) return;

    let active = true;
    const controller = new AbortController();
    fetchNotifications({ limit: PAGE_SIZE }, controller.signal)
      .then((result) => {
        if (!active) return;
        setItems(result.items);
        setNextCursor(result.nextCursor);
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
            : 'Notifikasi gagal dimuat.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [authLoading, reloadKey, syncVersion, user]);

  const handleLoadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setActionError('');
    try {
      const result = await fetchNotifications({
        cursor: nextCursor,
        limit: PAGE_SIZE,
      });
      setItems((current) => {
        const byId = new Map(current.map((item) => [item.id, item]));
        for (const item of result.items) byId.set(item.id, item);
        return [...byId.values()];
      });
      setNextCursor(result.nextCursor);
    } catch (fetchError) {
      setActionError(
        fetchError instanceof Error
          ? fetchError.message
          : 'Notifikasi berikutnya gagal dimuat.',
      );
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, nextCursor]);

  async function handleOpenNotification(notification: NotificationItem) {
    setActionError('');
    if (!notification.readAt) {
      setActionInProgress(true);
      try {
        const updated = await markNotificationAsRead(notification.id);
        setItems((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        );
        await refreshUnreadCount();
      } catch (actionErrorValue) {
        setActionError(
          actionErrorValue instanceof Error
            ? actionErrorValue.message
            : 'Notifikasi gagal ditandai dibaca.',
        );
        setActionInProgress(false);
        return;
      }
      setActionInProgress(false);
    }
    router.push(notificationHref(notification));
  }

  async function handleMarkAllAsRead() {
    setActionInProgress(true);
    setActionError('');
    try {
      await markAllNotificationsAsRead();
      const readAt = new Date().toISOString();
      setItems((current) =>
        current.map((item) => (item.readAt ? item : { ...item, readAt })),
      );
      await refreshUnreadCount();
    } catch (actionErrorValue) {
      setActionError(
        actionErrorValue instanceof Error
          ? actionErrorValue.message
          : 'Notifikasi gagal ditandai dibaca.',
      );
    } finally {
      setActionInProgress(false);
    }
  }

  const connectionLabel = {
    connecting: 'Menghubungkan',
    connected: 'Realtime aktif',
    disconnected: 'Realtime terputus',
    error: 'Realtime bermasalah',
  }[connectionStatus];
  const connectionStyle = {
    connecting: 'bg-amber-50 text-amber-700',
    connected: 'bg-emerald-50 text-emerald-700',
    disconnected: 'bg-gray-100 text-gray-600',
    error: 'bg-red-50 text-red-700',
  }[connectionStatus];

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
          <div className="flex items-center gap-3">
            <span
              className={`hidden rounded-full px-3 py-2 text-xs font-semibold sm:inline-flex ${connectionStyle}`}
              role="status"
            >
              {connectionLabel}
            </span>
            <NotificationBell />
            <Link href="/" className="secondary-button px-3 sm:px-4">
              Kembali
            </Link>
          </div>
        </div>
      </header>

      <section className="container-main py-10 sm:py-14">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="eyebrow">PEMBARUAN AKUN</p>
            <h1 className="section-title mt-2">Notifikasi</h1>
            <p className="mt-2 text-sm text-gray-600">
              {unreadCount} notifikasi belum dibaca
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleMarkAllAsRead()}
            disabled={unreadCount === 0 || actionInProgress}
            className="secondary-button disabled:cursor-not-allowed disabled:opacity-50"
          >
            Tandai semua dibaca
          </button>
        </div>

        {(syncError || actionError) && (
          <div
            className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
            role="alert"
          >
            {actionError || syncError}
          </div>
        )}

        {loading ? (
          <div className="mt-8 space-y-3" aria-label="Memuat notifikasi">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="animate-pulse rounded-2xl border border-gray-200 bg-white p-5"
              >
                <div className="h-4 w-40 rounded bg-gray-100" />
                <div className="mt-3 h-4 w-3/4 rounded bg-gray-100" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
            <p className="text-sm font-medium text-red-700">{error}</p>
            <button
              type="button"
              onClick={() => {
                setError('');
                setLoading(true);
                setReloadKey((key) => key + 1);
              }}
              className="secondary-button mt-4"
            >
              Coba lagi
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-gray-200 bg-white p-10 text-center">
            <span className="text-3xl" aria-hidden="true">
              🔔
            </span>
            <h2 className="mt-4 text-base font-semibold text-gray-900">
              Belum ada notifikasi
            </h2>
            <p className="mt-2 text-sm text-gray-500">
              Pembaruan tentang klaim dan pesan akan muncul di sini.
            </p>
          </div>
        ) : (
          <div className="mt-8 space-y-3">
            {items.map((notification) => (
              <article
                key={notification.id}
                className={`flex gap-3 rounded-2xl border bg-white p-4 transition sm:gap-4 sm:p-5 ${
                  notification.readAt
                    ? 'border-gray-200'
                    : 'border-blue-200 bg-blue-50/40'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-1.5 size-2 shrink-0 rounded-full ${
                    notification.readAt ? 'bg-gray-300' : 'bg-blue-600'
                  }`}
                />
                <button
                  type="button"
                  disabled={actionInProgress}
                  onClick={() => void handleOpenNotification(notification)}
                  className="min-w-0 flex-1 text-left disabled:cursor-wait"
                >
                  <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <span className="font-semibold text-gray-900">
                      {notification.title}
                    </span>
                    <time
                      className="text-xs text-gray-500"
                      dateTime={notification.createdAt}
                    >
                      {formatNotificationDate(notification.createdAt)}
                    </time>
                  </span>
                  <span className="mt-1 block text-sm leading-6 text-gray-600">
                    {notification.body}
                  </span>
                  <span className="sr-only">
                    {notification.readAt ? 'Dibaca' : 'Belum dibaca'}. Buka
                    terkait.
                  </span>
                </button>
              </article>
            ))}
          </div>
        )}

        {!loading && nextCursor && !error && (
          <div className="mt-6 text-center">
            <button
              type="button"
              onClick={() => void handleLoadMore()}
              disabled={loadingMore}
              className="secondary-button disabled:cursor-wait disabled:opacity-60"
            >
              {loadingMore ? 'Memuat...' : 'Muat notifikasi sebelumnya'}
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
