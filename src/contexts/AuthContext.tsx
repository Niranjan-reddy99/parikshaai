import { createContext, useContext, useState, useEffect, type ReactNode } from 'react';
import {
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  type User,
} from 'firebase/auth';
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
  handleEmailSignIn: (email: string, password: string) => Promise<void>;
  handleEmailSignUp: (name: string, email: string, password: string) => Promise<void>;
  handleForgotPassword: (email: string) => Promise<void>;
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

function _clearTokenCache() {
  _tokenCache.token = null;
  _tokenCache.expiresAt = 0;
}

function verificationActionSettings() {
  return {
    url: window.location.origin,
    handleCodeInApp: false,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isPremium, setIsPremium] = useState(false);
  const [subscriptionLoaded, setSubscriptionLoaded] = useState(false);
  const [showPremiumModal, setShowPremiumModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const fetchSubscription = async (
    firebaseUser: { uid: string; getIdToken: (forceRefresh?: boolean) => Promise<string> },
  ) => {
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
        setIsPremium(data.is_premium === true);
      } else {
        setIsPremium(false);
      }
    } catch {
      setIsPremium(false);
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
        void fetchSubscription(u);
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
    await signInWithPopup(auth, provider);
    setShowAuthModal(false);
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    await cred.user.reload();
    if (!cred.user.emailVerified) {
      await sendEmailVerification(cred.user, verificationActionSettings());
      await signOut(auth);
      _clearTokenCache();
      throw Object.assign(new Error('Email address is not verified.'), {
        code: 'auth/email-not-verified',
      });
    }
    setShowAuthModal(false);
  };

  const handleEmailSignUp = async (name: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: name });
    await sendEmailVerification(cred.user, verificationActionSettings());
    await signOut(auth);
    _clearTokenCache();
  };

  const handleForgotPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
  };

  const handleLogout = async () => {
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
      handleEmailSignIn,
      handleEmailSignUp,
      handleForgotPassword,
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
