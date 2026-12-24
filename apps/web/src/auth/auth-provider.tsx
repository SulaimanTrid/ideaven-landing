"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { authApi } from "@/lib/api";
import type { AuthStatus, LoginRequest, OAuthProvider, RegisterRequest, User } from "@/types/auth";

/**
 * Single source of truth for authentication state. Mounts once in the root
 * layout; every consumer (header, guards, pages) reads the same context so
 * state is never duplicated across components.
 */

interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  /** True while the local developer bypass session is active (dev only). */
  isDevMode: boolean;
  /** Internal: updates the cached user after in-place profile changes. */
  setUser: (user: User) => void;
  /** Re-runs GET /auth/me — used after out-of-band changes (verify page). */
  refresh: () => Promise<void>;
  login: (input: LoginRequest) => Promise<User>;
  register: (input: RegisterRequest) => Promise<User>;
  /** Initiates an OAuth sign-in flow (navigates to the provider's auth page). */
  oauthLogin: (provider: OAuthProvider, next?: string) => void;
  logout: () => Promise<void>;
  /**
   * Developer-only bypass for local testing: tries the seeded dev admin
   * account against the real API first, and falls back to a local mock
   * session when the API is unreachable. Returns false outside development.
   */
  loginAsDeveloper: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const IS_DEV = process.env.NODE_ENV === "development";
const DEV_AUTH_FLAG = "ideaven:dev-developer-auth";

const DEV_DEVELOPER_USER: User = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "developer@ideaven.local",
  phone: "",
  phoneVerified: false,
  username: "developer",
  displayName: "Developer",
  bio: "Local development account. No real API session — data calls will fail until the Go API runs.",
  avatarUrl: "",
  locale: "",
  emailVerified: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  lastLoginAt: "2026-01-01T00:00:00.000Z",
};

function hasDevAuthFlag(): boolean {
  if (!IS_DEV) return false;
  try {
    return window.localStorage.getItem(DEV_AUTH_FLAG) === "1";
  } catch {
    return false;
  }
}

function setDevAuthFlag(enabled: boolean) {
  if (!IS_DEV) return;
  try {
    if (enabled) window.localStorage.setItem(DEV_AUTH_FLAG, "1");
    else window.localStorage.removeItem(DEV_AUTH_FLAG);
  } catch {
    // Storage unavailable (private mode, quota) — the in-memory session
    // still applies for this page load.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<User | null>(null);
  const [isDevMode, setIsDevMode] = useState(false);

  const applyUnauthenticated = useCallback(() => {
    if (hasDevAuthFlag()) {
      setUser(DEV_DEVELOPER_USER);
      setIsDevMode(true);
      setStatus("authenticated");
      return;
    }
    setUser(null);
    setIsDevMode(false);
    setStatus("unauthenticated");
  }, []);

  // On mount: restore the session from the HttpOnly cookie, if any.
  useEffect(() => {
    let cancelled = false;
    authApi
      .me()
      .then(({ user }) => {
        if (cancelled) return;
        setUser(user);
        setIsDevMode(false);
        setStatus("authenticated");
      })
      .catch(() => {
        if (cancelled) return;
        applyUnauthenticated();
      });
    return () => {
      cancelled = true;
    };
  }, [applyUnauthenticated]);

  const refresh = useCallback(async () => {
    try {
      const { user } = await authApi.me();
      setUser(user);
      setIsDevMode(false);
      setStatus("authenticated");
    } catch {
      applyUnauthenticated();
    }
  }, [applyUnauthenticated]);

  const login = useCallback(async (input: LoginRequest) => {
    const { user } = await authApi.login(input);
    setDevAuthFlag(false);
    setUser(user);
    setIsDevMode(false);
    setStatus("authenticated");
    return user;
  }, []);

  const register = useCallback(async (input: RegisterRequest) => {
    const { user } = await authApi.register(input);
    setDevAuthFlag(false);
    setUser(user);
    setIsDevMode(false);
    setStatus("authenticated");
    return user;
  }, []);

  const oauthLogin = useCallback((provider: OAuthProvider, next?: string) => {
    setDevAuthFlag(false);
    authApi.oauthAuthorize(provider, next);
  }, []);

  const loginAsDeveloper = useCallback(async (): Promise<boolean> => {
    if (!IS_DEV) return false;
    try {
      const { user } = await authApi.login({ identifier: "admin", password: "admin" });
      setDevAuthFlag(false);
      setUser(user);
      setIsDevMode(false);
      setStatus("authenticated");
      return true;
    } catch {
      setDevAuthFlag(true);
      setUser(DEV_DEVELOPER_USER);
      setIsDevMode(true);
      setStatus("authenticated");
      return true;
    }
  }, []);

  const logout = useCallback(async () => {
    setDevAuthFlag(false);
    setIsDevMode(false);
    try {
      await authApi.logout();
    } finally {
      // Optimistic: even if the network blipped, the cookie is what matters
      // and the next me() will correct any drift.
      setUser(null);
      setStatus("unauthenticated");
    }
  }, []);

  const value = useMemo(
    () => ({ status, user, isDevMode, setUser, refresh, login, register, oauthLogin, logout, loginAsDeveloper }),
    [status, user, isDevMode, refresh, login, register, oauthLogin, logout, loginAsDeveloper],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside <AuthProvider>");
  }
  return context;
}
