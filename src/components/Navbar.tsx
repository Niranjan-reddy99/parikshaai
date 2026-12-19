import React, { useEffect, useRef, useState } from 'react';
import { Download, LogOut, MessageSquare, PanelLeftClose, X } from 'lucide-react';
import { type AppUser, type View, type CommissionMap } from '../types/index';
import { xpToLevel } from '../lib/stats';
import { isNativeRuntime } from '../lib/platform';
import { Avatar } from './avatar/Avatar';
import { API_BASE, adminHeaders } from '../lib/adminApi';

// The bundled Android app has no URL rewrites, so it opens the file itself.
const SPRINT_URL = isNativeRuntime ? '/sprint/index.html' : '/sprint';

interface NavbarProps {
  user: AppUser;
  view: View;
  commissionMap: CommissionMap;
  dataLoading: boolean;
  examDropdownOpen: boolean;
  setExamDropdownOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  dropdownHoveredCommission: string;
  setDropdownHoveredCommission: (c: string) => void;
  selectedCommission: string;
  selectedExamType: string;
  selectedYear: number;
  streak: number;
  xp: number;
  setView: (v: View) => void;
  openQuestionBankHome: () => void;
  openCommission: (c: string) => void;
  openExam: (examName: string, commission: string, examType: string) => void;
  onComingSoon: () => void;
  openPatternPractice: () => void;
  onOpenFeed?: () => void;
  handleLogout: () => void;
  mode?: 'sidebar' | 'drawer';
  onNavigate?: () => void;
  theme?: 'light' | 'dark';
  toggleTheme?: () => void;
  isPremium?: boolean;
  onOpenPremium?: () => void;
  onToggleSidebar?: () => void;
  showCurrentAffairs?: boolean;
}

function NavIcon({ name }: { name: string }) {
  const icons: Record<string, React.ReactNode> = {
    home: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 12 12 3l9 9" /><path d="M5 10v10h14V10" />
      </svg>
    ),
    search: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" />
      </svg>
    ),
    chart: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 3v18h18" /><polyline points="7 14 11 10 15 13 21 7" />
      </svg>
    ),
    swords: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14.5 17.5 3 6V3h3l11.5 11.5" /><path d="m13 19 6-6" /><path d="m16 16 4 4" /><path d="m19 21 2-2" />
        <path d="M14.5 6.5 18 3h3v3l-3.5 3.5" /><path d="m5 14 4 4" /><path d="m7 17-3 3" /><path d="m3 19 2 2" />
      </svg>
    ),
    newspaper: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 18h-5" /><path d="M18 14h-8" /><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2" /><rect width="8" height="4" x="10" y="6" rx="1" />
      </svg>
    ),
    timer: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 2h4" /><path d="M12 14l3-3" /><circle cx="12" cy="14" r="8" />
      </svg>
    ),
    zap: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z" />
      </svg>
    ),
    clipboard: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="8" y="2" width="8" height="4" rx="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="m9 14 2 2 4-4" />
      </svg>
    ),
    trophy: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 9H4.5A2.5 2.5 0 0 1 2 6.5V5h4" /><path d="M18 9h1.5A2.5 2.5 0 0 0 22 6.5V5h-4" />
        <path d="M4 22h16" /><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
        <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
        <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
      </svg>
    ),
    feed: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 11a9 9 0 0 1 9 9" /><path d="M4 4a16 16 0 0 1 16 16" /><circle cx="5" cy="19" r="1" />
      </svg>
    ),
    bookmark: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
      </svg>
    ),
    pulse: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
      </svg>
    ),
    users: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
        <path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
      </svg>
    ),
    crown: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m2 6 5 12h10l5-12-6 5-4-7-4 7-6-5Z" />
        <path d="M7 18h10" />
      </svg>
    ),
    wrench: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
      </svg>
    ),
    sparkles: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>
      </svg>
    ),
    book: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
        <path d="M6 6h10" /><path d="M6 10h10" />
      </svg>
    ),
  };
  return <>{icons[name] || null}</>;
}

function SectionLabel({ label }: { label: string }) {
  return (
    <div style={{
      fontSize: 10, fontWeight: 700, color: 'var(--text-tert)',
      textTransform: 'uppercase', letterSpacing: '0.07em',
      padding: '0 10px', marginBottom: 4, marginTop: 16,
    }}>
      {label}
    </div>
  );
}

