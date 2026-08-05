import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { loginMobile, setUnauthorizedHandler, validateSession } from '@/lib/api';
import type { MobileSession } from '@/lib/types';

const sessionKey = 'nfcturkey.mobile.session';

type AuthContextValue = {
  session: MobileSession | null;
  loading: boolean;
  login: (restaurantSlug: string, name: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

async function getStoredSession() {
  const value = Platform.OS === 'web' ? globalThis.localStorage?.getItem(sessionKey) : await SecureStore.getItemAsync(sessionKey);
  if (!value) return null;
  try {
    const session = JSON.parse(value) as MobileSession;
    return session.expiresAt > Date.now() ? session : null;
  } catch {
    return null;
  }
}

async function storeSession(session: MobileSession | null) {
  if (Platform.OS === 'web') {
    if (session) globalThis.localStorage?.setItem(sessionKey, JSON.stringify(session));
    else globalThis.localStorage?.removeItem(sessionKey);
    return;
  }
  if (session) await SecureStore.setItemAsync(sessionKey, JSON.stringify(session));
  else await SecureStore.deleteItemAsync(sessionKey);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<MobileSession | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const cleanup = setUnauthorizedHandler(() => {
      void storeSession(null);
      setSession(null);
    });
    void getStoredSession().then(async (stored) => {
      if (!stored) {
        setSession(null);
        setLoading(false);
        return;
      }
      try {
        const user = await validateSession(stored.token);
        if (!user || user.restaurantSlug !== stored.user.restaurantSlug) {
          await storeSession(null);
          setSession(null);
        } else {
          setSession({ ...stored, user });
        }
      } catch {
        await storeSession(null);
        setSession(null);
      } finally {
        setLoading(false);
      }
    });
    return cleanup;
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    session,
    loading,
    async login(restaurantSlug, name, password) {
      const result = await loginMobile(restaurantSlug.trim().toLocaleLowerCase('tr-TR'), name.trim(), password);
      const nextSession: MobileSession = { token: result.token, expiresAt: result.expiresAt, user: result.user };
      await storeSession(nextSession);
      setSession(nextSession);
    },
    async logout() {
      await storeSession(null);
      setSession(null);
    },
  }), [loading, session]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
