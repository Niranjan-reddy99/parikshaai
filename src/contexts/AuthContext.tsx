import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import {
  signInWithPopup,
  signInWithCredential,
  signInAnonymously,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  type User,
} from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { auth } from '../firebase';
import { API_BASE } from '../lib/api';

interface AuthContextValue {
  user: User | null;
  authLoading: boolean;
  isPremium: boolean;
  subscriptionLoaded: boolean;
  showPremiumModal: boolean;
  setShowPremiumModal: (v: boolean) => void;
  showAuthModal: boolean;
  setShowAuthModal: (v: boolean) => void;
  handleLogin: () => void;
  handleGoogleSignIn: () => Promise<void>;
  handleDevLogin: () => Promise<void>;
  handleLogout: () => Promise<void>;
  getApiToken: () => Promise<string | null>;
  refreshSubscription: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// ── Token cache (module-level, survives re-renders) ─────────────────────────
// Firebase ID tokens are valid for 60 min. Caching avoids a Firebase SDK round-
// trip on every API call. We refresh proactively 5 min before expiry.
const _tokenCache = {
  token: null as string | null,
  expiresAt: 0, // epoch ms
};
const _TOKEN_TTL_MS = 55 * 60 * 1000; // 55 min (5 min safety margin)
const _TOKEN_REFRESH_THRESHOLD_MS = 5 * 60 * 1000; // refresh if <5 min left

const _PREMIUM_HINT_KEY = 'pariksha_premium_hint_v1';
const _PROFILE_SYNC_KEY = 'pariksha_profile_sync_v1';
const _PROFILE_SYNC_TTL_MS = 24 * 60 * 60 * 1000;

function _clearTokenCache() {
  _tokenCache.token = null;
  _tokenCache.expiresAt = 0;
}

function _readPremiumHint(uid: string): boolean {
  try {
    const raw = localStorage.getItem(_PREMIUM_HINT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { uid?: string; expiresAt?: number };
    return parsed.uid === uid && Number(parsed.expiresAt || 0) > Date.now();
  } catch {
    return false;
  }
}

function _writePremiumHint(uid: string, planExpiresAt?: string | null) {
  try {
    const parsedExpiry = planExpiresAt ? new Date(planExpiresAt).getTime() : 0;
    const fallbackExpiry = Date.now() + 24 * 60 * 60 * 1000;
    localStorage.setItem(_PREMIUM_HINT_KEY, JSON.stringify({
      uid,
      expiresAt: Number.isFinite(parsedExpiry) && parsedExpiry > Date.now() ? parsedExpiry : fallbackExpiry,
    }));
  } catch {
    // ignore storage failures
  }
}

function _clearPremiumHint(uid?: string) {
  try {
    if (!uid) {
      localStorage.removeItem(_PREMIUM_HINT_KEY);
      return;
    }
    const raw = localStorage.getItem(_PREMIUM_HINT_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { uid?: string };
    if (parsed.uid === uid) localStorage.removeItem(_PREMIUM_HINT_KEY);
  } catch {
    localStorage.removeItem(_PREMIUM_HINT_KEY);
  }
}

function _profileSyncStorageKey(uid: string) {
  return `${_PROFILE_SYNC_KEY}:${uid}`;
}

function _hasRecentProfileSync(uid: string): boolean {
  try {
    const syncedAt = Number(localStorage.getItem(_profileSyncStorageKey(uid)) || 0);
    return Number.isFinite(syncedAt) && Date.now() - syncedAt < _PROFILE_SYNC_TTL_MS;
  } catch {
    return false;
  }
}

function _markProfileSynced(uid: string) {
  try {
    localStorage.setItem(_profileSyncStorageKey(uid), String(Date.now()));
  } catch {
    // ignore storage failures
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isPremium, setIsPremium] = useState(false);
  const [subscriptionLoaded, setSubscriptionLoaded] = useState(false);
  const [showPremiumModal, setShowPremiumModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const syncProfile = async (firebaseUser: User) => {
    if (!firebaseUser.uid || _hasRecentProfileSync(firebaseUser.uid)) return;

    try {
      const token = await Promise.race([
        firebaseUser.getIdToken(false),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('token timeout')), 8000)
        ),
      ]);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(`${API_BASE}/me/profile-sync`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`profile sync failed: ${response.status}`);
        }
        _markProfileSynced(firebaseUser.uid);
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      // Profile sync should never block login. The backend logs the reason.
      if (import.meta.env.DEV) {
        console.warn('[auth] profile sync skipped', err);
      }
    }
  };

