import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import {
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
import { supabase } from '../supabase';
import { API_BASE } from '../lib/api';
import { phIdentify, phReset, phCapture } from '../lib/posthog';
import type { Session } from '@supabase/supabase-js';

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

// ── Token caches ────────────────────────────────────────────────────────────
const _firebaseTokenCache = { token: null as string | null, expiresAt: 0 };
const _TOKEN_TTL_MS = 55 * 60 * 1000;
const _TOKEN_REFRESH_THRESHOLD_MS = 5 * 60 * 1000;

function _clearFirebaseTokenCache() {
  _firebaseTokenCache.token = null;
  _firebaseTokenCache.expiresAt = 0;
}

// ── Supabase session (module-level, updated by onAuthStateChange) ─────────
let _supabaseSession: Session | null = null;

// ── Local storage keys ───────────────────────────────────────────────────────
const _PREMIUM_HINT_KEY = 'pariksha_premium_hint_v1';
const _PROFILE_SYNC_KEY = 'pariksha_profile_sync_v1';
const _PROFILE_SYNC_TTL_MS = 24 * 60 * 60 * 1000;
const _AUTH_PROVIDER_KEY = 'pariksha_auth_provider_v1'; // 'supabase' | 'firebase'

function _readPremiumHint(uid: string): boolean {
  try {
    const raw = localStorage.getItem(_PREMIUM_HINT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { uid?: string; expiresAt?: number };
    return parsed.uid === uid && Number(parsed.expiresAt || 0) > Date.now();
  } catch { return false; }
}

function _writePremiumHint(uid: string, planExpiresAt?: string | null) {
  try {
    const parsedExpiry = planExpiresAt ? new Date(planExpiresAt).getTime() : 0;
    const fallbackExpiry = Date.now() + 24 * 60 * 60 * 1000;
    localStorage.setItem(_PREMIUM_HINT_KEY, JSON.stringify({
      uid,
      expiresAt: Number.isFinite(parsedExpiry) && parsedExpiry > Date.now() ? parsedExpiry : fallbackExpiry,
    }));
  } catch {}
}

function _clearPremiumHint(uid?: string) {
  try {
    if (!uid) { localStorage.removeItem(_PREMIUM_HINT_KEY); return; }
    const raw = localStorage.getItem(_PREMIUM_HINT_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as { uid?: string };
    if (parsed.uid === uid) localStorage.removeItem(_PREMIUM_HINT_KEY);
  } catch { localStorage.removeItem(_PREMIUM_HINT_KEY); }
}

function _profileSyncKey(uid: string) { return `${_PROFILE_SYNC_KEY}:${uid}`; }

function _hasRecentProfileSync(uid: string): boolean {
  try {
    const syncedAt = Number(localStorage.getItem(_profileSyncKey(uid)) || 0);
    return Number.isFinite(syncedAt) && Date.now() - syncedAt < _PROFILE_SYNC_TTL_MS;
  } catch { return false; }
}

function _markProfileSynced(uid: string) {
  try { localStorage.setItem(_profileSyncKey(uid), String(Date.now())); } catch {}
}

// ── Adapt Supabase user → Firebase User shape ────────────────────────────────
// Lets all existing components (Navbar, ProfileView, etc.) work unchanged.
function _adaptSupabaseUser(session: Session): User {
  const u = session.user;
  const meta = u.user_metadata || {};
  return {
    uid: u.id,
    email: u.email ?? null,
    displayName: meta.full_name ?? meta.name ?? u.email?.split('@')[0] ?? null,
    photoURL: meta.avatar_url ?? meta.picture ?? null,
    emailVerified: !!u.email_confirmed_at,
    isAnonymous: false,
    metadata: {
      creationTime: u.created_at ? new Date(u.created_at).toUTCString() : undefined,
      lastSignInTime: u.last_sign_in_at ? new Date(u.last_sign_in_at).toUTCString() : undefined,
    },
    providerData: [],
    refreshToken: '',
    tenantId: null,
    phoneNumber: null,
    getIdToken: async (_forceRefresh?: boolean) => session.access_token,
    getIdTokenResult: async () => { throw new Error('not implemented'); },
    reload: async () => {},
    toJSON: () => ({}),
    delete: async () => {},
  } as unknown as User;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isPremium, setIsPremium] = useState(false);
  const [subscriptionLoaded, setSubscriptionLoaded] = useState(false);
  const [showPremiumModal, setShowPremiumModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  // ── Shared helpers ──────────────────────────────────────────────────────
  const getApiToken = async (): Promise<string | null> => {
    // Prefer Supabase session (new auth path)
    if (_supabaseSession) {
      const { data } = await supabase.auth.getSession();
      if (data.session) {
        _supabaseSession = data.session;
        return data.session.access_token;
      }
    }
    // Fall back to Firebase token
    try {
      const now = Date.now();
      if (_firebaseTokenCache.token && now < _firebaseTokenCache.expiresAt - _TOKEN_REFRESH_THRESHOLD_MS) {
        return _firebaseTokenCache.token;
      }
      const fresh = (await auth.currentUser?.getIdToken()) ?? null;
      if (fresh) {
        _firebaseTokenCache.token = fresh;
        _firebaseTokenCache.expiresAt = now + _TOKEN_TTL_MS;
      } else {
        _clearFirebaseTokenCache();
      }
      return fresh;
    } catch {
      _clearFirebaseTokenCache();
      return null;
    }
  };

  const fetchSubscription = async (uid: string) => {
    const hasPremiumHint = _readPremiumHint(uid);
    if (hasPremiumHint) setIsPremium(true);
    const controller = new AbortController();
    const fetchTimeout = setTimeout(() => controller.abort(), 8000);
    try {
      const token = await getApiToken();
      if (!token) return;
      const res = await fetch(`${API_BASE}/user/subscription`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (res.ok) {
        const data = await res.json();
        const premium = data.is_premium === true;
        setIsPremium(premium);
        if (premium) _writePremiumHint(uid, data.plan_expires_at);
        else _clearPremiumHint(uid);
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

  const syncProfile = async (uid: string, token: string) => {
    if (_hasRecentProfileSync(uid)) return;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(`${API_BASE}/me/profile-sync`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (response.ok) _markProfileSynced(uid);
      } finally { clearTimeout(timeout); }
    } catch (err) {
      if (import.meta.env.DEV) console.warn('[auth] profile sync skipped', err);
    }
  };

  const _onUserReady = (uid: string, userObj?: { email?: string | null; displayName?: string | null }) => {
    localStorage.setItem('hasLoggedInUser', '1');
    setSubscriptionLoaded(false);
    phIdentify(uid, { email: userObj?.email, name: userObj?.displayName });
    void fetchSubscription(uid);
    setTimeout(async () => {
      const token = await getApiToken();
      if (token) void syncProfile(uid, token);
    }, 5000);
  };

  // ── Auth init: Supabase first, Firebase fallback ────────────────────────
  useEffect(() => {
    let firebaseUnsub: (() => void) | null = null;

    // Supabase onAuthStateChange fires immediately with existing session
    // (including after OAuth redirect with ?code= in URL).
    // We register this FIRST so it runs before Firebase listener.
    const { data: { subscription: sbSub } } = supabase.auth.onAuthStateChange(
      (_event: string, session: Session | null) => {
        _supabaseSession = session;
        if (session) {
          const adapted = _adaptSupabaseUser(session);
          setUser(adapted);
          setAuthLoading(false);
          localStorage.setItem(_AUTH_PROVIDER_KEY, 'supabase');
          localStorage.setItem('hasLoggedInUser', '1');
          _onUserReady(adapted.uid, adapted);
          phCapture('user_signed_in', { provider: 'supabase' });
        } else if (localStorage.getItem(_AUTH_PROVIDER_KEY) === 'supabase') {
          setUser(null);
          setIsPremium(false);
          setSubscriptionLoaded(true);
          setAuthLoading(false);
          localStorage.removeItem('hasLoggedInUser');
          localStorage.removeItem(_AUTH_PROVIDER_KEY);
        }
      }
    );

    // After Supabase resolves, set up Firebase listener only if no Supabase session
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        // Supabase session found — don't register Firebase listener at all
        _supabaseSession = data.session;
        return;
      }

      // No Supabase session — register Firebase listener for existing users
      firebaseUnsub = onAuthStateChanged(auth, (u) => {
        if (_supabaseSession) return; // Supabase signed in mid-session
        _clearFirebaseTokenCache();
        if (u) {
          setUser(u);
          setAuthLoading(false);
          localStorage.setItem('hasLoggedInUser', '1');
          localStorage.setItem(_AUTH_PROVIDER_KEY, 'firebase');
          setSubscriptionLoaded(false);
          phIdentify(u.uid, { email: u.email, name: u.displayName });
          phCapture('user_signed_in', { provider: 'firebase' });
          void fetchSubscription(u.uid);
          setTimeout(() => {
            u.getIdToken(false).then(token => syncProfile(u.uid, token)).catch(() => {});
          }, 5000);
        } else {
          if (localStorage.getItem(_AUTH_PROVIDER_KEY) === 'firebase') {
            setUser(null);
            setIsPremium(false);
            setSubscriptionLoaded(true);
            localStorage.removeItem('hasLoggedInUser');
            localStorage.removeItem(_AUTH_PROVIDER_KEY);
          }
          setAuthLoading(false);
        }
      });
    });

    return () => {
      sbSub.unsubscribe();
      firebaseUnsub?.();
    };
  }, []);

  // ── Sign-in handlers ─────────────────────────────────────────────────────
  const handleLogin = () => setShowAuthModal(true);

  const handleGoogleSignIn = async () => {
    if (Capacitor.isNativePlatform()) {
      // Android: keep using Firebase + Capacitor plugin
      let nativeResult: Awaited<ReturnType<typeof FirebaseAuthentication.signInWithGoogle>>;
      try {
        nativeResult = await FirebaseAuthentication.signInWithGoogle();
      } catch (nativeError) {
        const message = String(
          nativeError instanceof Error ? nativeError.message : nativeError,
        ).toLowerCase();
        if (!message.includes('no credentials available')) throw nativeError;
        nativeResult = await FirebaseAuthentication.signInWithGoogle({ useCredentialManager: false });
      }
      const idToken = nativeResult.credential?.idToken;
      if (!idToken) throw new Error('Native Google sign-in did not return an ID token.');
      await signInWithCredential(auth, GoogleAuthProvider.credential(idToken, nativeResult.credential?.accessToken || undefined));
    } else {
      // Web: use Supabase OAuth (redirect flow)
      await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}`,
          queryParams: { access_type: 'offline', prompt: 'select_account' },
        },
      });
    }
    setShowAuthModal(false);
  };

  const handleDevLogin = async () => {
    try { await signInAnonymously(auth); } catch {}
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
    if (localStorage.getItem(_AUTH_PROVIDER_KEY) === 'supabase') {
      await supabase.auth.signOut();
      _supabaseSession = null;
    } else {
      if (Capacitor.isNativePlatform()) {
        try { await FirebaseAuthentication.signOut(); } catch {}
      }
      try { await signOut(auth); } catch {}
      _clearFirebaseTokenCache();
    }
    setUser(null);
    setIsPremium(false);
    setSubscriptionLoaded(false);
    localStorage.removeItem(_AUTH_PROVIDER_KEY);
    localStorage.removeItem('hasLoggedInUser');
    phCapture('user_signed_out');
    phReset();
  };

  const refreshSubscription = async (): Promise<void> => {
    if (user) await fetchSubscription(user.uid);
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
