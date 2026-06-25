import { useState } from 'react';
import { X } from 'lucide-react';
import { motion } from 'motion/react';

interface AuthModalProps {
  onClose: () => void;
  onGoogleSignIn: () => Promise<void>;
}

export function AuthModal({ onClose, onGoogleSignIn }: AuthModalProps) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [error, setError] = useState('');
  const isLoading = status === 'loading';

  const handleGoogle = async () => {
    setError('');
    setStatus('loading');
    try {
      await onGoogleSignIn();
    } catch (e: any) {
      console.error('[Auth] Google sign-in failed:', e?.code, e?.message);
      const message = friendlyError(e?.code);
      if (!message) {
        setStatus('idle');
        return;
      }
      setError(message);
      setStatus('error');
    }
  };

  return (
    <div
      className="auth-modal-backdrop"
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: 16, background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(8px)',
      }}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 8 }}
        transition={{ duration: 0.18 }}
        onClick={e => e.stopPropagation()}
        className="auth-modal-panel"
        style={{
          width: '100%', maxWidth: 392,
          background: 'var(--bg)',
          border: '1px solid var(--border)',
          borderRadius: 20,
          padding: 28,
          boxShadow: '0 24px 64px rgba(0,0,0,0.18)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 22 }}>
          <div>
            <div style={{ fontSize: 20, fontWeight: 850, color: 'var(--text)', lineHeight: 1.2 }}>
              Continue to ParikshaGPT
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-tert)', marginTop: 6, lineHeight: 1.5 }}>
              Sign in securely with your Google account to save attempts, bookmarks, progress and premium access.
            </div>
          </div>
          <button
            className="app-button app-icon-button"
            onClick={onClose}
            aria-label="Close sign in"
            style={{ color: 'var(--text-tert)', lineHeight: 0, flexShrink: 0, marginLeft: 12 }}
          >
            <X size={16} />
          </button>
        </div>

        <button className="app-button" onClick={handleGoogle} disabled={isLoading} style={googleBtnStyle(isLoading)}>
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"/>
            <path fill="#FF3D00" d="m6.306 14.691 6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"/>
            <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"/>
            <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"/>
          </svg>
          {isLoading ? 'Opening Google...' : 'Continue with Google'}
        </button>

        {error && <div style={errorStyle}>{error}</div>}

        <div style={{
          marginTop: 16,
          padding: '12px 14px',
          borderRadius: 12,
          background: 'var(--bg-alt)',
          border: '1px solid var(--border)',
          color: 'var(--text-sec)',
          fontSize: 12.5,
          lineHeight: 1.55,
        }}>
          We use Google sign-in only, so you do not need to create or remember another password.
        </div>
      </motion.div>
    </div>
  );
}

const googleBtnStyle = (disabled: boolean): React.CSSProperties => ({
  width: '100%', padding: '12px 16px', borderRadius: 12,
  border: '1px solid var(--border)',
  background: disabled ? 'var(--bg-alt)' : 'var(--bg)',
  color: 'var(--text)', fontSize: 14, fontWeight: 750,
  fontFamily: 'inherit', cursor: disabled ? 'not-allowed' : 'pointer',
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
  transition: 'background 0.15s, border-color 0.15s, transform 0.15s',
  opacity: disabled ? 0.72 : 1,
});

const errorStyle: React.CSSProperties = {
  marginTop: 12,
  fontSize: 12.5,
  color: '#dc2626',
  background: 'rgba(220,38,38,0.06)',
  border: '1px solid rgba(220,38,38,0.18)',
  borderRadius: 10,
  padding: '9px 12px',
};

function friendlyError(code?: string): string {
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '';
    case 'auth/popup-blocked':
      return 'Popup was blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'Sign-in is not enabled for this domain yet. Please try again in a few minutes or contact support.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Try again in a few minutes.';
    default:
      return 'Google sign-in failed. Please try again.';
  }
}
