import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client.js';
import * as authApi from '../api/auth.js';

const AuthContext = createContext(null);

/** Holds the signed-in user (from /auth/me). The session itself is an httpOnly cookie. */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authApi
      .getMe()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  // If any call says the session is gone, drop the user so ProtectedRoute sends them to sign in.
  useEffect(() => {
    const id = api.interceptors.response.use(undefined, (err) => {
      const url = err?.config?.url ?? '';
      if (err?.response?.status === 401 && !url.startsWith('/auth/')) setUser(null);
      return Promise.reject(err);
    });
    return () => api.interceptors.response.eject(id);
  }, []);

  const login = useCallback(async (email, password) => {
    const signedIn = await authApi.login(email, password);
    setUser(signedIn);
    return signedIn;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
    }
  }, []);

  const refresh = useCallback(async () => {
    const fresh = await authApi.getMe();
    setUser(fresh);
    return fresh;
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, logout, refresh }),
    [user, loading, login, logout, refresh],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.');
  return ctx;
}

export const hasAnyRole = (user, roles) => roles.some((r) => user?.roles?.includes(r));