interface NavItemDef {
  id: string;
  icon: string;
  label: string;
  badge?: { text: string; color: string; bg: string };
  onClick: () => void;
  isActive: boolean;
  locked?: boolean;
}

export function Navbar({
  user, view, xp,
  setView, openQuestionBankHome, openPatternPractice: _openPatternPractice, handleLogout,
  onOpenFeed,
  onComingSoon,
  mode = 'sidebar',
  onNavigate,
  theme = 'light',
  toggleTheme = () => {},
  isPremium = false,
  onOpenPremium,
  onToggleSidebar,
  showCurrentAffairs = false,
}: NavbarProps) {
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);

  // ── PWA install prompt ────────────────────────────────────────────────────
  const installPromptRef = useRef<any>(null);
  const [canInstall, setCanInstall] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      installPromptRef.current = e;
      setCanInstall(true);
    };
    const onInstalled = () => { setInstalled(true); setCanInstall(false); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPromptRef.current) return;
    installPromptRef.current.prompt();
    const { outcome } = await installPromptRef.current.userChoice;
    if (outcome === 'accepted') { setInstalled(true); setCanInstall(false); }
    installPromptRef.current = null;
  };

  // ── Feedback modal ────────────────────────────────────────────────────────
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackStatus, setFeedbackStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  const submitFeedback = async () => {
    if (!feedbackText.trim()) return;
    setFeedbackStatus('sending');
    try {
      await fetch(`${API_BASE}/feedback`, {
        method: 'POST',
        headers: { ...adminHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: feedbackText.trim(), user_email: user.email, user_uid: user.uid }),
      });
      setFeedbackStatus('sent');
      setFeedbackText('');
      setTimeout(() => { setShowFeedback(false); setFeedbackStatus('idle'); }, 1800);
    } catch {
      setFeedbackStatus('error');
    }
  };
  const { level, levelName, xpNext } = xpToLevel(xp);
  const xpProgress = Math.min(100, Math.round((xp / xpNext) * 100));
  const isDrawer = mode === 'drawer';

  const isHomeActive = ['home', 'commission', 'exam-detail'].includes(view);

  const navItemStyle = (active: boolean, hovered: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    minHeight: 40,
    padding: '0 12px',
    borderRadius: 12,
    cursor: 'pointer',
    fontSize: 13.5,
    fontWeight: active ? 800 : 600,
    color: active ? 'var(--pl-teal-deep)' : hovered ? 'var(--pl-ink)' : 'var(--pl-ink-2)',
    background: active ? 'var(--pl-teal-soft)' : hovered ? 'var(--bg-alt)' : 'transparent',
    marginBottom: 3,
    userSelect: 'none' as const,
    transition: 'background 0.15s ease, color 0.15s ease, transform 0.2s var(--pl-spring)',
    transform: hovered && !active ? 'translateX(3px)' : 'none',
  });

  const practiceItems: NavItemDef[] = [
    {
      id: 'home', icon: 'home', label: 'Home', isActive: isHomeActive,
      onClick: () => setView('home'),
    },
    {
      id: 'ai-copilot',
      icon: 'sparkles',
      label: 'Ask Pariksha AI',
      isActive: view === 'ai-copilot',
      badge: !isPremium
        ? { text: 'PRO', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.12)' }
        : { text: 'AI', color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)' },
      onClick: () => {
        if (!isPremium) {
          if (onOpenPremium) onOpenPremium();
          else setView('premium');
        } else {
          setView('ai-copilot');
        }
      },
    },
    {
      id: 'browse', icon: 'search', label: 'Question Bank', isActive: view === 'browse',
      onClick: () => openQuestionBankHome(),
    },
    {
      id: 'bookmarks', icon: 'bookmark', label: 'Bookmarks', isActive: view === 'bookmarks',
      onClick: () => setView('bookmarks'),
    },
    {
      id: 'study-material', icon: 'book', label: 'Study Material', isActive: view === 'study-material',
      badge: { text: 'FREE', color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)' },
      onClick: () => setView('study-material'),
    },
    ...(showCurrentAffairs ? [{
      id: 'current-affairs', icon: 'newspaper', label: 'Current Affairs', isActive: view === 'current-affairs',
      badge: { text: 'DAILY', color: '#0891b2', bg: 'rgba(8, 145, 178, 0.12)' },
      onClick: () => setView('current-affairs'),
    }] : []),
    {
      id: 'test-series', icon: 'clipboard', label: 'Test Series', isActive: view === 'test-series',
      badge: { text: 'FREE', color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)' },
      onClick: () => setView('test-series'),
    },
  ];

  const playItems: NavItemDef[] = [
    {
      id: 'battle', icon: 'swords', label: 'Battle', isActive: view === 'battle',
      badge: { text: 'NEW', color: '#7c3aed', bg: 'rgba(124, 58, 237, 0.12)' },
      onClick: () => setView('battle'),
    },
    {
      id: 'sprint', icon: 'zap', label: 'Sprint', isActive: view === 'sprint',
      // On the web Sprint opens inside the app; the Android app opens its bundled page.
      onClick: () => { if (isNativeRuntime) window.location.assign(SPRINT_URL); else setView('sprint'); },
    },
    {
      id: 'study-hall', icon: 'timer', label: 'Study Hall', isActive: view === 'study-hall',
      badge: { text: 'NEW', color: '#4f46e5', bg: 'rgba(79, 70, 229, 0.12)' },
      onClick: () => setView('study-hall'),
    },
  ];

  const trackItems: NavItemDef[] = [
    {
      id: 'dashboard', icon: 'chart', label: 'My Progress', isActive: view === 'dashboard',
      onClick: () => setView('dashboard'),
    },
    {
      id: 'leaderboard', icon: 'trophy', label: 'Leaderboard', isActive: view === 'leaderboard',
      onClick: () => setView('leaderboard'),
    },
  ];

  const planItems: NavItemDef[] = [
    {
      id: 'premium',
      icon: 'crown',
      label: 'Premium',
      isActive: view === 'premium',
      badge: isPremium
        ? { text: 'ACTIVE', color: 'var(--blue)', bg: 'var(--blue-soft)' }
        : { text: 'UPGRADE', color: 'var(--blue)', bg: 'var(--blue-soft)' },
      onClick: () => setView('premium'),
    },
  ];

  const communityItems: NavItemDef[] = [
    {
      id: 'feed', icon: 'feed', label: 'Practise by topic', isActive: view === 'feed',
      badge: !isPremium ? { text: '5 FREE', color: '#10b981', bg: 'rgba(16, 185, 129, 0.12)' } : undefined,
      onClick: () => (onOpenFeed ? onOpenFeed() : setView('feed')),
    },
  ];

  function renderItem(item: NavItemDef) {
    const active = item.isActive;
    const hovered = hoveredItem === item.id && !item.locked;
    return (
      <div
        key={item.id}
        onClick={() => {
          if (item.locked) return;
          item.onClick();
          onNavigate?.();
        }}
        onMouseEnter={() => setHoveredItem(item.id)}
        onMouseLeave={() => setHoveredItem(null)}
        style={{
          ...navItemStyle(active, hovered),
          ...(item.locked ? { opacity: 0.45, cursor: 'default', pointerEvents: 'none' } : {}),
        }}
        title={item.locked ? 'Coming soon' : undefined}
      >
        <span className="pl-nav-icon" data-active={active || undefined} style={{ width: 17, height: 17, flexShrink: 0, color: active ? 'var(--pl-teal)' : 'currentColor' }}>
          <NavIcon name={item.icon} />
        </span>
        <span style={{ flex: 1 }}>{item.label}</span>
        {item.badge && (
          <span style={{ padding: '1px 5px', background: item.badge.bg, color: item.badge.color, borderRadius: 3, fontSize: 9, fontWeight: 700 }}>
            {item.badge.text}
          </span>
        )}
      </div>
    );
  }

  return (
    <aside style={{
      background: isDrawer ? 'transparent' : 'var(--nav-bg)',
      backdropFilter: 'blur(18px)',
      borderRight: isDrawer ? 'none' : '1px solid var(--border)',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      zIndex: 20,
      height: '100%',
      width: isDrawer ? '100%' : 248,
    }}>

      {/* Brand logo */}
      <div style={{
        padding: isDrawer ? '20px 18px 14px' : '18px 16px 14px',
        borderBottom: '1px solid var(--border)',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 9, flexShrink: 0,
      }}>
        <div 
          onClick={() => { setView('home'); onNavigate?.(); }}
          style={{ display: 'flex', alignItems: 'center', gap: 9, cursor: 'pointer' }}
        >
          <img src="/pwa-192x192.png" alt="" width="30" height="30" aria-hidden="true" />
          <div>
            <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: 0, color: 'var(--text)', lineHeight: 1 }}>
              Pariksha<span style={{ color: '#14b8a6' }}>GPT</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            className="app-button app-icon-button"
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            title="Toggle theme"
            style={{
              background: 'var(--bg-alt)',
              border: '1px solid var(--border)',
              color: 'var(--text-sec)',
              cursor: 'pointer',
              width: 34,
              height: 34,
              minWidth: 34,
              padding: 0,
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.15s ease',
            }}
          >
            {theme === 'light' ? (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              </svg>
            ) : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            )}
          </button>
          {!isDrawer && onToggleSidebar && (
            <button
              className="app-button app-icon-button"
              type="button"
              onClick={onToggleSidebar}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              style={{
                background: 'transparent',
                border: '1px solid transparent',
                color: 'var(--text-tert)',
                cursor: 'pointer',
                width: 34,
                height: 34,
                minWidth: 34,
                padding: 0,
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.15s ease',
              }}
            >
              <PanelLeftClose style={{ width: 15, height: 15 }} />
            </button>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav style={{ flex: 1, overflowY: 'auto', padding: '8px 8px 8px' }}>

        {/* PRACTICE */}
        <SectionLabel label="Practice" />
        {practiceItems.map(renderItem)}

        {/* TRACK */}
        <SectionLabel label="Play & focus" />
        {playItems.map(renderItem)}

        <SectionLabel label="Track" />
        {trackItems.map(renderItem)}

        {/* PLAN */}
        <SectionLabel label="Plan" />
        {planItems.map(renderItem)}

        {/* COMMUNITY */}
        <SectionLabel label="Community" />
        {communityItems.map(renderItem)}

      </nav>

      {/* Profile footer */}
      <div
        style={{
          padding: '12px 10px 10px',
          borderTop: '1px solid var(--border)',
          background: isDrawer ? 'transparent' : 'var(--nav-footer-bg)',
          boxShadow: isDrawer ? 'none' : '0 -12px 28px -30px rgba(15,23,42,0.28)',
          flexShrink: 0,
        }}
      >
        <div style={{ marginBottom: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '8px 8px', borderRadius: 8 }}>
            <Avatar src={user.photoURL} name={user.displayName || user.email} size={34} motion="idle" />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {user.displayName || 'Aspirant'}
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--text-tert)', marginTop: 1 }}>
                Lv.{level} · {levelName}
              </div>
            </div>
          </div>
          <div style={{ padding: '0 8px 6px' }}>
            <div style={{ height: 3, background: 'var(--bg-canvas)', borderRadius: 2 }}>
              <div style={{ height: '100%', width: `${xpProgress}%`, background: '#2563eb', borderRadius: 2, transition: 'width 0.4s ease' }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3 }}>
              <span style={{ fontSize: 9.5, color: 'var(--text-tert)', fontWeight: 600 }}>{xp} XP</span>
              <span style={{ fontSize: 9.5, color: 'var(--text-tert)' }}>next: {xpNext}</span>
            </div>
          </div>
        </div>

        {/* Install App + Feedback row */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          {canInstall && !installed && (
            <button
              type="button"
              onClick={handleInstall}
              style={{
                flex: 1, minHeight: 34, padding: '0 10px', borderRadius: 9,
                border: '1px solid rgba(37,99,235,0.3)',
                background: 'rgba(37,99,235,0.08)',
                color: '#2563eb', fontSize: 12, fontWeight: 700,
                fontFamily: 'inherit', cursor: 'pointer',
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                transition: 'background 0.15s',
              }}
            >
              <Download style={{ width: 12, height: 12 }} /> Install App
            </button>
          )}
          {installed && (
            <div style={{
              flex: 1, minHeight: 34, padding: '0 10px', borderRadius: 9,
              border: '1px solid rgba(34,197,94,0.25)',
              background: 'rgba(34,197,94,0.07)',
              color: '#16a34a', fontSize: 12, fontWeight: 700,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            }}>
              ✓ Installed
            </div>
          )}
          <button
            type="button"
            onClick={() => setShowFeedback(true)}
            style={{
              flex: canInstall && !installed ? 0 : 1,
              minHeight: 34, padding: '0 10px', borderRadius: 9,
              border: '1px solid var(--border)',
              background: 'var(--bg-alt)',
              color: 'var(--text-sec)', fontSize: 12, fontWeight: 700,
              fontFamily: 'inherit', cursor: 'pointer',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            }}
          >
            <MessageSquare style={{ width: 12, height: 12 }} />
            {canInstall && !installed ? '' : 'Feedback'}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8 }}>
          <button
            type="button"
            onClick={() => {
              setView('profile');
              onNavigate?.();
            }}
            style={{
              minHeight: 38, padding: '0 12px', borderRadius: 10,
              border: '1px solid var(--border)', background: 'var(--bg-alt)',
              color: 'var(--text)', fontSize: 12.5, fontWeight: 700,
              fontFamily: 'inherit', cursor: 'pointer',
            }}
          >
            Profile
          </button>
          <button
            type="button"
            onClick={() => { handleLogout(); onNavigate?.(); }}
            onMouseEnter={() => setHoveredItem('logout')}
            onMouseLeave={() => setHoveredItem(null)}
            style={{
              minHeight: 38, padding: '0 12px', borderRadius: 10,
              border: `1px solid ${hoveredItem === 'logout' ? 'var(--red)' : 'var(--border)'}`,
              background: hoveredItem === 'logout' ? 'var(--red-soft)' : 'var(--nav-signout-bg)',
              color: hoveredItem === 'logout' ? 'var(--red)' : 'var(--text-tert)',
              display: 'inline-flex', alignItems: 'center', gap: 7,
              fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit',
              cursor: 'pointer', transition: 'all 0.12s ease',
            }}
          >
            <LogOut style={{ width: 12, height: 12 }} /> Sign out
          </button>
        </div>
      </div>

      {/* Feedback modal */}
      {showFeedback && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 200,
          display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
          padding: 16, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)',
        }}
          onClick={() => { setShowFeedback(false); setFeedbackStatus('idle'); }}
        >
          <div
            style={{
              width: '100%', maxWidth: 440,
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: 18, padding: 20,
              boxShadow: '0 24px 80px rgba(0,0,0,0.6)',
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>Send Feedback</div>
              <button
                onClick={() => { setShowFeedback(false); setFeedbackStatus('idle'); }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-tert)', padding: 4 }}
              >
                <X style={{ width: 16, height: 16 }} />
              </button>
            </div>
            {feedbackStatus === 'sent' ? (
              <div style={{ textAlign: 'center', padding: '16px 0', color: '#22c55e', fontWeight: 700, fontSize: 14 }}>
                ✓ Thanks — feedback received!
              </div>
            ) : (
              <>
                <textarea
                  value={feedbackText}
                  onChange={e => setFeedbackText(e.target.value)}
                  placeholder="What's working, what's broken, what you'd love to see..."
                  rows={4}
                  style={{
                    width: '100%', boxSizing: 'border-box',
                    background: 'var(--bg-alt)', border: '1px solid var(--border)',
                    borderRadius: 10, color: 'var(--text)', fontSize: 13,
                    padding: '10px 12px', resize: 'vertical', fontFamily: 'inherit',
                    outline: 'none', marginBottom: 10,
                  }}
                />
                {feedbackStatus === 'error' && (
                  <div style={{ fontSize: 12, color: '#f87171', marginBottom: 8 }}>
                    Something went wrong — try again.
                  </div>
                )}
                <button
                  onClick={submitFeedback}
                  disabled={!feedbackText.trim() || feedbackStatus === 'sending'}
                  style={{
                    width: '100%', padding: '10px', borderRadius: 10, border: 'none',
                    background: feedbackText.trim() ? '#2563eb' : 'var(--border)',
                    color: feedbackText.trim() ? '#fff' : 'var(--text-tert)',
                    fontSize: 13, fontWeight: 700, fontFamily: 'inherit',
                    cursor: feedbackText.trim() ? 'pointer' : 'not-allowed',
                  }}
                >
                  {feedbackStatus === 'sending' ? 'Sending…' : 'Send Feedback'}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
