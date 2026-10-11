import { ProfilePortrait } from '../components/profile/ProfilePortrait';
import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Crown,
  FileText,
  Flame,
  HelpCircle,
  Layers,
  Lock,
  LogOut,
  Mail,
  Pencil,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  User as UserIcon,
  X,
  Zap,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { type AppUser, type CommissionMap, type View } from '../types';
import { type UserStats, xpToLevel } from '../lib/stats';
import { API_BASE } from '../lib/api';
import { supabase } from '../supabase';
import { useAuth } from '../contexts/AuthContext';
import { ProfileAvatarPicker } from '../components/profile/ProfileAvatarPicker';

const SUPPORT_EMAIL = 'support@parikshagpt.in';

interface ProfileViewProps {
  user: AppUser;
  stats: UserStats;
  commissionMap: CommissionMap;
  handleLogout: () => void;
  isPremium: boolean;
  onUpgrade: () => void;
  setView: (v: View) => void;
}

const COMMISSION_LABELS: Record<string, string> = {
  UPSC: 'UPSC CSE',
  APPSC: 'APPSC',
  TSPSC: 'TSPSC',
  TSLPRB: 'TSLPRB Police',
  APSLPRB: 'APSLPRB Police',
  APHC: 'AP High Court',
  TSHC: 'TS High Court',
  SSC: 'SSC CGL / CHSL',
  IBPS: 'IBPS Banking',
  RRB: 'RRB Railways',
  AP: 'AP Govt State Exams',
  TS: 'TS Govt State Exams',
};

const DAILY_GOAL_OPTIONS = [10, 20, 30, 50, 75, 100];

type ActiveTab = 'targets' | 'analytics' | 'membership' | 'account';

