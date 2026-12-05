import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Send, Share2, Trophy, Users } from 'lucide-react';
import { Chiluka } from '../components/mascot/Chiluka';
import '../styles/play/bank.css';
import '../styles/play/invite.css';

interface ReferralViewProps {
  userId: string;
  displayName: string | null;
  email: string | null;
}

const EXAM_NAMES: Record<string, string> = {
  TSLPRB: 'TS Police',
  APSLPRB: 'AP Police',
  AP: 'AP government',
  TS: 'TS government',
};

function readTargetExam(uid: string): string | null {
  try { return localStorage.getItem(`pyq_targetcommission_${uid}`); } catch { return null; }
}

function WhatsAppIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49s1.07 2.89 1.22 3.09c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.57.93.95-3.48-.22-.36a9.39 9.39 0 0 1-1.44-5.01c0-5.2 4.23-9.43 9.44-9.43 2.52 0 4.89.98 6.67 2.77a9.36 9.36 0 0 1 2.76 6.67c0 5.2-4.24 9.43-9.44 9.43m8.03-17.46A11.32 11.32 0 0 0 12.05.72C5.79.72.7 5.81.7 12.07c0 2 .52 3.95 1.52 5.67L.6 23.62l6.02-1.58a11.33 11.33 0 0 0 5.42 1.38h.01c6.26 0 11.35-5.09 11.35-11.35 0-3.03-1.18-5.88-3.32-8.03" />
    </svg>
  );
}

export function ReferralView({ userId, displayName }: ReferralViewProps) {
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | null>(null);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const exam = readTargetExam(userId);
  const examName = exam ? EXAM_NAMES[exam] ?? exam : null;
  const siteUrl = typeof window !== 'undefined' ? window.location.origin : 'https://parikshagpt.in';
  const firstName = (displayName ?? '').trim().split(/\s+/)[0];

  const message = examName
    ? `I'm practising ${examName} previous-year questions on ParikshaGPT. You can try papers free, with an explanation for each answer. Join me: ${siteUrl}`
    : `I'm practising previous-year exam questions on ParikshaGPT. You can try papers free, with an explanation for each answer. Join me: ${siteUrl}`;

  useEffect(() => () => { if (copiedTimer.current) window.clearTimeout(copiedTimer.current); }, []);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked; the message stays visible so it can be copied by hand.
      setCopied(false);
    }
  }, [message]);

  const openShare = (channel: 'whatsapp' | 'telegram' | 'x') => {
    const text = encodeURIComponent(message);
    const urls = {
      whatsapp: `https://wa.me/?text=${text}`,
      telegram: `https://t.me/share/url?url=${encodeURIComponent(siteUrl)}&text=${encodeURIComponent(message.replace(` Join me: ${siteUrl}`, ''))}`,
      x: `https://twitter.com/intent/tweet?text=${text}`,
    };
    window.open(urls[channel], '_blank', 'noopener,noreferrer');
  };

  const nativeShare = async () => {
    try {
      await navigator.share({ title: 'ParikshaGPT', text: message });
    } catch { /* the student closed the share sheet */ }
  };

  return (
    <main className="qb rf">
      <section className="rf-hero ph-rise" style={{ ['--i' as string]: 0 }}>
        <div className="rf-hero-copy">
          <span className="qb-kicker">Invite friends</span>
          <h1>Study with your friends</h1>
          <p>
            Preparing is easier together. Send ParikshaGPT to friends taking the same exam
            {examName ? ` (${examName})` : ''} and see each other on the leaderboard.
          </p>
        </div>
        <div className="rf-art" aria-hidden="true">
          <Chiluka mood="wave" size={92} />
          <span className="rf-bubble">{firstName ? `Hi from ${firstName}!` : 'Join me!'}</span>
        </div>
      </section>

      <div className="rf-layout">
        <section className="rf-share ph-rise" style={{ ['--i' as string]: 1 }} aria-labelledby="rf-share-title">
          <h2 id="rf-share-title">Send an invite</h2>
          <div className="rf-message">
            <small>Your message</small>
            <p>{message}</p>
          </div>
          <div className="rf-buttons">
            <button type="button" className="rf-channel" data-ch="whatsapp" onClick={() => openShare('whatsapp')}>
              <WhatsAppIcon /> WhatsApp
            </button>
            <button type="button" className="rf-channel" data-ch="telegram" onClick={() => openShare('telegram')}>
              <Send size={18} /> Telegram
            </button>
            <button type="button" className="rf-channel" data-ch="x" onClick={() => openShare('x')}>
              <span className="rf-x" aria-hidden="true">𝕏</span> Post on X
            </button>
            {canNativeShare && (
              <button type="button" className="rf-channel" data-ch="more" onClick={nativeShare}>
                <Share2 size={18} /> More apps
              </button>
            )}
          </div>
          <button type="button" className="qb-btn rf-copy" data-done={copied || undefined} onClick={copy}>
            {copied ? <><Check size={17} /> Copied. Paste it anywhere</> : <><Copy size={17} /> Copy message</>}
          </button>
        </section>

        <section className="rf-why ph-rise" style={{ ['--i' as string]: 2 }} aria-labelledby="rf-why-title">
          <h2 id="rf-why-title">Why practise together</h2>
          <ol className="rf-steps">
            <li data-tone="teal">
              <span><Users size={18} /></span>
              <div><b>Keep each other going</b><p>It is harder to skip a day when a friend is practising too.</p></div>
            </li>
            <li data-tone="amber">
              <span><Trophy size={18} /></span>
              <div><b>Compare on the leaderboard</b><p>Pick the same exam and see who gets more questions right this week.</p></div>
            </li>
            <li data-tone="violet">
              <span><Check size={18} /></span>
              <div><b>Free to start</b><p>Your friends can try one paper from every exam board without paying.</p></div>
            </li>
          </ol>
        </section>
      </div>
    </main>
  );
}
