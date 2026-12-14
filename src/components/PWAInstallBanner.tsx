import { useEffect, useState } from 'react';
import { Download, X, Share2, MoreVertical, Smartphone } from 'lucide-react';

// The install banner is a "nice to have", so it must never get in the way of a
// student's first steps. It only appears when the parent says the moment is right
// (`enabled`: signed in, onboarding finished, not mid-practice or mid-exam, and the
// student has already answered some questions), and then at most once every
// SHOW_EVERY_DAYS days. It is also skipped on any day the home offer card was shown,
// so a student never gets two promotional overlays on the same day.
const LAST_SHOWN_KEY = 'pwa_install_last_shown_date';
const OFFER_LAST_SHOWN_KEY = 'post_login_offer_last_shown_date';
const SHOW_EVERY_DAYS = 3;
const SHOW_DELAY_MS = 1500;

function localDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysSince(dateStr: string | null): number {
  if (!dateStr) return Infinity;
  const then = new Date(`${dateStr}T00:00:00`);
  const now = new Date(`${localDateStr()}T00:00:00`);
  const diff = Math.round((now.getTime() - then.getTime()) / 86_400_000);
  return Number.isFinite(diff) ? diff : Infinity;
}

function readKey(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function PWAInstallBanner({ enabled }: { enabled: boolean }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  const isIOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent);

  // Capture the browser's install prompt as early as possible: Chrome fires it once,
  // usually before the banner is allowed to appear.
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Hide immediately when the moment stops being right (e.g. practice starts).
  useEffect(() => {
    if (!enabled) setVisible(false);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    if (window.matchMedia('(display-mode: standalone)').matches) return;
    const today = localDateStr();
    if (daysSince(readKey(LAST_SHOWN_KEY)) < SHOW_EVERY_DAYS) return;
    if (readKey(OFFER_LAST_SHOWN_KEY) === today) return;

    const timer = setTimeout(() => {
      if (readKey(OFFER_LAST_SHOWN_KEY) === today) return;
      setVisible(true);
      try { localStorage.setItem(LAST_SHOWN_KEY, today); } catch { /* storage blocked */ }
    }, SHOW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [enabled]);

  const handleInstall = async () => {
    if (deferredPrompt) {
      setInstalling(true);
      try {
        await deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') setVisible(false);
      } catch (err) {
        console.error('PWA install prompt error:', err);
      } finally {
        setInstalling(false);
        setDeferredPrompt(null);
      }
    } else {
      setShowInstructions(true);
    }
  };

  const handleDismiss = () => {
    setVisible(false);
  };

  if (!visible) return null;

  // iOS Safari: can't trigger install programmatically — show inline step on the banner itself
  if (isIOS) {
    return (
      <div className="pwa-install-banner" role="banner" aria-label="Install app">
        <div className="pwa-install-banner-icon">
          <img src="/pwa-192x192.png" alt="ParikshaGPT icon" width={36} height={36} />
        </div>
        <div className="pwa-install-banner-text">
          <strong>Install ParikshaGPT</strong>
          <span>
            Tap <Share2 size={12} style={{ display: 'inline', verticalAlign: 'middle', margin: '0 2px -1px' }} /> then "Add to Home Screen"
          </span>
        </div>
        <button
          type="button"
          className="pwa-install-banner-close"
          onClick={handleDismiss}
          aria-label="Dismiss banner"
        >
          <X size={16} />
        </button>
      </div>
    );
  }

  // Chrome / Android / Desktop: direct install prompt, modal fallback for edge cases
  return (
    <>
      <div className="pwa-install-banner" role="banner" aria-label="Install app">
        <div className="pwa-install-banner-icon">
          <img src="/pwa-192x192.png" alt="ParikshaGPT icon" width={36} height={36} />
        </div>
        <div className="pwa-install-banner-text">
          <strong>Install ParikshaGPT app</strong>
          <span>Quick access from your home screen</span>
        </div>
        <button
          type="button"
          className="pwa-install-banner-btn"
          onClick={handleInstall}
          disabled={installing}
        >
          <Download size={15} />
          {installing ? 'Installing…' : 'Install'}
        </button>
        <button
          type="button"
          className="pwa-install-banner-close"
          onClick={handleDismiss}
          aria-label="Dismiss banner"
        >
          <X size={16} />
        </button>
      </div>

      {showInstructions && (
        <div className="pwa-guide-overlay" onClick={() => setShowInstructions(false)}>
          <div className="pwa-guide-modal" onClick={(e) => e.stopPropagation()}>
            <div className="pwa-guide-header">
              <div className="pwa-guide-title">
                <Smartphone size={20} />
                <span>Install ParikshaGPT</span>
              </div>
              <button
                type="button"
                className="pwa-guide-close"
                onClick={() => setShowInstructions(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="pwa-guide-body">
              <p>Add ParikshaGPT to your home screen for quick access without an app store.</p>
              <ol className="pwa-guide-steps">
                <li>
                  <span>1</span>
                  <div>Tap the browser menu <MoreVertical size={15} className="inline-icon" /> (three dots).</div>
                </li>
                <li>
                  <span>2</span>
                  <div>Tap <strong>Install app</strong> or <strong>Add to Home Screen</strong>.</div>
                </li>
                <li>
                  <span>3</span>
                  <div>Confirm by tapping <strong>Install</strong>.</div>
                </li>
              </ol>
            </div>
            <div className="pwa-guide-footer">
              <button
                type="button"
                className="pwa-guide-btn"
                onClick={() => setShowInstructions(false)}
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
