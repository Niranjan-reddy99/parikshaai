import { useEffect } from 'react';
import { motion } from 'motion/react';
import { Bookmark, Flame, KeyRound, X } from 'lucide-react';
import { Chiluka } from './mascot/Chiluka';
import { GoogleSignInButton } from './auth/GoogleSignInButton';
import '../styles/play/auth.css';

interface AuthModalProps {
  onClose: () => void;
  onGoogleSignIn: () => Promise<void>;
  /** Set when the visitor asked to practise one paper: the box then names it. */
  paperTitle?: string;
  /** What opens right after sign-in, said under the title ("The paper opens ..." unless set). */
  signInLead?: string;
}

export function AuthModal({ onClose, onGoogleSignIn, paperTitle, signInLead }: AuthModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <motion.div
      className="au-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={onClose}
    >
      <motion.div
        className="au-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="au-title"
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={{ type: 'spring', stiffness: 380, damping: 28 }}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="au-close" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
        <div className="au-mascot">
          <Chiluka mood="wave" size={84} />
        </div>
        {paperTitle ? (
          <>
            <h2 id="au-title">Sign in to practise {paperTitle}</h2>
            <p className="au-lead">{signInLead ?? "One tap with your Google account. The paper opens as soon as you are in."}</p>
          </>
        ) : (
          <>
            <h2 id="au-title">Sign in to save your progress</h2>
            <p className="au-lead">One tap with your Google account. Your practice is kept safe on every device.</p>
          </>
        )}

        <ul className="au-perks">
          <li data-tone="amber"><span><Flame size={16} /></span>Your streak and points</li>
          <li data-tone="teal"><span><Bookmark size={16} /></span>Saved questions and past tests</li>
          <li data-tone="violet"><span><KeyRound size={16} /></span>No new password to remember</li>
        </ul>

        <GoogleSignInButton onGoogleSignIn={onGoogleSignIn} />
      </motion.div>
    </motion.div>
  );
}
