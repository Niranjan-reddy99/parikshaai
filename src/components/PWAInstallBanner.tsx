import { useEffect, useState } from 'react';
import { Download, X, Share2, MoreVertical, Smartphone } from 'lucide-react';

// Shows once on the first visit of each calendar day, regardless of what the
// user did with it last time (dismissed, declined the native prompt, closed
// the manual-install instructions) — stamped when shown, not when dismissed,
// so there's no separate "did they say no" state to track.
const LAST_SHOWN_KEY = 'pwa_install_last_shown_date';

function localDateStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function PWAInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  const isIOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches) return;
    const today = localDateStr();
    if (localStorage.getItem(LAST_SHOWN_KEY) === today) return;

    const timer = setTimeout(() => {
      setVisible(true);
      localStorage.setItem(LAST_SHOWN_KEY, today);
    }, 1500);

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('beforeinstallprompt', handler);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt', handler);
    };
  }, []);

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
