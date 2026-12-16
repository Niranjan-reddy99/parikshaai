import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, BarChart3, Bell, Camera, Check, ChevronRight, Crown, FileText, Flame, LogOut, Mail,
  Pencil, ShieldCheck, Star, Target, Trophy, UserRound, X,
} from 'lucide-react';
import { type AppUser, type CommissionMap, type View } from '../../types';
import { type UserStats, xpToLevel } from '../../lib/stats';
import { API_BASE } from '../../lib/api';
import { supabase } from '../../supabase';
import { photoProblem, uploadProfilePhoto } from '../../lib/profilePhoto';
import { useAuth } from '../../contexts/AuthContext';
import { Avatar } from '../../components/avatar/Avatar';
import { AvatarPicker } from '../../components/avatar/AvatarPicker';
import { ReminderSetting } from './ReminderSetting';
import { AdminReviewsPanel } from '../../components/reviews/AdminReviewsPanel';
import { askForReview } from '../../lib/reviews';
import { getCommissionEmblemSrc, getCommissionMark, getSubjectEmoji } from '../../lib/displayMeta';
import '../../styles/play/bank.css';
import '../../styles/play/profile.css';

const SUPPORT_EMAIL = 'support@parikshagpt.in';

export interface ProfilePageProps {
  user: AppUser;
  stats: UserStats;
  commissionMap: CommissionMap;
  handleLogout: () => void;
  isPremium: boolean;
  onUpgrade: () => void;
  setView: (v: View) => void;
}

const COMMISSION_ORDER = ['APPSC', 'TSPSC', 'UPSC', 'TSLPRB', 'APSLPRB', 'APHC', 'TSHC', 'SSC', 'IBPS', 'RRB', 'AP', 'TS'];

const COMMISSION_LABELS: Record<string, string> = {
  UPSC: 'UPSC',
  APPSC: 'APPSC',
  TSPSC: 'TSPSC',
  TSLPRB: 'TS Police',
  APSLPRB: 'AP Police',
  APHC: 'AP High Court',
  TSHC: 'TS High Court',
  SSC: 'SSC',
  IBPS: 'IBPS',
  RRB: 'RRB',
  AP: 'Other AP exams',
  TS: 'Other TS exams',
};

const DAILY_GOALS = [5, 10, 20, 30, 50];

function readLocal(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function writeLocal(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* private mode: keep the choice for this visit only */ }
}

function accuracyTone(pct: number): 'green' | 'amber' | 'coral' {
  if (pct >= 70) return 'green';
  if (pct >= 50) return 'amber';
  return 'coral';
}

