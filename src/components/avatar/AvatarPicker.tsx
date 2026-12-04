import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../supabase';
import { API_BASE } from '../../lib/api';
import { AVATARS, avatarById, avatarIdFromUrl } from '../../lib/avatars';
import { phCapture } from '../../lib/posthog';
import type { AppUser } from '../../types';
import { Avatar } from './Avatar';
import './avatar-picker.css';

interface AvatarPickerProps {
  user: AppUser;
  open: boolean;
  onClose: () => void;
  /** Called after a successful save, with a short message for a toast. */
  onSaved?: (message: string) => void;
  /** When given, the sheet also offers "Upload a photo" (the app's own uploader). */
  onUploadPhoto?: () => void;
}

/** 'photo' means the Google photo (or initials when there is none). */
type Choice = string | 'photo';

/**
 * Choose your avatar: a bottom sheet on phones, a dialog on larger screens. The
 * choice is saved to the account (so every device shows it) and to the
 * leaderboard profile.
 */
export function AvatarPicker({ user, open, onClose, onSaved, onUploadPhoto }: AvatarPickerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const current: Choice = avatarIdFromUrl(user.photoURL) ?? 'photo';
  const [choice, setChoice] = useState<Choice>(current);
  const [googlePhoto, setGooglePhoto] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [bump, setBump] = useState(0);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      setChoice(current);
      setError('');
      d.showModal();
      phCapture('avatar_picker_opened', { current: current === 'photo' ? 'photo' : current });
      void supabase.auth.getSession().then(({ data }) => {
        const meta = (data.session?.user.user_metadata ?? {}) as Record<string, unknown>;
        const photo = meta.avatar_url ?? meta.picture;
        setGooglePhoto(typeof photo === 'string' && photo ? photo : null);
      }).catch(() => setGooglePhoto(null));
    } else if (!open && d.open) {
      d.close();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const pick = (c: Choice) => {
    setChoice(c);
    setBump((n) => n + 1);
    setError('');
  };

  const save = async () => {
    if (choice === current) { onClose(); return; }
    setSaving(true);
    setError('');
    const avatarId = choice === 'photo' ? null : choice;
    try {
      const { error: authError } = await supabase.auth.updateUser({ data: { pariksha_avatar_id: avatarId } });
      if (authError) throw authError;
      // Leaderboards read the avatar from the profile table; a failure here only
      // delays it showing there, so it does not block the save.
      try {
        const token = await user.getIdToken();
        await fetch(`${API_BASE}/me/avatar`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ avatar_id: avatarId }),
        });
      } catch { /* retried the next time they save */ }
      phCapture('avatar_saved', { avatar: avatarId ?? 'photo' });
      onSaved?.(avatarId ? `Say hi to ${avatarById(avatarId)?.vibe ?? 'your new avatar'}!` : 'Back to your own photo.');
      onClose();
    } catch {
      setError("Couldn't save right now. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const selected = choice === 'photo' ? null : avatarById(choice);

  return (
    <dialog
      ref={dialog}
      className="pg-picker"
      aria-labelledby="pg-picker-title"
      onCancel={(e) => { if (saving) e.preventDefault(); }}
      onClose={onClose}
      onClick={(e) => { if (e.target === dialog.current && !saving) onClose(); }}
    >
      {open && (
        <div className="pg-picker-body">
          <div className="pg-picker-grab" aria-hidden="true" />
          <button type="button" className="pg-picker-close" onClick={onClose} disabled={saving} aria-label="Close">✕</button>

          <div className="pg-picker-hero">
            <div className="pg-picker-stage">
              <span className="pg-picker-glow" aria-hidden="true" />
              <span key={bump} className="pg-picker-preview">
                <Avatar
                  avatarId={selected?.id}
                  src={selected ? null : googlePhoto}
                  name={user.displayName}
                  size={112}
                  motion={bump ? 'cheer' : 'idle'}
                  label="Selected avatar"
                />
              </span>
            </div>
            <div>
              <p className="pg-picker-eyebrow">Make it yours</p>
              <h2 id="pg-picker-title">Pick your avatar</h2>
              <p className="pg-picker-sub">
                {selected ? <><b>{selected.vibe}</b> · shown on your profile and on every leaderboard.</> : 'Shown on your profile and on every leaderboard.'}
              </p>
            </div>
          </div>

          <div className="pg-picker-grid" role="radiogroup" aria-label="Avatars">
            {AVATARS.map((a, i) => (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={choice === a.id}
                aria-label={a.vibe}
                className={`pg-picker-option pg-avatar-hello${choice === a.id ? ' is-on' : ''}`}
                style={{ animationDelay: `${60 + i * 45}ms` }}
                onClick={() => pick(a.id)}
              >
                <Avatar avatarId={a.id} size={68} />
                <span className="pg-picker-vibe">{a.vibe}</span>
                {choice === a.id && <span className="pg-picker-check" aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>

          <button
            type="button"
            role="radio"
            aria-checked={choice === 'photo'}
            className={`pg-picker-photo${choice === 'photo' ? ' is-on' : ''}`}
            onClick={() => pick('photo')}
          >
            <Avatar src={googlePhoto} name={user.displayName} size={36} />
            <span>{googlePhoto ? 'Use my own photo' : 'Use my initials'}</span>
            {choice === 'photo' && <span className="pg-picker-check is-inline" aria-hidden="true">✓</span>}
          </button>

          {onUploadPhoto && (
            <button type="button" className="pg-picker-upload" onClick={() => { onClose(); onUploadPhoto(); }} disabled={saving}>
              📷 Upload a new photo
            </button>
          )}

          {error && <p className="pg-picker-error" role="alert">{error}</p>}

          <div className="pg-picker-actions">
            <button type="button" className="pg-picker-btn is-ghost" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="button" className="pg-picker-btn is-primary" onClick={() => void save()} disabled={saving}>
              {saving ? 'Saving…' : choice === current ? 'Done' : 'Save avatar'}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