  const fetchSubscription = async (
    firebaseUser: { uid: string; getIdToken: (forceRefresh?: boolean) => Promise<string> },
  ) => {
    const hasPremiumHint = _readPremiumHint(firebaseUser.uid);
    if (hasPremiumHint) setIsPremium(true);
    const controller = new AbortController();
    const fetchTimeout = setTimeout(() => controller.abort(), 8000);
    try {
      const token = await Promise.race([
        firebaseUser.getIdToken(false),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('token timeout')), 8000)
        ),
      ]);
      const res = await fetch(`${API_BASE}/user/subscription`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (res.ok) {
        const data = await res.json();
        const premium = data.is_premium === true;
        setIsPremium(premium);
        if (premium) {
          _writePremiumHint(firebaseUser.uid, data.plan_expires_at);
        } else {
          _clearPremiumHint(firebaseUser.uid);
        }
      } else {
        setIsPremium(hasPremiumHint);
      }
    } catch {
      setIsPremium(hasPremiumHint);
    } finally {
      clearTimeout(fetchTimeout);
      setSubscriptionLoaded(true);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      // Clear the cached token whenever the user identity changes so we never
      // serve a stale token from a previous session.
      _clearTokenCache();
      setUser(u);
      setAuthLoading(false);
      if (u) {
        localStorage.setItem('hasLoggedInUser', '1');
        setSubscriptionLoaded(false);
        // Fire subscription immediately — it controls what the user can see.
        void fetchSubscription(u);
        // Defer profile-sync by 5s: it's non-critical and its 8+ second server
        // response would block the 6 browser TCP slots needed for catalog/feed.
        setTimeout(() => { void syncProfile(u); }, 5000);
      } else {
        localStorage.removeItem('hasLoggedInUser');
        setIsPremium(false);
        setSubscriptionLoaded(true);
      }
    });
    return unsub;
  }, []);

  const handleLogin = () => setShowAuthModal(true);

  const handleGoogleSignIn = async () => {
    const provider = new GoogleAuthProvider();
    if (Capacitor.isNativePlatform()) {
      let nativeResult;
      try {
        nativeResult = await FirebaseAuthentication.signInWithGoogle();
      } catch (nativeError) {
        const message = String(
          nativeError instanceof Error ? nativeError.message : nativeError,
        ).toLowerCase();
        if (!message.includes('no credentials available')) throw nativeError;
        // Some emulators and older Google Play Services builds cannot surface
        // accounts through Credential Manager. Fall back to Google's native
        // account picker instead of opening an external browser.
        nativeResult = await FirebaseAuthentication.signInWithGoogle({
          useCredentialManager: false,
        });
      }
      const idToken = nativeResult.credential?.idToken;
      if (!idToken) {
        throw new Error('Native Google sign-in did not return an ID token.');
      }
      const credential = GoogleAuthProvider.credential(
        idToken,
        nativeResult.credential?.accessToken || undefined,
      );
      await signInWithCredential(auth, credential);
    } else {
      await signInWithPopup(auth, provider);
    }
    setShowAuthModal(false);
  };

  const handleDevLogin = async () => {
    try {
      await signInAnonymously(auth);
    } catch {
      // ignore firebase auth permission error on local dev
    }
    const mockUser = {
      uid: 'dev-guest-user-123',
      email: 'guest@parikshagpt.in',
      displayName: 'Guest Aspirant',
      photoURL: null,
      emailVerified: true,
      isAnonymous: true,
    } as unknown as User;
    setUser(mockUser);
    localStorage.setItem('hasLoggedInUser', '1');
    setShowAuthModal(false);
  };

  const handleLogout = async () => {
    if (Capacitor.isNativePlatform()) {
      try { await FirebaseAuthentication.signOut(); } catch {}
    }
    try { await signOut(auth); } catch {}
    _clearTokenCache();
    setUser(null);
    setIsPremium(false);
    setSubscriptionLoaded(false);
  };

  const getApiToken = async (): Promise<string | null> => {
    try {
      const now = Date.now();
      // Serve cached token if it has more than the refresh threshold remaining.
      if (_tokenCache.token && now < _tokenCache.expiresAt - _TOKEN_REFRESH_THRESHOLD_MS) {
        return _tokenCache.token;
      }
      // Otherwise fetch a fresh token and cache it.
      const fresh = (await auth.currentUser?.getIdToken()) ?? null;
      if (fresh) {
        _tokenCache.token = fresh;
        _tokenCache.expiresAt = now + _TOKEN_TTL_MS;
      } else {
        _clearTokenCache();
      }
      return fresh;
    } catch {
      _clearTokenCache();
      return null;
    }
  };

  const refreshSubscription = async (): Promise<void> => {
    const u = auth.currentUser;
    if (u) await fetchSubscription(u);
  };

  return (
    <AuthContext.Provider value={{
      user,
      authLoading,
      isPremium,
      subscriptionLoaded,
      showPremiumModal,
      setShowPremiumModal,
      showAuthModal,
      setShowAuthModal,
      handleLogin,
      handleGoogleSignIn,
      handleDevLogin,
      handleLogout,
      getApiToken,
      refreshSubscription,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
