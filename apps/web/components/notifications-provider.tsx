'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from '@/components/auth-provider';
import {
  API_SOCKET_URL,
  fetchUnreadNotificationCount,
  getAccessToken,
  refreshAccessToken,
} from '@/lib/api';

type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

interface NotificationsContextValue {
  unreadCount: number;
  connectionStatus: ConnectionStatus;
  syncError: string;
  syncVersion: number;
  refreshUnreadCount: () => Promise<number | null>;
}

const NotificationsContext = createContext<
  NotificationsContextValue | undefined
>(undefined);

export function NotificationsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isLoading: authLoading } = useAuth();
  const [unreadState, setUnreadState] = useState<{
    userId: string | null;
    count: number;
  }>({ userId: null, count: 0 });
  const [connectionState, setConnectionState] = useState<{
    userId: string | null;
    status: ConnectionStatus;
  }>({ userId: null, status: 'disconnected' });
  const [syncError, setSyncError] = useState('');
  const [syncVersion, setSyncVersion] = useState(0);
  const unreadCount =
    user && unreadState.userId === user.id ? unreadState.count : 0;
  const connectionStatus = user
    ? connectionState.userId === user.id
      ? connectionState.status
      : 'connecting'
    : 'disconnected';

  const refreshUnreadCount = useCallback(async () => {
    if (!user) return 0;
    try {
      const result = await fetchUnreadNotificationCount();
      setUnreadState({ userId: user.id, count: result.count });
      setSyncError('');
      return result.count;
    } catch (error) {
      setSyncError(
        error instanceof Error
          ? error.message
          : 'Jumlah notifikasi gagal diperbarui.',
      );
      return null;
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) return;

    let active = true;
    let refreshingToken = false;
    const socket = io(`${API_SOCKET_URL}/notifications`, {
      autoConnect: false,
      reconnection: true,
      auth: (callback) => callback({ token: getAccessToken() }),
    });

    const syncNotifications = async () => {
      try {
        const result = await fetchUnreadNotificationCount();
        if (!active) return;
        setUnreadState({ userId: user.id, count: result.count });
        setSyncError('');
      } catch (error) {
        if (!active) return;
        setSyncError(
          error instanceof Error
            ? error.message
            : 'Notifikasi gagal disinkronkan.',
        );
      } finally {
        if (active) setSyncVersion((version) => version + 1);
      }
    };

    const handleConnect = () => {
      if (!active) return;
      setConnectionState({ userId: user.id, status: 'connected' });
      setSyncError('');
      void syncNotifications();
    };
    const handleNotification = () => {
      if (!active) return;
      void syncNotifications();
    };
    const handleDisconnect = () => {
      if (active) {
        setConnectionState({ userId: user.id, status: 'disconnected' });
      }
    };
    const handleReconnectAttempt = () => {
      if (active) setConnectionState({ userId: user.id, status: 'connecting' });
    };
    const handleConnectError = (error: Error) => {
      if (!active) return;
      setConnectionState({ userId: user.id, status: 'error' });
      if (error.message !== 'Unauthorized' || refreshingToken) return;

      refreshingToken = true;
      setConnectionState({ userId: user.id, status: 'connecting' });
      void refreshAccessToken()
        .then((refreshed) => {
          refreshingToken = false;
          if (!active) return;
          if (refreshed) socket.connect();
          else setConnectionState({ userId: user.id, status: 'error' });
        })
        .catch((error: unknown) => {
          refreshingToken = false;
          if (!active) return;
          setConnectionState({ userId: user.id, status: 'error' });
          setSyncError(
            error instanceof Error
              ? error.message
              : 'Sesi tidak dapat diperbarui. Masuk kembali.',
          );
        });
    };

    socket.on('connect', handleConnect);
    socket.on('notification:new', handleNotification);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.io.on('reconnect_attempt', handleReconnectAttempt);
    void syncNotifications();
    socket.connect();

    return () => {
      active = false;
      socket.off('connect', handleConnect);
      socket.off('notification:new', handleNotification);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.io.off('reconnect_attempt', handleReconnectAttempt);
      socket.disconnect();
    };
  }, [authLoading, user]);

  return (
    <NotificationsContext.Provider
      value={{
        unreadCount,
        connectionStatus,
        syncError: user ? syncError : '',
        syncVersion,
        refreshUnreadCount,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationsContext);
  if (!context) {
    throw new Error(
      'useNotifications harus digunakan di dalam NotificationsProvider',
    );
  }
  return context;
}
