import { useRef, useState } from 'react';
import { AlertTriangle, BarChart3, Camera, Check, ChevronRight, Crown, FileText, Flame, LogOut, Mail, Pencil, ShieldCheck, Target, Trophy, UserRound } from 'lucide-react';
import { type AppUser, type CommissionMap, type View } from '../types';
import { type UserStats, xpToLevel } from '../lib/stats';
import { API_BASE } from '../lib/adminApi';
import { Avatar } from '../components/avatar/Avatar';
import { AvatarPicker } from '../components/avatar/AvatarPicker';
import { supabase } from '../supabase';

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

const COMMISSION_ORDER = ['APPSC', 'TSPSC', 'UPSC', 'TSLPRB', 'APSLPRB', 'APHC', 'TSHC', 'SSC', 'IBPS', 'RRB', 'AP', 'TS'];
const DAILY_GOALS = [10, 20, 30, 50];

export function ProfileView({ user, stats, commissionMap, handleLogout, isPremium, onUpgrade, setView }: ProfileViewProps) {
  const { level, levelName, xpNext } = xpToLevel(stats.xp);
  const xpProgress = Math.min(100, Math.round((stats.xp / xpNext) * 100));
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.displayName || '');
  const [saving, setSaving] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState(user.photoURL || '');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [dailyGoal, setDailyGoal] = useState(() => Number(localStorage.getItem(`pyq_dailygoal_${user.uid}`)) || 20);
  const [targetExam, setTargetExam] = useState(() => localStorage.getItem(`pyq_targetcommission_${user.uid}`) || 'APPSC');

  const commissions = Object.keys(commissionMap).sort((a, b) => {
    const ai = COMMISSION_ORDER.indexOf(a);
    const bi = COMMISSION_ORDER.indexOf(b);
    if (ai === -1 && bi === -1) return a.localeCompare(b);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });

  const totals = Object.values(stats.bySubject || {}).reduce(
    (result, item) => ({ correct: result.correct + item.correct, total: result.total + item.total }),
    { correct: 0, total: 0 },
  );
  const accuracy = totals.total ? Math.round((totals.correct / totals.total) * 100) : 0;

  const initials = user.displayName
    ? user.displayName.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase()
    : user.email?.[0]?.toUpperCase() || '?';

  const notify = (text: string) => {
    setMessage(text);
    window.setTimeout(() => setMessage(null), 1800);
  };

  const syncProfile = async (profile?: { displayName?: string; photoURL?: string }) => {
    try {
      const token = await user.getIdToken();
      await fetch(`${API_BASE}/me/profile-sync`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: profile?.displayName ?? user.displayName ?? '',
          photo_url: profile?.photoURL ?? avatarUrl ?? user.photoURL ?? '',
        }),
      });
      localStorage.setItem(`pariksha_profile_sync_v1:${user.uid}`, String(Date.now()));
    } catch {}
  };

  const saveName = async () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === user.displayName) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ data: { full_name: trimmed } });
      if (error) throw error;
      await syncProfile({ displayName: trimmed });
      setEditing(false);
      notify('Profile updated');
    } catch {
      notify('Could not update profile');
    } finally {
      setSaving(false);
    }
  };

  const uploadProfilePhoto = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      notify('Choose an image file');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      notify('Photo must be under 3 MB');
      return;
    }

    setPhotoUploading(true);
    try {
      const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const path = `${user.uid}/avatar-${Date.now()}.${extension}`;
      const { data, error } = await supabase.storage
        .from('profile-photos')
        .upload(path, file, { contentType: file.type, upsert: true });
      if (error) throw error;
      const { data: { publicUrl } } = supabase.storage.from('profile-photos').getPublicUrl(data.path);
      // An uploaded photo replaces any illustrated avatar they had chosen.
      await supabase.auth.updateUser({ data: { avatar_url: publicUrl, pariksha_avatar_id: null } });
      setAvatarUrl(publicUrl);
      await syncProfile({ photoURL: publicUrl });
      notify('Photo updated');
    } catch {
      notify('Could not upload photo');
    } finally {
      setPhotoUploading(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const chooseExam = (commission: string) => {
    setTargetExam(commission);
    localStorage.setItem(`pyq_targetcommission_${user.uid}`, commission);
    localStorage.setItem(`pyq_targetcommission_selected_${user.uid}`, 'true');
    notify('Target exam saved');
  };

  const chooseGoal = (goal: number) => {
    setDailyGoal(goal);
    localStorage.setItem(`pyq_dailygoal_${user.uid}`, String(goal));
    notify('Daily goal saved');
  };

  return (
    <main className="profile-clean-shell">
      <header className="profile-clean-header">
        <div>
          <h1>Profile</h1>
          <p>Your account, progress, and daily preparation setup.</p>
        </div>
        {message && <span><Check size={14} /> {message}</span>}
      </header>

      <section className="profile-identity-card">
        <div className="profile-hero-top">
          <div className="profile-avatar-wrap">
            <button
              type="button"
              className="profile-avatar profile-avatar-upload"
              onClick={() => setPickerOpen(true)}
              disabled={photoUploading}
              aria-label="Change your avatar"
            >
              <Avatar src={user.photoURL || avatarUrl} name={user.displayName || user.email} size={68} motion="idle" />
              <span className="profile-avatar-hint"><Camera size={14} /> {photoUploading ? 'Uploading' : 'Change'}</span>
            </button>
            <span className="profile-avatar-level-badge">{level}</span>
          </div>
          <AvatarPicker
            user={user}
            open={pickerOpen}
            onClose={() => setPickerOpen(false)}
            onSaved={notify}
            onUploadPhoto={() => photoInputRef.current?.click()}
          />
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={event => {
              const file = event.target.files?.[0];
              if (file) void uploadProfilePhoto(file);
            }}
          />
          <div className="profile-identity-copy">
            <div>
              <h2>{user.displayName || 'Aspirant'}</h2>
              <span>Level {level} · {levelName}</span>
            </div>
            <p>{user.email}</p>
          </div>
          <button type="button" className="profile-edit-trigger" onClick={() => setEditing(true)}><Pencil size={15} /> Edit</button>
        </div>

        <div className="profile-xp-panel">
          <div>
            <strong>{stats.xp.toLocaleString('en-IN')} XP</strong>
            <span>{Math.max(xpNext - stats.xp, 0).toLocaleString('en-IN')} XP to next level</span>
          </div>
          <div className="profile-level-progress"><span style={{ width: `${xpProgress}%` }} /></div>
        </div>

        <div className="profile-metric-grid">
          <div data-metric="level"><Trophy size={16} /><strong>{level}</strong><span>Level</span></div>
          <div data-metric="streak"><Flame size={16} /><strong>{stats.streak || 0}</strong><span>Streak</span></div>
          <div data-metric="accuracy"><BarChart3 size={16} /><strong>{accuracy}%</strong><span>Accuracy</span></div>
        </div>
      </section>

      <section className={`profile-plan-card ${isPremium ? 'is-premium' : ''}`}>
        <span className="profile-plan-icon"><Crown size={20} /></span>
        <div>
          <span>YOUR PLAN</span>
          <h2>{isPremium ? 'Premium' : 'Free plan'}</h2>
          <p>{isPremium ? 'All available papers and premium features are unlocked.' : 'Includes one free paper per commission.'}</p>
        </div>
        {isPremium ? <strong><Check size={13} /> Active</strong> : <button type="button" onClick={onUpgrade}>View Premium <ChevronRight size={15} /></button>}
      </section>

      <section className="profile-clean-card">
        <div className="profile-section-heading">
          <span><Target size={18} /></span>
          <div><h2>Preparation</h2><p>Keep your Home screen focused on the right target.</p></div>
        </div>

        <div className="profile-setting-block">
          <div><strong>Target exam</strong><span>Select the exam you’re preparing for.</span></div>
          <div className="profile-exam-options">
            {commissions.map(commission => (
              <button type="button" key={commission} data-active={targetExam === commission} onClick={() => chooseExam(commission)}>
                {targetExam === commission && <Check size={12} />}{commission}
              </button>
            ))}
          </div>
        </div>

        <div className="profile-setting-block">
          <div><strong>Daily question goal</strong><span>Choose a realistic daily target.</span></div>
          <div className="profile-goal-options">
            {DAILY_GOALS.map(goal => (
              <button type="button" key={goal} data-active={dailyGoal === goal} onClick={() => chooseGoal(goal)}>
                <strong>{goal}</strong><span>questions</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="profile-clean-card">
        <div className="profile-section-heading">
          <span><ShieldCheck size={18} /></span>
          <div><h2>Account</h2><p>Personal details and secure sign-in.</p></div>
        </div>

        {editing ? (
          <div className="profile-name-editor">
            <label>Display name<input value={name} onChange={event => setName(event.target.value)} autoFocus /></label>
            <div><button type="button" onClick={() => { setName(user.displayName || ''); setEditing(false); }}>Cancel</button><button type="button" onClick={saveName} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></div>
          </div>
        ) : (
          <button type="button" className="profile-account-row" onClick={() => setEditing(true)}>
            <span><UserRound size={17} /></span><span><strong>Display name</strong><small>{user.displayName || 'Not set'}</small></span><ChevronRight size={17} />
          </button>
        )}

        <div className="profile-account-row is-static">
          <span><Mail size={17} /></span><span><strong>Email</strong><small>{user.email}</small></span><em>Google</em>
        </div>
      </section>

      <section className="profile-clean-card">
        <div className="profile-section-heading">
          <span><Mail size={18} /></span>
          <div><h2>Support & Legal</h2><p>Get help or review how we handle your data.</p></div>
        </div>

        <a className="profile-account-row" href={`mailto:${SUPPORT_EMAIL}`}>
          <span><Mail size={17} /></span><span><strong>Contact Support</strong><small>{SUPPORT_EMAIL}</small></span><ChevronRight size={17} />
        </a>

        <button type="button" className="profile-account-row" onClick={() => setView('legal')}>
          <span><FileText size={17} /></span><span><strong>Privacy Policy & Terms</strong><small>How we handle your data</small></span><ChevronRight size={17} />
        </button>

        <div className="profile-disclaimer-note">
          <AlertTriangle size={16} />
          <p><strong>Spotted a mistake?</strong> We check every question, answer and explanation, but errors can slip through. Use the flag button on that question, or email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> and we'll fix it.</p>
        </div>
      </section>

      <section className="profile-signout-section">
        <div><strong>Signed in securely with Google</strong><span>You can sign back in using the same Google account.</span></div>
        <button type="button" onClick={handleLogout}><LogOut size={16} /> Sign out</button>
      </section>
    </main>
  );
}
