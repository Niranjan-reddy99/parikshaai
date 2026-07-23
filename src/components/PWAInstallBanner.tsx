import { useEffect, useState } from 'react';
import { Download, X, Share2, MoreVertical, Smartphone } from 'lucide-react';

const DISMISSED_KEY = 'pwa_install_dismissed';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function PWAInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);

  useEffect(() => {
    // Don't show if already installed as standalone PWA
    if (window.matchMedia('(display-mode: standalone)').matches) return;
    // Don't show if user dismissed it in this session/browser
    if (localStorage.getItem(DISMISSED_KEY)) return;

    // Show banner after 1.5 seconds on web/mobile
    const timer = setTimeout(() => {
      setVisible(true);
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
        if (outcome === 'accepted') {
          setVisible(false);
        }
      } catch (err) {
        console.error('PWA install prompt error:', err);
      } finally {
        setInstalling(false);
        setDeferredPrompt(null);
      }
    } else {
      // Fallback: show instructions modal for iOS or browsers where prompt isn't directly triggerable
      setShowInstructions(true);
    }
  };

  const handleDismiss = () => {
    setVisible(false);
    localStorage.setItem(DISMISSED_KEY, '1');
  };

  if (!visible) return null;

  const isIOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent);

  return (
    <>
      <div className="pwa-install-banner" role="banner" aria-label="Install app">
        <div className="pwa-install-banner-icon">
          <img src="/pwa-192x192.png" alt="ParikshaGPT icon" width={36} height={36} />
        </div>
        <div className="pwa-install-banner-text">
          <strong>Install ParikshaGPT app</strong>
          <span>Fast access & offline practice</span>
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
              
              {isIOS ? (
                <ol className="pwa-guide-steps">
                  <li>
                    <span>1</span>
                    <div>Tap the <strong>Share</strong> button <Share2 size={15} className="inline-icon" /> in Safari.</div>
                  </li>
                  <li>
                    <span>2</span>
                    <div>Scroll down and select <strong>Add to Home Screen</strong>.</div>
                  </li>
                  <li>
                    <span>3</span>
                    <div>Tap <strong>Add</strong> in the top right corner.</div>
                  </li>
                </ol>
              ) : (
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
              )}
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