export function ProfilePage({ user, stats, commissionMap, handleLogout, isPremium, onUpgrade, setView }: ProfilePageProps) {
  const { updateDisplayName } = useAuth();
  const { level, levelName, xpNext } = xpToLevel(stats.xp);
  const xpProgress = Math.min(100, Math.round((stats.xp / Math.max(xpNext, 1)) * 100));
  const xpToGo = Math.max(xpNext - stats.xp, 0);

  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.displayName || '');
  const [savingName, setSavingName] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState(user.photoURL || '');
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const messageTimer = useRef<number | null>(null);

  const [dailyGoal, setDailyGoal] = useState<number>(() => Number(readLocal(`pyq_dailygoal_${user.uid}`)) || 20);
  const [targetExam, setTargetExam] = useState<string>(() => readLocal(`pyq_targetcommission_${user.uid}`) || '');

  const commissions = useMemo(() => Object.keys(commissionMap).sort((a, b) => {
    const ai = COMMISSION_ORDER.indexOf(a);
    const bi = COMMISSION_ORDER.indexOf(b);
    if (ai === -1 && bi === -1) return a.localeCompare(b);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  }), [commissionMap]);

  const totals = useMemo(() => Object.values(stats.bySubject || {}).reduce(
    (acc, item) => ({ correct: acc.correct + item.correct, total: acc.total + item.total }),
    { correct: 0, total: 0 },
  ), [stats.bySubject]);
  const accuracy = totals.total ? Math.round((totals.correct / totals.total) * 100) : 0;

  const subjects = useMemo(() =>
    Object.entries(stats.bySubject || {})
      .filter(([, v]) => v.total > 0)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 6)
      .map(([subject, v]) => ({ subject, total: v.total, pct: Math.round((v.correct / v.total) * 100) })),
    [stats.bySubject]);

  const notify = (text: string, ok = true) => {
    setMessage({ text, ok });
    if (messageTimer.current) window.clearTimeout(messageTimer.current);
    messageTimer.current = window.setTimeout(() => setMessage(null), 2200);
  };

  const syncProfile = async (profile: { displayName?: string; photoURL?: string }) => {
    try {
      const token = await user.getIdToken();
      await fetch(`${API_BASE}/me/profile-sync`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: profile.displayName ?? user.displayName ?? '',
          photo_url: profile.photoURL ?? avatarUrl ?? user.photoURL ?? '',
        }),
      });
      writeLocal(`pariksha_profile_sync_v1:${user.uid}`, String(Date.now()));
    } catch { /* the leaderboard picks the new name up on the next sync */ }
  };

  const saveName = async () => {
    const trimmed = name.trim();
    if (!trimmed) { notify('Your name cannot be empty', false); return; }
    if (trimmed === (user.displayName || '')) { setEditing(false); return; }
    setSavingName(true);
    try {
      const { error } = await supabase.auth.updateUser({ data: { full_name: trimmed } });
      if (error) throw error;
      await syncProfile({ displayName: trimmed });
      updateDisplayName(trimmed);
      setEditing(false);
      notify('Name saved');
    } catch {
      notify('Could not save your name. Try again.', false);
    } finally {
      setSavingName(false);
    }
  };

  const uploadPhoto = async (file: File) => {
    const problem = photoProblem(file);
    if (problem) { notify(problem, false); return; }
    setPhotoUploading(true);
    try {
      const publicUrl = await uploadProfilePhoto(user.uid, file);
      // An uploaded photo replaces any illustrated avatar they had chosen.
      // Saved under our own key: Google rewrites avatar_url at every sign-in.
      const { error: saveError } = await supabase.auth.updateUser({ data: { pariksha_photo_url: publicUrl, pariksha_avatar_id: null } });
      if (saveError) throw saveError;
      setAvatarUrl(publicUrl);
      await syncProfile({ photoURL: publicUrl });
      // The leaderboard reads the avatar choice from the profile table: clear it too.
      try {
        const token = await user.getIdToken();
        await fetch(`${API_BASE}/me/avatar`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ avatar_id: null }),
        });
      } catch { /* picked up the next time they save an avatar */ }
      notify('Photo updated');
    } catch {
      notify('Could not upload the photo. Try again.', false);
    } finally {
      setPhotoUploading(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const chooseExam = (commission: string) => {
    setTargetExam(commission);
    writeLocal(`pyq_targetcommission_${user.uid}`, commission);
    writeLocal(`pyq_targetcommission_selected_${user.uid}`, 'true');
    notify(`Home now shows ${COMMISSION_LABELS[commission] ?? commission}`);
  };

  const chooseGoal = (goal: number) => {
    setDailyGoal(goal);
    writeLocal(`pyq_dailygoal_${user.uid}`, String(goal));
    notify(`Daily goal set to ${goal} questions`);
  };

  const displayName = user.displayName || 'Aspirant';

  return (
    <main className="qb pf">
      <div className="pf-toast" role="status" aria-live="polite">
        {message && (
          <span data-ok={message.ok || undefined}>
            {message.ok ? <Check size={15} /> : <AlertTriangle size={15} />} {message.text}
          </span>
        )}
      </div>

      <AvatarPicker
        user={user}
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSaved={(m) => notify(m)}
        onUploadPhoto={() => photoInputRef.current?.click()}
      />
      <input
        ref={photoInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void uploadPhoto(file);
        }}
      />

      {/* ── Who you are ─────────────────────────────────────── */}
      <section className="pf-hero ph-rise" style={{ ['--i' as string]: 0 }}>
        <div className="pf-hero-top">
          <button
            type="button"
            className="pf-avatar"
            onClick={() => setPickerOpen(true)}
            disabled={photoUploading}
            aria-label="Change your picture"
          >
            <Avatar src={user.photoURL || avatarUrl} name={displayName} size={84} motion="idle" />
            <span className="pf-avatar-cam"><Camera size={14} /></span>
            <span className="pf-avatar-level" aria-hidden="true">{level}</span>
          </button>

          <div className="pf-who">
            {editing ? (
              <form
                className="pf-name-edit"
                onSubmit={(e) => { e.preventDefault(); void saveName(); }}
              >
                <label htmlFor="pf-name" className="pf-sr">Your name</label>
                <input
                  id="pf-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={60}
                  autoFocus
                  placeholder="Your name"
                />
                <button type="submit" className="qb-btn qb-btn-sm" disabled={savingName}>
                  {savingName ? 'Saving…' : 'Save'}
                </button>
                <button
                  type="button"
                  className="pf-icon-btn"
                  aria-label="Cancel"
                  onClick={() => { setName(user.displayName || ''); setEditing(false); }}
                >
                  <X size={16} />
                </button>
              </form>
            ) : (
              <div className="pf-name-row">
                <h1>{displayName}</h1>
                <button type="button" className="pf-icon-btn" onClick={() => setEditing(true)} aria-label="Edit your name">
                  <Pencil size={15} />
                </button>
              </div>
            )}
            <p className="pf-email">{user.email}</p>
            <span className="pf-level">Level {level} · {levelName}</span>
          </div>
        </div>

        <div className="pf-xp">
          <div className="pf-xp-labels">
            <b>{stats.xp.toLocaleString('en-IN')} XP</b>
            <span>{xpToGo.toLocaleString('en-IN')} XP more to reach Level {level + 1}</span>
          </div>
          <div className="pf-xp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={xpProgress} aria-label="Progress to next level">
            <span style={{ width: `${xpProgress}%` }} />
          </div>
        </div>

        <ul className="pf-stats">
          <li data-tone="sky"><BarChart3 size={18} /><b>{stats.totalAnswered.toLocaleString('en-IN')}</b><small>Questions done</small></li>
          <li data-tone={accuracyTone(accuracy)}><Target size={18} /><b>{totals.total ? `${accuracy}%` : '—'}</b><small>Correct</small></li>
          <li data-tone="amber"><Flame size={18} /><b>{stats.streak || 0}</b><small>Day streak</small></li>
          <li data-tone="violet"><Trophy size={18} /><b>{level}</b><small>Level</small></li>
        </ul>
      </section>

      {/* ── Plan ────────────────────────────────────────────── */}
      <section className="pf-plan ph-rise" data-premium={isPremium || undefined} style={{ ['--i' as string]: 1 }}>
        <span className="pf-plan-icon"><Crown size={22} /></span>
        <div className="pf-plan-copy">
          <small>Your plan</small>
          <h2>{isPremium ? 'Premium' : 'Free plan'}</h2>
          <p>{isPremium ? 'Every paper and every feature is unlocked.' : 'One free paper for each exam board. Premium unlocks every paper.'}</p>
        </div>
        {isPremium
          ? <span className="pf-plan-active"><Check size={14} /> Active</span>
          : <button type="button" className="qb-btn" onClick={onUpgrade}>See Premium <ChevronRight size={16} /></button>}
      </section>

      <div className="pf-grid">
        <div className="pf-col">
          {/* ── Preparation ─────────────────────────────────── */}
          <section className="pf-card ph-rise" style={{ ['--i' as string]: 2 }}>
            <header className="pf-card-head">
              <span data-tone="teal"><Target size={18} /></span>
              <div>
                <h2>Your exam</h2>
                <p>Home shows papers and daily practice for this exam.</p>
              </div>
            </header>
            <div className="pf-exams" role="radiogroup" aria-label="Exam you are preparing for">
              {commissions.map((c) => {
                const emblem = getCommissionEmblemSrc(c);
                const on = targetExam === c;
                return (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={on}
                    key={c}
                    data-on={on || undefined}
                    onClick={() => chooseExam(c)}
                  >
                    <span className="pf-exam-mark" aria-hidden="true">
                      {emblem ? <img src={emblem} alt="" width={26} height={26} loading="lazy" /> : getCommissionMark(c)}
                    </span>
                    <span>{COMMISSION_LABELS[c] ?? c}</span>
                    {on && <Check size={15} className="pf-exam-check" />}
                  </button>
                );
              })}
            </div>

            <div className="pf-divider" />

            <header className="pf-card-head">
              <span data-tone="amber"><Flame size={18} /></span>
              <div>
                <h2>Daily goal</h2>
                <p>How many questions you want to do each day.</p>
              </div>
            </header>
            <div className="pf-goals" role="radiogroup" aria-label="Daily question goal">
              {DAILY_GOALS.map((g) => (
                <button
                  type="button"
                  role="radio"
                  aria-checked={dailyGoal === g}
                  key={g}
                  data-on={dailyGoal === g || undefined}
                  onClick={() => chooseGoal(g)}
                >
                  <b>{g}</b>
                  <small>{g <= 5 ? 'Light' : g <= 10 ? 'Easy' : g <= 20 ? 'Steady' : g <= 30 ? 'Serious' : 'Intense'}</small>
                </button>
              ))}
            </div>
          </section>

          {/* ── Subjects ────────────────────────────────────── */}
          <section className="pf-card ph-rise" style={{ ['--i' as string]: 3 }}>
            <header className="pf-card-head">
              <span data-tone="sky"><BarChart3 size={18} /></span>
              <div>
                <h2>How you do in each subject</h2>
                <p>Share of questions you got right.</p>
              </div>
            </header>
            {subjects.length === 0 ? (
              <p className="pf-empty">Answer a few questions and your subjects show up here.</p>
            ) : (
              <ul className="pf-subjects">
                {subjects.map((s) => (
                  <li key={s.subject} data-tone={accuracyTone(s.pct)}>
                    <span className="pf-subject-emoji" aria-hidden="true">{getSubjectEmoji(s.subject)}</span>
                    <div className="pf-subject-copy">
                      <div><b title={s.subject}>{s.subject}</b><span>{s.pct}%</span></div>
                      <div className="pf-subject-bar"><span style={{ width: `${Math.max(s.pct, 3)}%` }} /></div>
                      <small>{s.total.toLocaleString('en-IN')} questions</small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="pf-col">
          {/* ── Account ─────────────────────────────────────── */}
          <section className="pf-card ph-rise" style={{ ['--i' as string]: 4 }}>
            <header className="pf-card-head">
              <span data-tone="violet"><ShieldCheck size={18} /></span>
              <div>
                <h2>Account</h2>
                <p>Your details and how you sign in.</p>
              </div>
            </header>
            <ul className="pf-rows">
              <li>
                <button type="button" className="pf-row" onClick={() => setEditing(true)}>
                  <span className="pf-row-icon"><UserRound size={17} /></span>
                  <span className="pf-row-copy"><b>Name</b><small>{user.displayName || 'Not set'}</small></span>
                  <ChevronRight size={17} className="pf-row-go" />
                </button>
              </li>
              <li>
                <button type="button" className="pf-row" onClick={() => setPickerOpen(true)}>
                  <span className="pf-row-icon"><Camera size={17} /></span>
                  <span className="pf-row-copy"><b>Picture</b><small>Choose an avatar or upload a photo</small></span>
                  <ChevronRight size={17} className="pf-row-go" />
                </button>
              </li>
              <li>
                <div className="pf-row" data-static>
                  <span className="pf-row-icon"><Mail size={17} /></span>
                  <span className="pf-row-copy"><b>Email</b><small>{user.email}</small></span>
                  <span className="qb-tag" data-tone="line">Google</span>
                </div>
              </li>
            </ul>
          </section>

          {/* ── Notifications ───────────────────────────────── */}
          <section className="pf-card ph-rise" style={{ ['--i' as string]: 5 }}>
            <header className="pf-card-head">
              <span data-tone="coral"><Bell size={18} /></span>
              <div>
                <h2>Notifications</h2>
                <p>Reminders and news, on this device.</p>
              </div>
            </header>
            <ReminderSetting commission={targetExam || null} />
          </section>

          {/* ── Help ────────────────────────────────────────── */}
          <section className="pf-card ph-rise" style={{ ['--i' as string]: 6 }}>
            <header className="pf-card-head">
              <span data-tone="green"><Mail size={18} /></span>
              <div>
                <h2>Help</h2>
                <p>Payment, sign-in or paper problems.</p>
              </div>
            </header>
            <ul className="pf-rows">
              <li>
                <a className="pf-row" href={`mailto:${SUPPORT_EMAIL}`}>
                  <span className="pf-row-icon"><Mail size={17} /></span>
                  <span className="pf-row-copy"><b>Email support</b><small>{SUPPORT_EMAIL}</small></span>
                  <ChevronRight size={17} className="pf-row-go" />
                </a>
              </li>
              <li>
                <button type="button" className="pf-row" onClick={() => askForReview('profile', true)}>
                  <span className="pf-row-icon"><Star size={17} /></span>
                  <span className="pf-row-copy"><b>Rate ParikshaGPT</b><small>Tell us what helps and what to fix</small></span>
                  <ChevronRight size={17} className="pf-row-go" />
                </button>
              </li>
              <li>
                <button type="button" className="pf-row" onClick={() => setView('legal')}>
                  <span className="pf-row-icon"><FileText size={17} /></span>
                  <span className="pf-row-copy"><b>Privacy and terms</b><small>How we look after your data</small></span>
                  <ChevronRight size={17} className="pf-row-go" />
                </button>
              </li>
            </ul>
            <div className="pf-note">
              <AlertTriangle size={16} />
              <p>
                <b>Found a wrong answer?</b> Tap the flag on that question, or email{' '}
                <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. We check every report and fix it.
              </p>
            </div>
          </section>

          <AdminReviewsPanel />

          <section className="pf-signout ph-rise" style={{ ['--i' as string]: 7 }}>
            <div>
              <b>Signed in with Google</b>
              <small>Use the same Google account to sign back in.</small>
            </div>
            <button type="button" className="qb-btn qb-btn-ghost pf-signout-btn" onClick={handleLogout}>
              <LogOut size={16} /> Sign out
            </button>
          </section>
        </div>
      </div>
    </main>
  );
}
