"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { fetchMe, logout, type AuthUser } from "../lib/api/auth";

export const AUTH_CHANGED_EVENT = "cmt-auth-changed";

export interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  refreshUser: () => Promise<AuthUser | null>;
  setUser: (user: AuthUser | null) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function notifyAuthChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(AUTH_CHANGED_EVENT));
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    setIsLoading(true);
    try {
      const nextUser = await fetchMe();
      setUserState(nextUser);
      return nextUser;
    } catch {
      setUserState(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const setUser = useCallback((nextUser: AuthUser | null) => {
    setUserState(nextUser);
    setIsLoading(false);
    notifyAuthChanged();
  }, []);

  const signOut = useCallback(async () => {
    try {
      await logout();
    } finally {
      if (typeof document !== "undefined") {
        document.cookie = "session=; path=/; SameSite=Lax; Max-Age=0";
      }
      setUserState(null);
      notifyAuthChanged();
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const handleAuthChanged = () => {
      void refreshUser();
    };
    window.addEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
  }, [refreshUser]);

  return (
    <AuthContext.Provider value={{ user, isLoading, refreshUser, setUser, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth는 AuthProvider 내부에서만 사용할 수 있습니다.");
  }
  return ctx;
}

/**
 * AuthProvider가 아직 루트 레이아웃에 연결되지 않은 경우에도
 * Navbar, BottomNav 등이 독립적으로 동작할 수 있도록 폴백을 제공한다.
 */
export function useOptionalAuth(syncTrigger?: string): AuthContextValue {
  const ctx = useContext(AuthContext);
  const [fallbackUser, setFallbackUser] = useState<AuthUser | null>(null);
  const [fallbackLoading, setFallbackLoading] = useState(true);

  const fallbackRefresh = useCallback(async () => {
    setFallbackLoading(true);
    try {
      const next = await fetchMe();
      setFallbackUser(next);
      return next;
    } catch {
      setFallbackUser(null);
      return null;
    } finally {
      setFallbackLoading(false);
    }
  }, []);

  const fallbackSetUser = useCallback((nextUser: AuthUser | null) => {
    setFallbackUser(nextUser);
    setFallbackLoading(false);
    notifyAuthChanged();
  }, []);

  const fallbackSignOut = useCallback(async () => {
    try {
      await logout();
    } finally {
      if (typeof document !== "undefined") {
        document.cookie = "session=; path=/; SameSite=Lax; Max-Age=0";
      }
      setFallbackUser(null);
      notifyAuthChanged();
    }
  }, []);

  useEffect(() => {
    if (ctx) return;
    void fallbackRefresh();
  }, [ctx, fallbackRefresh, syncTrigger]);

  useEffect(() => {
    if (ctx) return;
    const handleAuthChanged = () => {
      void fallbackRefresh();
    };
    window.addEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
    return () => window.removeEventListener(AUTH_CHANGED_EVENT, handleAuthChanged);
  }, [ctx, fallbackRefresh]);

  if (ctx) return ctx;

  return {
    user: fallbackUser,
    isLoading: fallbackLoading,
    refreshUser: fallbackRefresh,
    setUser: fallbackSetUser,
    signOut: fallbackSignOut,
  };
}
