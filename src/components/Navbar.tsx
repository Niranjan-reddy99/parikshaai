import { ProfilePortrait } from './profile/ProfilePortrait';
import React, { useEffect, useRef, useState } from 'react';
import {
  Home,
  Sparkles,
  Search,
  Bookmark,
  BookOpen,
  Activity,
  BarChart3,
  Trophy,
  Crown,
  Newspaper,
  Radio,
  HelpCircle,
  ChevronRight,
  PanelLeftClose,
  Sun,
  Moon,
  LogOut,
  User as UserIcon,
  Download,
  X,
  MessageSquare,
} from 'lucide-react';
import { type AppUser, type View, type CommissionMap } from '../types/index';
import { xpToLevel } from '../lib/stats';
import { API_BASE } from '../lib/adminApi';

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
  onToggleSidebar?: () => void;
}

function UserAvatar({
  displayName,
  email,
  photoURL,
  size = 30,
}: {
  displayName: string | null;
  email: string | null;
  photoURL?: string | null;
  size?: number;
}) {
  if (photoURL) {
    return (
      <ProfilePortrait
        src={photoURL}
        alt={displayName || 'User'}
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          objectFit: 'cover',
          border: '1.5px solid var(--border)',
          flexShrink: 0,
        }}
      />
    );
  }

  const initials = displayName
    ? displayName.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()
    : email?.[0]?.toUpperCase() ?? 'A';

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        background: 'linear-gradient(135deg, #2563eb 0%, #3b82f6 100%)',
        color: '#ffffff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: size * 0.42,
        fontWeight: 700,
        fontFamily: 'Inter, -apple-system, sans-serif',
        boxShadow: '0 2px 6px rgba(37,99,235,0.25)',
        flexShrink: 0,
      }}
    >
      {initials}
    </div>
  );
}

function SectionLabel({ label }: { label: string }) {
  return (
    <div
      style={{
        fontSize: 10.5,
        fontWeight: 700,
        color: 'var(--text-tert, #94a3b8)',
        textTransform: 'uppercase',
        letterSpacing: '0.08em',
        padding: '14px 12px 5px 12px',
        userSelect: 'none',
      }}
    >
      {label}
    </div>
  );
}

interface NavItemDef {
  id: string;
  icon: React.ReactNode;
  label: string;
  badge?: { text: string; color: string; bg: string; pulse?: boolean };
  onClick: () => void;
  isActive: boolean;
  locked?: boolean;
}

