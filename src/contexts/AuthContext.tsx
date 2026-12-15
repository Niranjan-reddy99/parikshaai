import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { supabase } from '../supabase';
import { API_BASE } from '../lib/api';
import { phIdentify, phReset, phCapture } from '../lib/posthog';
import { readOAuthError, stripOAuthError } from '../lib/oauthReturn';
import type { Session } from '@supabase/supabase-js';
import { profilePhoto } from '../lib/avatars';
import type { AppUser } from '../types';

interface AuthContextValue {
  user: AppUser | null;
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
  updateDisplayName: (name: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// ── Local storage keys ───────────────────────────────────────────────────────
const _PREMIUM_HINT_KEY = 'pariksha_premium_hint_v1';
const _PROFILE_SYNC_KEY = 'pariksha_profile_sync_v1';
const _PROFILE_SYNC_TTL_MS = 24 * 60 * 60 * 1000;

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

const _DISPLAY_NAME_CACHE_KEY = 'pariksha_display_name_v1';

function _nameCacheKey(uid: string) { return `${_DISPLAY_NAME_CACHE_KEY}:${uid}`; }

function _readNameCache(uid: string): string | null {
  try { return localStorage.getItem(_nameCacheKey(uid)); } catch { return null; }
}

function _writeNameCache(uid: string, name: string) {
  try { localStorage.setItem(_nameCacheKey(uid), name); } catch {}
}

/**
 * Choose the name to greet a student with. A stored name the student set
 * themselves always wins. Most stored names are just the email handle (the
 * backend's default when the profile was created), so in that case, or when
 * nothing is stored yet, the Google account name is used instead, which reads
 * far better ("Ravi Kumar" rather than "ravikumar1047").
 */
export function pickDisplayName(
  stored: string | null | undefined,
  email: string | null | undefined,
  providerName: string | null | undefined,
): string | null {
  const handle = (email ?? '').split('@')[0].trim();
  const storedName = (stored ?? '').trim();
  const provider = (providerName ?? '').trim();
  if (storedName && storedName.toLowerCase() !== handle.toLowerCase()) return storedName;
  if (provider) return provider;
  return storedName || handle || null;
}

// ── Adapt Supabase session → AppUser ────────────────────────────────────────
function _adaptSupabaseUser(session: Session): AppUser {
  const u = session.user;
  const meta = u.user_metadata || {};
  // Start from the last-known `user_profiles.display_name` (cached locally so a reload
  // doesn't flash a different name while the real value re-fetches). pickDisplayName
  // keeps it when the student chose it, and falls back to the Google name when the
  // stored value is only the email handle or is missing.
  const cachedName = _readNameCache(u.id);
  return {
    uid: u.id,
    email: u.email ?? null,
    displayName: pickDisplayName(cachedName, u.email, meta.full_name ?? meta.name ?? null),
    photoURL: profilePhoto(meta),
    emailVerified: !!u.email_confirmed_at,
    isAnonymous: false,
    getIdToken: async (_forceRefresh?: boolean) => {
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token ?? session.access_token;
    },
  };
}

// Supabase can report the same sign-in several times as a page opens (INITIAL_SESSION,
// then SIGNED_IN again, also when the tab regains focus). Count it once per browser tab.
const SIGNED_IN_SENT_KEY = 'ph_signed_in_uid';

export function shouldSendSignedIn(uid: string): boolean {
  try {
    if (sessionStorage.getItem(SIGNED_IN_SENT_KEY) === uid) return false;
    sessionStorage.setItem(SIGNED_IN_SENT_KEY, uid);
  } catch { /* private mode: the in-memory check in AuthProvider still applies */ }
  return true;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isPremium, setIsPremium] = useState(false);
  const [subscriptionLoaded, setSubscriptionLoaded] = useState(false);
  const [showPremiumModal, setShowPremiumModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  // ── Shared helpers ──────────────────────────────────────────────────────
  const getApiToken = async (): Promise<string | null> => {
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      return data.session.access_token;
    }
    return null;
  };

  // Asks the backend for the plan. A cold server can be slow or fail once, so it retries
  // (after 3s and 8s) instead of leaving a paying student on the free plan for the whole visit.
  const fetchSubscription = async (uid: string) => {
    const hasPremiumHint = _readPremiumHint(uid);
    if (hasPremiumHint) setIsPremium(true);
    const RETRY_DELAYS_MS = [0, 3000, 8000];
    try {
      for (const delay of RETRY_DELAYS_MS) {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
        const controller = new AbortController();
        const fetchTimeout = setTimeout(() => controller.abort(), 15000);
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
            return;
          }
          if (res.status === 401 || res.status === 403) break;
        } catch {
          /* network error or timeout: try again */
        } finally {
          clearTimeout(fetchTimeout);
        }
      }
      setIsPremium(hasPremiumHint);
    } finally {
      setSubscriptionLoaded(true);
    }
  };

  const fetchStoredProfile = async (uid: string) => {
    try {
      const token = await getApiToken();
      if (!token) return;
      const res = await fetch(`${API_BASE}/me/profile`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.display_name) {
        _writeNameCache(uid, data.display_name);
        const { data: sessionData } = await supabase.auth.getSession();
        const sessionUser = sessionData.session?.user;
        const meta = sessionUser?.user_metadata || {};
        const name = pickDisplayName(data.display_name, sessionUser?.email, meta.full_name ?? meta.name ?? null);
        setUser(prev => (prev && prev.uid === uid) ? { ...prev, displayName: name } : prev);
      }
    } catch { /* non-fatal — falls back to the email-handle default already shown */ }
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
    void fetchStoredProfile(uid);
    setTimeout(async () => {
      const token = await getApiToken();
      if (token) void syncProfile(uid, token);
    }, 5000);
  };

  // ── Auth init ─────────────────────────────────────────────────────────────
  const readyUidRef = useRef<string | null>(null);
  useEffect(() => {
    const { data: { subscription: sbSub } } = supabase.auth.onAuthStateChange(
      (event: string, session: Session | null) => {
        if (session) {
          const adapted = _adaptSupabaseUser(session);
          setUser(adapted);
          setAuthLoading(false);
          localStorage.setItem('hasLoggedInUser', '1');
          // Only run side effects on real sign-in, not TOKEN_REFRESHED (fires every hour).
          // Run once per signed-in student, however many times Supabase repeats the event.
          if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && readyUidRef.current !== adapted.uid) {
            readyUidRef.current = adapted.uid;
            _onUserReady(adapted.uid, adapted);
            if (shouldSendSignedIn(adapted.uid)) phCapture('user_signed_in', { provider: 'supabase' });
          }
        } else {
          readyUidRef.current = null;
          try { sessionStorage.removeItem(SIGNED_IN_SENT_KEY); } catch { /* ignore */ }
          setUser(null);
          setIsPremium(false);
          setSubscriptionLoaded(true);
          setAuthLoading(false);
          localStorage.removeItem('hasLoggedInUser');
        }
      }
    );

    // Warm the session immediately so authLoading resolves fast.
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) setAuthLoading(false);
      // A failed Google callback lands here with ?error=… (usually a second visit
      // to the callback after the first already signed the student in). Tidy the
      // address; only a student who is really not signed in sees the sign-in box again.
      const oauthError = readOAuthError(window.location.search);
      if (oauthError) {
        window.history.replaceState(window.history.state, '', stripOAuthError(window.location.href));
        phCapture('auth_callback_error', { code: oauthError, signed_in: Boolean(data.session) });
        if (!data.session) setShowAuthModal(true);
      }
    });

    return () => { sbSub.unsubscribe(); };
  }, []);

  // ── Sign-in handlers ─────────────────────────────────────────────────────
  const handleLogin = () => setShowAuthModal(true);

  const handleGoogleSignIn = async () => {
    if (Capacitor.isNativePlatform()) {
      // Android: Supabase OAuth via system browser + deep link callback
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: 'in.parikshagpt.app://login',
          skipBrowserRedirect: true,
        },
      });
      if (error) throw error;
      if (data.url) {
        await Browser.open({ url: data.url, windowName: '_self' });
      }
    } else {
      // Web: Supabase OAuth redirect flow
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
    const mockUser: AppUser = {
      uid: 'dev-guest-user-123',
      email: 'guest@parikshagpt.in',
      displayName: 'Guest Aspirant',
      photoURL: null,
      emailVerified: true,
      isAnonymous: true,
      getIdToken: async () => 'dev-token',
    };
    setUser(mockUser);
    localStorage.setItem('hasLoggedInUser', '1');
    setShowAuthModal(false);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setIsPremium(false);
    setSubscriptionLoaded(false);
    localStorage.removeItem('hasLoggedInUser');
    phCapture('user_signed_out');
    phReset();
  };

  const refreshSubscription = async (): Promise<void> => {
    if (user) await fetchSubscription(user.uid);
  };

  const updateDisplayName = (name: string) => {
    setUser(prev => {
      if (!prev) return prev;
      _writeNameCache(prev.uid, name);
      return { ...prev, displayName: name };
    });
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
      updateDisplayName,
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
