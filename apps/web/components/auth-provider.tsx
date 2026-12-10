'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  AUTH_REQUEST_TIMEOUT_MS,
  apiRequest,
  refreshAccessToken,
  setAccessToken,
  type User,
} from '@/lib/api';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (
    name: string,
    email: string,
    password: string,
  ) => Promise<void>;
  logout: () => Promise<void>;
}

interface LoginResponse {
  user: User;
  accessToken: string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const [sessionRetry, setSessionRetry] = useState(0);

  useEffect(() => {
    let active = true;

    async function initializeSession() {
      try {
        const refreshed = await refreshAccessToken();

        if (!refreshed) {
          if (active) {
            setUser(null);
            setSessionError(false);
          }
          return;
        }

        const profile = await apiRequest<User>(
          '/auth/me',
          { signal: AbortSignal.timeout(AUTH_REQUEST_TIMEOUT_MS) },
          false,
        );

        if (active) {
          setUser(profile);
          setSessionError(false);
        }
      } catch {
        setAccessToken(null);

        if (active) {
          setUser(null);
          setSessionError(true);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void initializeSession();

    return () => {
      active = false;
    };
  }, [sessionRetry]);

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await apiRequest<LoginResponse>(
        '/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        },
        false,
      );

      setAccessToken(result.accessToken);
      setUser(result.user);
      setSessionError(false);
    },
    [],
  );

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      await apiRequest<User>(
        '/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({ name, email, password }),
        },
        false,
      );
      setSessionError(false);
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest(
        '/auth/logout',
        { method: 'POST' },
        false,
      );
    } finally {
      setAccessToken(null);
      setUser(null);
      setSessionError(false);
    }
  }, []);

  function retrySessionCheck() {
    setSessionError(false);
    setIsLoading(true);
    setSessionRetry((current) => current + 1);
  }

  return (
    <AuthContext.Provider
      value={{ user, isLoading, login, register, logout }}
    >
      <>
        {sessionError && (
          <div
            className="fixed inset-x-4 top-4 z-[100] mx-auto flex max-w-xl items-center justify-between gap-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-lg"
            role="alert"
          >
            <span>
              Sesi tidak dapat diperiksa. Periksa koneksi lalu coba lagi.
            </span>
            <button
              type="button"
              onClick={retrySessionCheck}
              className="shrink-0 font-semibold underline underline-offset-2"
            >
              Coba lagi
            </button>
          </div>
        )}
        {children}
      </>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider');
  }

  return context;
}