export function Navbar({
  user,
  view,
  xp,
  streak: _streak,
  setView,
  openQuestionBankHome,
  openPatternPractice,
  handleLogout,
  onOpenFeed,
  onComingSoon,
  mode = 'sidebar',
  onNavigate,
  theme = 'light',
  toggleTheme = () => {},
  isPremium = false,
  onToggleSidebar,
}: NavbarProps) {
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  // Close profile popover when clicking outside
  useEffect(() => {
    if (!profileOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [profileOpen]);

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
    const onInstalled = () => {
      setInstalled(true);
      setCanInstall(false);
    };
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
    if (outcome === 'accepted') {
      setInstalled(true);
      setCanInstall(false);
    }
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: feedbackText.trim(), user_email: user.email, user_uid: user.uid }),
      });
      setFeedbackStatus('sent');
      setFeedbackText('');
      setTimeout(() => {
        setShowFeedback(false);
        setFeedbackStatus('idle');
      }, 1800);
    } catch {
      setFeedbackStatus('error');
    }
  };

  const { level, levelName, xpNext } = xpToLevel(xp);
  const xpProgress = Math.min(100, Math.round((xp / xpNext) * 100));
  const isDrawer = mode === 'drawer';

  // Active view matches for ParikshaGPT's actual features
  const isHomeActive = ['home', 'commission', 'exam-detail'].includes(view);
  const isCopilotActive = view === 'ai-copilot';
  const isBrowseActive = view === 'browse';
  const isBookmarksActive = view === 'bookmarks';
  const isPatternActive = view === 'pattern-practice';
  const isDashboardActive = view === 'dashboard';
  const isLeaderboardActive = view === 'leaderboard';
  const isFeedActive = view === 'feed';
  const isCurrentAffairsActive = view === 'current-affairs';
  const isPremiumActive = view === 'premium';

  // 1. PRACTICE Section (ParikshaGPT Core Exam Practice)
  const practiceItems: NavItemDef[] = [
    {
      id: 'home',
      icon: <Home style={{ width: 17, height: 17 }} />,
      label: 'Browse Exams',
      isActive: isHomeActive,
      onClick: () => setView('home'),
    },
    {
      id: 'ai-copilot',
      icon: <Sparkles style={{ width: 17, height: 17, color: isCopilotActive ? '#14b8a6' : '#0d9488' }} />,
      label: 'Ask Pariksha AI',
      isActive: isCopilotActive,
      badge: {
        text: 'AI',
        color: '#ffffff',
        bg: 'linear-gradient(135deg, #0d9488, #14b8a6)',
        pulse: true,
      },
      onClick: () => setView('ai-copilot'),
    },
    {
      id: 'browse',
      icon: <Search style={{ width: 17, height: 17 }} />,
      label: 'Question Bank',
      isActive: isBrowseActive,
      onClick: () => openQuestionBankHome(),
    },
    {
      id: 'bookmarks',
      icon: <Bookmark style={{ width: 17, height: 17 }} />,
      label: 'Bookmarks',
      isActive: isBookmarksActive,
      onClick: () => setView('bookmarks'),
    },
    {
      id: 'study-material',
      icon: <BookOpen style={{ width: 17, height: 17 }} />,
      label: 'Study Material',
      isActive: view === 'study-material',
      badge: { text: 'FREE', color: 'var(--green)', bg: 'var(--green-soft)' },
      onClick: () => setView('study-material'),
    },
    {
      id: 'pattern',
      icon: <Activity style={{ width: 17, height: 17 }} />,
      label: 'Pattern Practice',
      isActive: false,
      badge: { text: 'SOON', color: 'var(--text-tert, #94a3b8)', bg: 'rgba(148,163,184,0.14)' },
      onClick: () => onComingSoon(),
      locked: true,
    },
  ];

  // 2. TRACK Section (ParikshaGPT Progress & Rankings)
  const trackItems: NavItemDef[] = [
    {
      id: 'dashboard',
      icon: <BarChart3 style={{ width: 17, height: 17 }} />,
      label: 'My Progress',
      isActive: isDashboardActive,
      onClick: () => setView('dashboard'),
    },
    {
      id: 'leaderboard',
      icon: <Trophy style={{ width: 17, height: 17 }} />,
      label: 'Leaderboard',
      isActive: isLeaderboardActive,
      onClick: () => setView('leaderboard'),
    },
  ];

  // 3. UPDATES & COMMUNITY (ParikshaGPT Content)
  const contentItems: NavItemDef[] = [
    {
      id: 'current-affairs',
      icon: <Newspaper style={{ width: 17, height: 17 }} />,
      label: 'Current Affairs',
      isActive: isCurrentAffairsActive,
      onClick: () => setView('current-affairs'),
    },
    {
      id: 'feed',
      icon: <Radio style={{ width: 17, height: 17 }} />,
      label: 'PYQ Feed',
      isActive: isFeedActive,
      badge: !isPremium ? { text: 'PRO', color: '#2563eb', bg: 'rgba(37,99,235,0.1)' } : undefined,
      onClick: () => (onOpenFeed ? onOpenFeed() : setView('feed')),
    },
    {
      id: 'premium',
      icon: <Crown style={{ width: 17, height: 17 }} />,
      label: 'Premium',
      isActive: isPremiumActive,
      badge: isPremium
        ? { text: 'ACTIVE', color: '#16a34a', bg: 'rgba(22,163,74,0.1)' }
        : { text: 'UPGRADE', color: '#2563eb', bg: 'rgba(37,99,235,0.1)' },
      onClick: () => setView('premium'),
    },
  ];

  // 4. Support Item
  const supportItem: NavItemDef = {
    id: 'help-support',
    icon: <HelpCircle style={{ width: 17, height: 17 }} />,
    label: 'Help & Feedback',
    isActive: false,
    onClick: () => setShowFeedback(true),
  };

  const renderItem = (item: NavItemDef) => {
    const active = item.isActive;
    const hovered = hoveredItem === item.id && !item.locked;

    return (
      <div
        key={item.id}
        onClick={() => {
          if (item.locked) {
            item.onClick();
            return;
          }
          item.onClick();
          onNavigate?.();
        }}
        onMouseEnter={() => setHoveredItem(item.id)}
        onMouseLeave={() => setHoveredItem(null)}
        title={item.locked ? 'Coming Soon' : undefined}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 11,
          minHeight: 38,
          padding: '0 12px',
          borderRadius: 10,
          cursor: item.locked ? 'not-allowed' : 'pointer',
          fontSize: 13.5,
          fontWeight: active ? 600 : 500,
          color: active
            ? '#2563eb'
            : hovered
            ? 'var(--text, #0f172a)'
            : 'var(--text-sec, #475569)',
          background: active
            ? 'rgba(37, 99, 235, 0.08)'
            : hovered && !item.locked
            ? 'var(--bg-alt, rgba(0, 0, 0, 0.04))'
            : 'transparent',
          marginBottom: 2,
          userSelect: 'none',
          transition: 'all 0.16s cubic-bezier(0.16, 1, 0.3, 1)',
          transform: hovered && !active && !item.locked ? 'translateX(3px)' : 'none',
          opacity: item.locked ? 0.36 : 1,
          filter: item.locked ? 'grayscale(0.85)' : 'none',
        }}
      >
        <span
          style={{
            width: 18,
            height: 18,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            color: active ? '#2563eb' : hovered ? '#2563eb' : 'currentColor',
            transition: 'color 0.16s ease',
          }}
        >
          {item.icon}
        </span>
        <span style={{ flex: 1, letterSpacing: '-0.01em' }}>{item.label}</span>
        {item.badge && (
          <span
            style={{
              padding: '2px 7px',
              background: item.badge.bg,
              color: item.badge.color,
              borderRadius: 6,
              fontSize: 9.5,
              fontWeight: 700,
              letterSpacing: '0.04em',
              boxShadow: item.badge.pulse ? '0 2px 8px rgba(37,99,235,0.3)' : 'none',
            }}
          >
            {item.badge.text}
          </span>
        )}
      </div>
    );
  };

  const displayName = user.displayName || user.email?.split('@')[0] || 'Aspirant';

  return (
    <aside
      style={{
        background: isDrawer ? 'transparent' : 'var(--nav-bg, #ffffff)',
        backdropFilter: 'blur(20px)',
        borderRight: isDrawer ? 'none' : '1px solid var(--border, #e2e8f0)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        zIndex: 20,
        height: '100%',
        width: isDrawer ? '100%' : 252,
      }}
    >
      {/* ── Brand Header ──────────────────────────────────────────────────────── */}
      <div
        style={{
          padding: isDrawer ? '18px 16px 14px' : '18px 16px 14px',
          borderBottom: '1px solid var(--border, #e2e8f0)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexShrink: 0,
        }}
      >
        <div
          onClick={() => {
            setView('home');
            onNavigate?.();
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            cursor: 'pointer',
          }}
          title="ParikshaGPT Home"
        >
          <img src="/pwa-192x192.png" alt="" width="28" height="28" aria-hidden="true" style={{ borderRadius: 6 }} />
          <div style={{ display: 'flex', alignItems: 'baseline' }}>
            <span
              style={{
                fontSize: 16,
                fontWeight: 800,
                letterSpacing: '-0.02em',
                color: 'var(--text, #0f172a)',
                lineHeight: 1,
              }}
            >
              Pariksha
            </span>
            <span
              style={{
                fontSize: 16,
                fontWeight: 800,
                letterSpacing: '-0.02em',
                color: '#14b8a6',
                lineHeight: 1,
              }}
            >
              GPT
            </span>
          </div>
        </div>

        {/* ── Staging / Demo Badge ─────────────────────────────────────────── */}
        {typeof window !== 'undefined' &&
          !['parikshagpt.in', 'www.parikshagpt.in', 'parikshaai.vercel.app'].includes(window.location.hostname) && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              padding: '2px 7px',
              borderRadius: 999,
              background: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              color: '#b45309',
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: '0.04em',
              flexShrink: 0,
            }}
          >
            🚧 Staging
          </div>
        )}

        {/* Sidebar Collapse Button */}

        {!isDrawer && onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            style={{
              background: 'transparent',
              border: '1px solid transparent',
              color: 'var(--text-tert, #94a3b8)',
              cursor: 'pointer',
              width: 32,
              height: 32,
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = 'var(--bg-alt, rgba(0,0,0,0.05))';
              e.currentTarget.style.color = 'var(--text, #0f172a)';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = 'transparent';
              e.currentTarget.style.color = 'var(--text-tert, #94a3b8)';
            }}
          >
            <PanelLeftClose style={{ width: 17, height: 17 }} />
          </button>
        )}
      </div>

      {/* ── Navigation Items ──────────────────────────────────────────────────── */}
      <nav
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '10px 10px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
        }}
      >
        {/* Practice Group */}
        <SectionLabel label="Practice" />
        {practiceItems.map(renderItem)}

        {/* Track Group */}
        <SectionLabel label="Track" />
        {trackItems.map(renderItem)}

        {/* Updates & Plan Group */}
        <SectionLabel label="Updates & Plan" />
        {contentItems.map(renderItem)}

        {/* Spacer */}
        <div style={{ height: 12 }} />

        {/* Support */}
        {renderItem(supportItem)}
      </nav>

      {/* ── Bottom User Profile Bar (SuperKalam-Style with Expandable Card) ───── */}
      <div
        ref={profileMenuRef}
        style={{
          position: 'relative',
          padding: '10px 12px',
          borderTop: '1px solid var(--border, #e2e8f0)',
          background: isDrawer ? 'transparent' : 'var(--nav-footer-bg, var(--bg, #ffffff))',
          flexShrink: 0,
        }}
      >
        {/* Profile Popover / Quick Controls Sheet */}
        {profileOpen && (
          <div
            style={{
              position: 'absolute',
              bottom: 'calc(100% + 10px)',
              left: 10,
              right: 10,
              background: 'var(--bg, #ffffff)',
              border: '1px solid var(--border, #e2e8f0)',
              borderRadius: 14,
              padding: 14,
              boxShadow: '0 16px 36px -8px rgba(15, 23, 42, 0.22)',
              zIndex: 100,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              animation: 'slideUp 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          >
            {/* User Level & XP Progress */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingBottom: 8,
                borderBottom: '1px solid var(--border, #e2e8f0)',
              }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text, #0f172a)' }}>
                  {displayName}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-tert, #94a3b8)', marginTop: 1 }}>
                  Lv.{level} · {levelName}
                </div>
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#2563eb',
                  background: 'rgba(37,99,235,0.08)',
                  padding: '2px 8px',
                  borderRadius: 6,
                }}
              >
                {xp} XP
              </span>
            </div>

            {/* XP Progress Bar */}
            <div>
              <div
                style={{
                  height: 4,
                  background: 'var(--border, #e2e8f0)',
                  borderRadius: 3,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${xpProgress}%`,
                    background: 'linear-gradient(90deg, #2563eb, #06b6d4)',
                    borderRadius: 3,
                    transition: 'width 0.4s ease',
                  }}
                />
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginTop: 4,
                  fontSize: 10,
                  color: 'var(--text-tert, #94a3b8)',
                }}
              >
                <span>Level {level}</span>
                <span>Next level: {xpNext} XP</span>
              </div>
            </div>

            {/* Quick Actions List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
              {/* Profile Page */}
              <button
                type="button"
                onClick={() => {
                  setView('profile');
                  setProfileOpen(false);
                  onNavigate?.();
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text, #0f172a)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background 0.12s ease',
                }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-alt, rgba(0,0,0,0.04))')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <UserIcon style={{ width: 14, height: 14, color: 'var(--text-sec)' }} />
                <span>Profile & Settings</span>
              </button>

              {/* Theme Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text, #0f172a)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'background 0.12s ease',
                }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-alt, rgba(0,0,0,0.04))')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {theme === 'light' ? (
                    <Moon style={{ width: 14, height: 14, color: 'var(--text-sec)' }} />
                  ) : (
                    <Sun style={{ width: 14, height: 14, color: '#f59e0b' }} />
                  )}
                  <span>Appearance</span>
                </span>
                <span style={{ fontSize: 11, color: 'var(--text-tert)', textTransform: 'capitalize' }}>
                  {theme}
                </span>
              </button>

              {/* PWA Install Button (if available) */}
              {canInstall && !installed && (
                <button
                  type="button"
                  onClick={handleInstall}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: '1px solid rgba(37,99,235,0.3)',
                    background: 'rgba(37,99,235,0.06)',
                    color: '#2563eb',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                    transition: 'background 0.12s ease',
                  }}
                >
                  <Download style={{ width: 14, height: 14 }} />
                  <span>Install Web App</span>
                </button>
              )}

              {/* Sign Out */}
              <button
                type="button"
                onClick={() => {
                  handleLogout();
                  setProfileOpen(false);
                  onNavigate?.();
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: 'none',
                  background: 'transparent',
                  color: '#ef4444',
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background 0.12s ease',
                  marginTop: 2,
                }}
                onMouseEnter={e => (e.currentTarget.style.background = 'rgba(239, 68, 68, 0.08)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                <LogOut style={{ width: 14, height: 14 }} />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        )}

        {/* Clickable Profile Card exactly like SuperKalam */}
        <button
          type="button"
          onClick={() => setProfileOpen(prev => !prev)}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '7px 8px',
            borderRadius: 10,
            border: '1px solid transparent',
            background: profileOpen ? 'var(--bg-alt, rgba(0,0,0,0.05))' : 'transparent',
            cursor: 'pointer',
            textAlign: 'left',
            transition: 'all 0.15s ease',
          }}
          onMouseEnter={e => {
            if (!profileOpen) e.currentTarget.style.background = 'var(--bg-alt, rgba(0,0,0,0.04))';
          }}
          onMouseLeave={e => {
            if (!profileOpen) e.currentTarget.style.background = 'transparent';
          }}
        >
          <UserAvatar
            displayName={user.displayName}
            email={user.email}
            photoURL={user.photoURL}
            size={32}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--text, #0f172a)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {displayName}
            </div>
          </div>
          <div
            style={{
              color: 'var(--text-tert, #94a3b8)',
              display: 'flex',
              alignItems: 'center',
              transform: profileOpen ? 'rotate(-90deg)' : 'none',
              transition: 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            aria-hidden="true"
          >
            <ChevronRight style={{ width: 16, height: 16 }} />
          </div>
        </button>
      </div>

      {/* ── Feedback & Support Modal ──────────────────────────────────────────── */}
      {showFeedback && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 300,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            background: 'rgba(0,0,0,0.5)',
            backdropFilter: 'blur(6px)',
          }}
          onClick={() => {
            setShowFeedback(false);
            setFeedbackStatus('idle');
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 440,
              background: 'var(--bg, #ffffff)',
              border: '1px solid var(--border, #e2e8f0)',
              borderRadius: 18,
              padding: 22,
              boxShadow: '0 24px 80px rgba(0,0,0,0.3)',
            }}
            onClick={e => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 14,
              }}
            >
              <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text, #0f172a)' }}>
                Help & Aspirant Feedback
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowFeedback(false);
                  setFeedbackStatus('idle');
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--text-tert)',
                  padding: 4,
                }}
              >
                <X style={{ width: 18, height: 18 }} />
              </button>
            </div>
            {feedbackStatus === 'sent' ? (
              <div
                style={{
                  textAlign: 'center',
                  padding: '24px 0',
                  color: '#16a34a',
                  fontWeight: 700,
                  fontSize: 15,
                }}
              >
                ✓ Thanks — your message has been sent to our team!
              </div>
            ) : (
              <>
                <p
                  style={{
                    fontSize: 12.5,
                    color: 'var(--text-sec, #64748b)',
                    lineHeight: 1.5,
                    margin: '0 0 12px',
                  }}
                >
                  Need guidance on test strategy, PYQs, or have suggestions for ParikshaGPT? Let us know below:
                </p>
                <textarea
                  value={feedbackText}
                  onChange={e => setFeedbackText(e.target.value)}
                  placeholder="Type your question, suggestion, or feedback here..."
                  rows={4}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    background: 'var(--bg-alt, #f8fafc)',
                    border: '1px solid var(--border, #e2e8f0)',
                    borderRadius: 10,
                    color: 'var(--text, #0f172a)',
                    fontSize: 13,
                    padding: '12px 14px',
                    resize: 'vertical',
                    fontFamily: 'inherit',
                    outline: 'none',
                    marginBottom: 12,
                  }}
                />
                {feedbackStatus === 'error' && (
                  <div style={{ fontSize: 12, color: '#ef4444', marginBottom: 8 }}>
                    Something went wrong — please try again.
                  </div>
                )}
                <button
                  type="button"
                  onClick={submitFeedback}
                  disabled={!feedbackText.trim() || feedbackStatus === 'sending'}
                  style={{
                    width: '100%',
                    padding: '11px',
                    borderRadius: 10,
                    border: 'none',
                    background: feedbackText.trim() ? '#2563eb' : 'var(--border, #e2e8f0)',
                    color: feedbackText.trim() ? '#ffffff' : 'var(--text-tert)',
                    fontSize: 13,
                    fontWeight: 700,
                    fontFamily: 'inherit',
                    cursor: feedbackText.trim() ? 'pointer' : 'not-allowed',
                    boxShadow: feedbackText.trim() ? '0 4px 14px rgba(37,99,235,0.35)' : 'none',
                  }}
                >
                  {feedbackStatus === 'sending' ? 'Sending...' : 'Send Message'}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