export function ProfileView({
  user,
  stats,
  commissionMap,
  handleLogout,
  isPremium,
  onUpgrade,
  setView,
}: ProfileViewProps) {
  const { updateDisplayName } = useAuth();
  const { level, levelName, xpNext } = xpToLevel(stats.xp);
  const xpProgress = Math.min(100, Math.round((stats.xp / xpNext) * 100));

  const [activeTab, setActiveTab] = useState<ActiveTab>('targets');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [isEditingName, setIsEditingName] = useState(false);
  const [editingName, setEditingName] = useState(user.displayName || '');
  const [isSavingName, setIsSavingName] = useState(false);

  // Local storage preferences
  const [enrolledExams, setEnrolledExams] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`pyq_commissions_${user.uid}`);
      return raw ? JSON.parse(raw) : ['UPSC', 'APPSC', 'TSPSC'];
    } catch {
      return ['UPSC', 'APPSC', 'TSPSC'];
    }
  });

  const [dailyGoal, setDailyGoal] = useState<number>(() => {
    const raw = localStorage.getItem(`pyq_dailygoal_${user.uid}`);
    return raw ? parseInt(raw, 10) : 20;
  });

  // Calculate Overall Accuracy
  const overallAccuracy = useMemo(() => {
    const entries = Object.values(stats.bySubject || {});
    const total = entries.reduce((a, s) => a + s.total, 0);
    const correct = entries.reduce((a, s) => a + s.correct, 0);
    return total > 0 ? Math.round((correct / total) * 100) : 0;
  }, [stats.bySubject]);

  // Today's completed questions
  const todayDateStr = useMemo(() => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }, []);

  const todaySolved = stats.dailyActivity?.[todayDateStr] || 0;
  const dailyGoalProgress = Math.min(100, Math.round((todaySolved / dailyGoal) * 100));

  // Top subjects breakdown
  const subjectBreakdown = useMemo(
    () =>
      Object.entries(stats.bySubject || {})
        .sort((a, b) => b[1].total - a[1].total)
        .slice(0, 8),
    [stats.bySubject]
  );

  // Pattern breakdown
  const patternBreakdown = useMemo(
    () =>
      Object.entries(stats.byPattern || {})
        .sort((a, b) => b[1].total - a[1].total)
        .slice(0, 6),
    [stats.byPattern]
  );

  // 7-day activity sparkline data
  const last7DaysActivity = useMemo(() => {
    const days: { date: string; label: string; count: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const key = `${y}-${m}-${day}`;
      const dayLabel = d.toLocaleDateString('en-US', { weekday: 'short' });
      days.push({
        date: key,
        label: dayLabel,
        count: stats.dailyActivity?.[key] || 0,
      });
    }
    return days;
  }, [stats.dailyActivity]);

  const availableCommissions = useMemo(() => {
    const all = Object.keys(commissionMap);
    if (all.length === 0) return ['UPSC', 'APPSC', 'TSPSC', 'TSLPRB', 'APSLPRB', 'SSC', 'IBPS'];
    return all.sort();
  }, [commissionMap]);

  const flash = (msg: string) => {
    setSavedMsg(msg);
    setTimeout(() => setSavedMsg(null), 2000);
  };

  const toggleExam = (commission: string) => {
    const next = enrolledExams.includes(commission)
      ? enrolledExams.filter((c) => c !== commission)
      : [...enrolledExams, commission];
    setEnrolledExams(next);
    localStorage.setItem(`pyq_commissions_${user.uid}`, JSON.stringify(next));
    flash(`Updated enrolled exams`);
  };

  const updateDailyGoal = (g: number) => {
    setDailyGoal(g);
    localStorage.setItem(`pyq_dailygoal_${user.uid}`, String(g));
    flash(`Daily goal set to ${g} Qs`);
  };

  const handleNameSave = async () => {
    const trimmed = editingName.trim();
    if (!trimmed || trimmed === (user.displayName || '')) {
      setIsEditingName(false);
      return;
    }
    setIsSavingName(true);
    try {
      const { error } = await supabase.auth.updateUser({ data: { full_name: trimmed } });
      if (error) throw error;
      try {
        const token = await user.getIdToken();
        await fetch(`${API_BASE}/me/profile-sync`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ display_name: trimmed }),
        });
        localStorage.setItem(`pariksha_profile_sync_v1:${user.uid}`, String(Date.now()));
      } catch {}
      updateDisplayName(trimmed);
      setIsEditingName(false);
      flash('Name updated successfully');
    } catch (e: any) {
      flash('Error: ' + (e.message || 'Failed to update'));
    } finally {
      setIsSavingName(false);
    }
  };

  const avatarInitials = user.displayName
    ? user.displayName
        .split(' ')
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : user.email?.[0]?.toUpperCase() ?? 'A';

  const handle = user.email?.split('@')[0] ?? 'cadet';

  // Level badges & accents
  const rankColors = [
    { bg: 'rgba(16,185,129,0.12)', text: '#10b981', border: 'rgba(16,185,129,0.3)', glow: 'rgba(16,185,129,0.2)' },
    { bg: 'rgba(59,130,246,0.12)', text: '#3b82f6', border: 'rgba(59,130,246,0.3)', glow: 'rgba(59,130,246,0.2)' },
    { bg: 'rgba(245,158,11,0.12)', text: '#f59e0b', border: 'rgba(245,158,11,0.3)', glow: 'rgba(245,158,11,0.2)' },
    { bg: 'rgba(139,92,246,0.12)', text: '#8b5cf6', border: 'rgba(139,92,246,0.3)', glow: 'rgba(139,92,246,0.2)' },
    { bg: 'rgba(236,72,153,0.12)', text: '#ec4899', border: 'rgba(236,72,153,0.3)', glow: 'rgba(236,72,153,0.2)' },
    { bg: 'rgba(239,68,68,0.12)', text: '#ef4444', border: 'rgba(239,68,68,0.3)', glow: 'rgba(239,68,68,0.2)' },
  ];
  const rc = rankColors[Math.min(level - 1, rankColors.length - 1)] || rankColors[0];

  return (
    <div className="profile-dossier-container" style={{ fontFamily: 'var(--font-sans)', paddingBottom: 40 }}>
      {/* ── Top Bar / Status Toast ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: 'var(--blue)',
                background: 'var(--blue-soft)',
                padding: '3px 9px',
                borderRadius: 99,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <ShieldCheck style={{ width: 12, height: 12 }} /> Civil Services Cadet Dossier
            </span>
          </div>
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: 0, color: 'var(--text)', letterSpacing: '-0.4px' }}>
            Officer Profile
          </h1>
        </div>

        <AnimatePresence>
          {savedMsg && (
            <motion.div
              initial={{ opacity: 0, y: -8, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                color: '#059669',
                background: 'rgba(16,185,129,0.12)',
                border: '1px solid rgba(16,185,129,0.3)',
                padding: '6px 14px',
                borderRadius: 99,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: '0 4px 12px rgba(16,185,129,0.15)',
              }}
            >
              <CheckCircle2 style={{ width: 14, height: 14 }} /> {savedMsg}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── 1. Hero Cadet Identity Dossier Card ── */}
      <div className="profile-dossier-hero" style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 24 }}>
          {/* Avatar with Halo & Rank Orb */}
          <div style={{ position: 'relative', flexShrink: 0 }}>
            <div
              style={{
                width: 90,
                height: 90,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #2563eb, #6366f1, #10b981)',
                padding: 3,
                boxShadow: '0 8px 24px -4px rgba(37,99,235,0.35)',
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  borderRadius: '50%',
                  background: 'var(--bg)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  fontWeight: 800,
                  fontSize: 30,
                  color: 'var(--text)',
                }}
              >
                {user.photoURL ? (
                  <ProfilePortrait src={user.photoURL} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  avatarInitials
                )}
              </div>
            </div>

            {/* Online / Active Streak Orb */}
            <div
              title="Active Cadet Daily Practice"
              style={{
                position: 'absolute',
                bottom: 2,
                right: 2,
                width: 22,
                height: 22,
                borderRadius: '50%',
                background: '#10b981',
                border: '3px solid var(--bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 0 10px rgba(16,185,129,0.6)',
              }}
            >
              <Sparkles style={{ width: 10, height: 10, color: 'white' }} />
            </div>
          </div>

          {/* Aspirant Identity & Rank */}
          <div style={{ flex: 1, minWidth: 260 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
              {isEditingName ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="text"
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      color: 'var(--text)',
                      padding: '4px 10px',
                      borderRadius: 8,
                      border: '1.5px solid var(--blue)',
                      background: 'var(--bg)',
                      outline: 'none',
                    }}
                    placeholder="Your Full Name"
                    autoFocus
                  />
                  <button
                    onClick={handleNameSave}
                    disabled={isSavingName}
                    style={{
                      padding: '6px 12px',
                      borderRadius: 8,
                      background: 'var(--blue)',
                      color: 'white',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    {isSavingName ? '...' : <Check style={{ width: 14, height: 14 }} />}
                  </button>
                  <button
                    onClick={() => setIsEditingName(false)}
                    style={{
                      padding: '6px',
                      borderRadius: 8,
                      background: 'var(--bg-alt)',
                      color: 'var(--text-sec)',
                      border: '1px solid var(--border)',
                      cursor: 'pointer',
                    }}
                  >
                    <X style={{ width: 14, height: 14 }} />
                  </button>
                </div>
              ) : (
                <>
                  <h2 style={{ fontSize: 22, fontWeight: 800, margin: 0, color: 'var(--text)', letterSpacing: '-0.3px' }}>
                    {user.displayName || 'Civil Services Aspirant'}
                  </h2>
                  <button
                    onClick={() => {
                      setEditingName(user.displayName || '');
                      setIsEditingName(true);
                    }}
                    title="Edit Name"
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--text-tert)',
                      padding: 2,
                    }}
                  >
                    <Pencil style={{ width: 14, height: 14 }} />
                  </button>
                </>
              )}

              {/* Membership Badge */}
              {isPremium ? (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#d97706',
                    background: 'rgba(245,158,11,0.14)',
                    border: '1px solid rgba(245,158,11,0.3)',
                    padding: '3px 9px',
                    borderRadius: 99,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Crown style={{ width: 12, height: 12 }} /> Premium Cadre
                </span>
              ) : (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: 'var(--text-sec)',
                    background: 'var(--bg-alt)',
                    border: '1px solid var(--border)',
                    padding: '3px 9px',
                    borderRadius: 99,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  Foundation Aspirant
                </span>
              )}
            </div>

            {/* Meta tags */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, fontSize: 12.5, color: 'var(--text-sec)', flexWrap: 'wrap', marginBottom: 12 }}>
              <span>@{handle}</span>
              <span>•</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Target style={{ width: 13, height: 13, color: 'var(--blue)' }} />
                {enrolledExams.length > 0 ? enrolledExams.join(', ') : 'All Civil Services'}
              </span>
              <span>•</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Calendar style={{ width: 13, height: 13 }} />
                {user.email}
              </span>
            </div>

            {/* Rank Progression Bar */}
            <div style={{ background: 'var(--bg-alt)', border: '1px solid var(--border)', borderRadius: 12, padding: '10px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      background: rc.bg,
                      color: rc.text,
                      border: `1px solid ${rc.border}`,
                      padding: '2px 8px',
                      borderRadius: 6,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    Level {level}
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                    {levelName} Cadet
                  </span>
                </div>
                <span style={{ fontSize: 11.5, color: 'var(--text-sec)', fontWeight: 600 }}>
                  <strong style={{ color: 'var(--text)' }}>{stats.xp.toLocaleString()}</strong> / {xpNext.toLocaleString()} XP
                </span>
              </div>
              <div style={{ height: 6, background: 'var(--bg-canvas)', borderRadius: 4, overflow: 'hidden' }}>
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${xpProgress}%` }}
                  transition={{ duration: 0.8, ease: 'easeOut' }}
                  style={{
                    height: '100%',
                    background: 'linear-gradient(90deg, #3b82f6, #6366f1, #10b981)',
                    borderRadius: 4,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
      <ProfileAvatarPicker user={user} />

      {/* ── 2. High-Yield Bento Performance Matrix ── */}
      <div className="profile-bento-grid" style={{ marginBottom: 20 }}>
        {/* Metric 1: Solved Questions & Daily Progress */}
        <div className="profile-bento-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-tert)', letterSpacing: '0.05em' }}>
              Questions Mastered
            </span>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(59,130,246,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Layers style={{ width: 16, height: 16, color: '#3b82f6' }} />
            </div>
          </div>
          <div>
            <div style={{ fontSize: 26, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.5px', marginBottom: 4 }}>
              {stats.totalAnswered.toLocaleString()}
            </div>
            <div style={{ fontSize: 11.5, color: todaySolved >= dailyGoal ? '#10b981' : 'var(--text-sec)', fontWeight: 500 }}>
              {todaySolved} solved today ({dailyGoalProgress}% of goal)
            </div>
          </div>
        </div>

        {/* Metric 2: Accuracy & Precision */}
        <div className="profile-bento-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-tert)', letterSpacing: '0.05em' }}>
              Overall Accuracy
            </span>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: overallAccuracy >= 70 ? 'rgba(16,185,129,0.12)' : 'rgba(245,158,11,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <TrendingUp style={{ width: 16, height: 16, color: overallAccuracy >= 70 ? '#10b981' : '#f59e0b' }} />
            </div>
          </div>
          <div>
            <div style={{ fontSize: 26, fontWeight: 800, color: overallAccuracy >= 70 ? '#10b981' : overallAccuracy >= 50 ? 'var(--text)' : '#ef4444', letterSpacing: '-0.5px', marginBottom: 4 }}>
              {overallAccuracy}%
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-sec)', fontWeight: 500 }}>
              {overallAccuracy >= 75 ? '🔥 High Cutoff Tier' : overallAccuracy >= 60 ? '⚡ Strong Precision' : '📈 Developing Accuracy'}
            </div>
          </div>
        </div>

        {/* Metric 3: Active Streak */}
        <div className="profile-bento-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-tert)', letterSpacing: '0.05em' }}>
              Daily Consistency
            </span>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(249,115,22,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Flame style={{ width: 16, height: 16, color: '#f97316' }} />
            </div>
          </div>
          <div>
            <div style={{ fontSize: 26, fontWeight: 800, color: '#f97316', letterSpacing: '-0.5px', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
              {stats.streak} <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-sec)' }}>Days</span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-sec)', fontWeight: 500 }}>
              {stats.streak >= 7 ? '🌟 Habit of Champions' : stats.streak > 0 ? '🔥 Streak Active' : 'Start practice today'}
            </div>
          </div>
        </div>

        {/* Metric 4: Total XP & Standing */}
        <div className="profile-bento-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-tert)', letterSpacing: '0.05em' }}>
              Exam Prep XP
            </span>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(139,92,246,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Zap style={{ width: 16, height: 16, color: '#8b5cf6' }} />
            </div>
          </div>
          <div>
            <div style={{ fontSize: 26, fontWeight: 800, color: '#8b5cf6', letterSpacing: '-0.5px', marginBottom: 4 }}>
              {stats.xp.toLocaleString()}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-sec)', fontWeight: 500 }}>
              Rank {level} · {levelName}
            </div>
          </div>
        </div>
      </div>

      {/* ── 3. Modular Tab Navigation Bar ── */}
      <div className="profile-tabs-nav" style={{ marginBottom: 20 }}>
        <button
          className={`profile-tab-btn ${activeTab === 'targets' ? 'active' : ''}`}
          onClick={() => setActiveTab('targets')}
        >
          <Target style={{ width: 15, height: 15 }} />
          Study Targets & Focus
        </button>

        <button
          className={`profile-tab-btn ${activeTab === 'analytics' ? 'active' : ''}`}
          onClick={() => setActiveTab('analytics')}
        >
          <BarChart3 style={{ width: 15, height: 15 }} />
          Subject & Pattern Mastery
        </button>

        <button
          className={`profile-tab-btn ${activeTab === 'membership' ? 'active' : ''}`}
          onClick={() => setActiveTab('membership')}
        >
          <Crown style={{ width: 15, height: 15 }} />
          VIP Privileges
        </button>

        <button
          className={`profile-tab-btn ${activeTab === 'account' ? 'active' : ''}`}
          onClick={() => setActiveTab('account')}
        >
          <ShieldCheck style={{ width: 15, height: 15 }} />
          Account & Security
        </button>
      </div>

      {/* ── 4. Tab Content Area ── */}
      <AnimatePresence mode="wait">
        {/* TAB 1: STUDY TARGETS & EXAM FOCUS */}
        {activeTab === 'targets' && (
          <motion.div
            key="targets"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            {/* Daily Practice Target Dial */}
            <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 16, padding: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px', color: 'var(--text)' }}>
                    Daily Question Practice Target
                  </h3>
                  <p style={{ fontSize: 13, color: 'var(--text-sec)', margin: 0 }}>
                    Consistent daily practice cements memory retention for Civil Services Prelims.
                  </p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: 20, fontWeight: 800, color: 'var(--blue)' }}>{dailyGoal}</span>
                  <span style={{ fontSize: 12, color: 'var(--text-tert)', marginLeft: 4 }}>Qs / day</span>
                </div>
              </div>

              {/* Goal Pills */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                {DAILY_GOAL_OPTIONS.map((g) => {
                  const isSelected = dailyGoal === g;
                  return (
                    <button
                      key={g}
                      onClick={() => updateDailyGoal(g)}
                      style={{
                        flex: '1 1 70px',
                        padding: '10px 14px',
                        borderRadius: 10,
                        border: isSelected ? '1.5px solid var(--blue)' : '1px solid var(--border)',
                        background: isSelected ? 'var(--blue-soft)' : 'var(--bg-alt)',
                        color: isSelected ? 'var(--blue)' : 'var(--text-sec)',
                        fontSize: 14,
                        fontWeight: isSelected ? 700 : 500,
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      {g} Qs
                    </button>
                  );
                })}
              </div>

              <div style={{ fontSize: 12, color: 'var(--text-sec)', background: 'var(--bg-canvas)', padding: '10px 14px', borderRadius: 8 }}>
                💡 At <strong>{dailyGoal} questions/day</strong>, you will solve approximately{' '}
                <strong style={{ color: 'var(--text)' }}>{(dailyGoal * 7).toLocaleString()} questions weekly</strong> and{' '}
                <strong style={{ color: 'var(--text)' }}>{(dailyGoal * 30).toLocaleString()} questions monthly</strong>.
              </div>
            </div>

            {/* Enrolled Commission Focus Selector */}
            <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 16, padding: '20px' }}>
              <div style={{ marginBottom: 14 }}>
                <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px', color: 'var(--text)' }}>
                  Enrolled Commissions & Target Exams
                </h3>
                <p style={{ fontSize: 13, color: 'var(--text-sec)', margin: 0 }}>
                  Select the public service commissions you are targeting to personalize your catalog and recommendations.
                </p>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {availableCommissions.map((comm) => {
                  const isEnrolled = enrolledExams.includes(comm);
                  return (
                    <button
                      key={comm}
                      onClick={() => toggleExam(comm)}
                      className="profile-exam-chip"
                      style={{
                        border: isEnrolled ? '1.5px solid var(--blue)' : '1px solid var(--border)',
                        background: isEnrolled ? 'var(--blue-soft)' : 'var(--bg-alt)',
                        color: isEnrolled ? 'var(--blue)' : 'var(--text-sec)',
                        fontWeight: isEnrolled ? 700 : 500,
                      }}
                    >
                      {isEnrolled ? (
                        <CheckCircle2 style={{ width: 13, height: 13, color: 'var(--blue)' }} />
                      ) : (
                        <Target style={{ width: 13, height: 13, opacity: 0.6 }} />
                      )}
                      {COMMISSION_LABELS[comm] || comm}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 7-Day Consistency Tracker */}
            <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 16, padding: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px', color: 'var(--text)' }}>
                    7-Day Practice Momentum
                  </h3>
                  <p style={{ fontSize: 13, color: 'var(--text-sec)', margin: 0 }}>
                    Track your daily study activity over the last 7 calendar days.
                  </p>
                </div>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-tert)' }}>Last 7 Days</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8 }}>
                {last7DaysActivity.map((day) => {
                  const hasActivity = day.count > 0;
                  const isToday = day.date === todayDateStr;
                  return (
                    <div
                      key={day.date}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 8,
                        padding: '12px 6px',
                        background: isToday ? 'rgba(59,130,246,0.06)' : 'var(--bg-alt)',
                        border: isToday ? '1.5px solid rgba(59,130,246,0.35)' : '1px solid var(--border)',
                        borderRadius: 12,
                      }}
                    >
                      <span style={{ fontSize: 11, fontWeight: 600, color: isToday ? 'var(--blue)' : 'var(--text-tert)' }}>
                        {day.label}
                      </span>
                      <div
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: '50%',
                          background: hasActivity ? 'rgba(16,185,129,0.15)' : 'var(--bg-canvas)',
                          border: hasActivity ? '1.5px solid #10b981' : '1px solid var(--border)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 11,
                          fontWeight: 700,
                          color: hasActivity ? '#10b981' : 'var(--text-tert)',
                        }}
                      >
                        {hasActivity ? day.count : 0}
                      </div>
                      <span style={{ fontSize: 10, color: 'var(--text-tert)' }}>
                        {hasActivity ? 'Qs' : '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}

        {/* TAB 2: SUBJECT & PATTERN MASTERY */}
        {activeTab === 'analytics' && (
          <motion.div
            key="analytics"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            {/* Subject Performance Breakdown */}
            <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 16, padding: '20px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px', color: 'var(--text)' }}>
                    Subject-wise Proficiency
                  </h3>
                  <p style={{ fontSize: 13, color: 'var(--text-sec)', margin: 0 }}>
                    Accuracy and question volume across General Studies and Optional topics.
                  </p>
                </div>
                <span style={{ fontSize: 12, color: 'var(--text-tert)', fontWeight: 600 }}>
                  {subjectBreakdown.length} Subjects Evaluated
                </span>
              </div>

              {subjectBreakdown.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {subjectBreakdown.map(([subject, { correct, total }]) => {
                    const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
                    const barColor = pct >= 75 ? '#10b981' : pct >= 50 ? '#f59e0b' : '#ef4444';
                    return (
                      <div
                        key={subject}
                        style={{
                          background: 'var(--bg-alt)',
                          border: '1px solid var(--border)',
                          borderRadius: 12,
                          padding: '12px 16px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                          <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>
                            {subject}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span style={{ fontSize: 11.5, color: 'var(--text-tert)' }}>
                              {correct}/{total} Correct
                            </span>
                            <span
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                color: barColor,
                                background: pct >= 75 ? 'rgba(16,185,129,0.1)' : 'rgba(245,158,11,0.1)',
                                padding: '2px 8px',
                                borderRadius: 6,
                              }}
                            >
                              {pct}%
                            </span>
                          </div>
                        </div>
                        <div style={{ height: 6, background: 'var(--bg-canvas)', borderRadius: 3, overflow: 'hidden' }}>
                          <div style={{ width: `${pct}%`, height: '100%', background: barColor, borderRadius: 3 }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '30px 20px', color: 'var(--text-sec)' }}>
                  <HelpCircle style={{ width: 32, height: 32, margin: '0 auto 10px', opacity: 0.5 }} />
                  <div style={{ fontSize: 14, fontWeight: 600 }}>No practice data logged yet</div>
                  <div style={{ fontSize: 12, color: 'var(--text-tert)', marginTop: 4 }}>
                    Attempt questions in Practice Mode or Full Mock to see your subject strengths.
                  </div>
                </div>
              )}
            </div>

            {/* Pattern Intelligence Breakdown */}
            {patternBreakdown.length > 0 && (
              <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 16, padding: '20px' }}>
                <div style={{ marginBottom: 14 }}>
                  <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px', color: 'var(--text)' }}>
                    Pattern Intelligence Diagnostics
                  </h3>
                  <p style={{ fontSize: 13, color: 'var(--text-sec)', margin: 0 }}>
                    Performance on UPSC/State PSC question archetypes (Statements, Match Lists, Chronology).
                  </p>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                  {patternBreakdown.map(([pattern, { correct, total }]) => {
                    const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
                    return (
                      <div
                        key={pattern}
                        style={{
                          background: 'var(--bg-alt)',
                          border: '1px solid var(--border)',
                          borderRadius: 10,
                          padding: '12px 14px',
                        }}
                      >
                        <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--blue)', marginBottom: 4 }}>
                          {pattern}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>{pct}%</span>
                          <span style={{ fontSize: 11, color: 'var(--text-tert)' }}>{total} questions</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* TAB 3: MEMBERSHIP & VIP PRIVILEGES */}
        {activeTab === 'membership' && (
          <motion.div
            key="membership"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            {/* VIP Card */}
            <div
              style={{
                position: 'relative',
                background: isPremium
                  ? 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #064e3b 100%)'
                  : 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                color: 'white',
                borderRadius: 20,
                padding: '28px',
                border: '1px solid rgba(255,255,255,0.12)',
                boxShadow: '0 12px 32px -8px rgba(0,0,0,0.3)',
                overflow: 'hidden',
              }}
            >
              {/* Background ambient shine */}
              <div
                style={{
                  position: 'absolute',
                  top: -50,
                  right: -50,
                  width: 200,
                  height: 200,
                  borderRadius: '50%',
                  background: isPremium ? 'rgba(16,185,129,0.15)' : 'rgba(59,130,246,0.12)',
                  filter: 'blur(40px)',
                }}
              />

              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24, position: 'relative' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <Crown style={{ width: 20, height: 20, color: isPremium ? '#34d399' : '#fbbf24' }} />
                    <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.7)' }}>
                      {isPremium ? 'Executive Officer Tier' : 'Aspirant Standard Tier'}
                    </span>
                  </div>
                  <h3 style={{ fontSize: 24, fontWeight: 800, margin: 0, letterSpacing: '-0.3px' }}>
                    {isPremium ? 'Pariksha AI Premium' : 'Free Trial Access'}
                  </h3>
                </div>

                <span
                  style={{
                    padding: '4px 12px',
                    borderRadius: 99,
                    fontSize: 11.5,
                    fontWeight: 700,
                    background: isPremium ? 'rgba(16,185,129,0.25)' : 'rgba(255,255,255,0.15)',
                    border: `1px solid ${isPremium ? 'rgba(16,185,129,0.4)' : 'rgba(255,255,255,0.2)'}`,
                    color: isPremium ? '#34d399' : 'white',
                  }}
                >
                  {isPremium ? 'Active' : 'Basic'}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 24, position: 'relative' }}>
                {[
                  'Official PYQs Across All 12 Commissions',
                  'AI-Powered Step-by-Step Explanations',
                  'Unlimited Bookmarks & Practice Queues',
                  'Complete Timed Exam Sessions',
                  'Pattern Intelligence & Trap Detection',
                  'Comprehensive Performance Analytics',
                ].map((perk) => (
                  <div key={perk} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'rgba(255,255,255,0.85)' }}>
                    <CheckCircle2 style={{ width: 15, height: 15, color: isPremium ? '#34d399' : '#38bdf8', flexShrink: 0 }} />
                    <span>{perk}</span>
                  </div>
                ))}
              </div>

              {!isPremium && (
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
                  <div>
                    <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.7)' }}>Special Aspirant Launch Pricing</div>
                    <div style={{ fontSize: 18, fontWeight: 800, color: 'white' }}>
                      Flat 70% Off <span style={{ fontSize: 13, fontWeight: 500, opacity: 0.8 }}>· From ₹299</span>
                    </div>
                  </div>
                  <button
                    onClick={onUpgrade}
                    style={{
                      padding: '11px 24px',
                      borderRadius: 10,
                      background: 'linear-gradient(135deg, #10b981, #059669)',
                      border: 'none',
                      color: 'white',
                      fontSize: 14,
                      fontWeight: 700,
                      cursor: 'pointer',
                      boxShadow: '0 6px 18px rgba(16,185,129,0.4)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      fontFamily: 'inherit',
                    }}
                  >
                    <Crown style={{ width: 16, height: 16 }} /> Upgrade to Premium
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* TAB 4: ACCOUNT & SECURITY */}
        {activeTab === 'account' && (
          <motion.div
            key="account"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            {/* Identity & Credentials */}
            <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 16, padding: '20px' }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 16px', color: 'var(--text)' }}>
                Account Identity & Credentials
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: 'var(--text-tert)', textTransform: 'uppercase', marginBottom: 5 }}>
                    Display Name
                  </label>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      style={{
                        flex: 1,
                        padding: '10px 14px',
                        background: 'var(--bg-alt)',
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                        fontSize: 14,
                        color: 'var(--text)',
                        fontFamily: 'inherit',
                      }}
                      placeholder="Enter your full name"
                    />
                    {editingName.trim() !== (user.displayName || '') && (
                      <button
                        onClick={handleNameSave}
                        disabled={isSavingName}
                        style={{
                          padding: '10px 18px',
                          background: 'var(--blue)',
                          color: 'white',
                          border: 'none',
                          borderRadius: 8,
                          fontSize: 13,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {isSavingName ? 'Saving...' : 'Save Name'}
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: 'var(--text-tert)', textTransform: 'uppercase', marginBottom: 5 }}>
                    Google Registered Email
                  </label>
                  <div style={{ padding: '10px 14px', background: 'var(--bg-canvas)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 13.5, color: 'var(--text-sec)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span>{user.email}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#10b981', background: 'rgba(16,185,129,0.12)', padding: '2px 8px', borderRadius: 4 }}>
                      Verified
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Security & Authentication */}
            <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 16, padding: '20px' }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 16px', color: 'var(--text)' }}>
                Security & Verification
              </h3>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', background: 'var(--bg-alt)', border: '1px solid var(--border)', borderRadius: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 8, background: 'rgba(59,130,246,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Lock style={{ width: 18, height: 18, color: 'var(--blue)' }} />
                  </div>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>Google OAuth Security</div>
                    <div style={{ fontSize: 12, color: 'var(--text-sec)' }}>Protected by Google Identity & JWT token encryption</div>
                  </div>
                </div>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: '#10b981', background: 'rgba(16,185,129,0.12)', padding: '3px 10px', borderRadius: 99 }}>
                  Active
                </span>
              </div>
            </div>

            {/* Support & Legal Links */}
            <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 16, overflow: 'hidden' }}>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '16px 20px',
                  borderBottom: '1px solid var(--border)',
                  textDecoration: 'none',
                  color: 'inherit',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 8, background: 'rgba(99,102,241,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Mail style={{ width: 18, height: 18, color: '#6366f1' }} />
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>Official Support Desk</div>
                    <div style={{ fontSize: 12, color: 'var(--text-sec)' }}>{SUPPORT_EMAIL} · Technical, payment, or syllabus inquiries</div>
                  </div>
                </div>
                <ChevronRight style={{ width: 16, height: 16, color: 'var(--text-tert)' }} />
              </a>

              <button
                onClick={() => setView('legal')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  padding: '16px 20px',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontFamily: 'inherit',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div style={{ width: 36, height: 36, borderRadius: 8, background: 'rgba(16,185,129,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <FileText style={{ width: 18, height: 18, color: '#10b981' }} />
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>Privacy Policy & Terms of Service</div>
                    <div style={{ fontSize: 12, color: 'var(--text-sec)' }}>Data protection practices and platform usage terms</div>
                  </div>
                </div>
                <ChevronRight style={{ width: 16, height: 16, color: 'var(--text-tert)' }} />
              </button>
            </div>

            {/* Quality Assurance Disclaimer */}
            <div
              style={{
                display: 'flex',
                gap: 12,
                alignItems: 'flex-start',
                background: 'var(--warn-soft)',
                border: '1px solid rgba(217,119,6,0.25)',
                borderRadius: 14,
                padding: '14px 16px',
              }}
            >
              <HelpCircle style={{ width: 18, height: 18, color: 'var(--warn)', flexShrink: 0, marginTop: 2 }} />
              <div style={{ fontSize: 12.5, color: 'var(--text-sec)', lineHeight: 1.5 }}>
                <strong style={{ color: 'var(--text)' }}>Official Key Accuracy Guarantee:</strong> Every question and explanation is
                benchmarked against official commission keys. If you notice any discrepancy or discrepancy in a revised answer key, please flag the question or write to{' '}
                <a href={`mailto:${SUPPORT_EMAIL}`} style={{ color: 'var(--blue)', fontWeight: 600, textDecoration: 'none' }}>
                  {SUPPORT_EMAIL}
                </a>
                .
              </div>
            </div>

            {/* Sign Out Button */}
            <div style={{ paddingTop: 8 }}>
              <button
                onClick={handleLogout}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '11px 20px',
                  background: 'var(--bg)',
                  border: '1.5px solid rgba(239,68,68,0.3)',
                  borderRadius: 10,
                  color: '#ef4444',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'rgba(239,68,68,0.08)';
                  e.currentTarget.style.borderColor = '#ef4444';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'var(--bg)';
                  e.currentTarget.style.borderColor = 'rgba(239,68,68,0.3)';
                }}
              >
                <LogOut style={{ width: 16, height: 16 }} />
                Sign Out Account
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
