'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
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
  useEffect(() => {
    let active = true;

    async function initializeSession() {
      try {
        const refreshed = await refreshAccessToken();

        if (!refreshed) return;

        const profile = await apiRequest<User>(
          '/auth/me',
          {},
          false,
        );

        if (active) {
          setUser(profile);
        }
      } catch {
        setAccessToken(null);

        if (active) {
          setUser(null);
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
  }, []);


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
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, isLoading, login, register, logout }}
    >
      {children}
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
