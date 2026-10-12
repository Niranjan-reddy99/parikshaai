import { ProfilePortrait } from "./ProfilePortrait";
import { useEffect, useState } from "react";
import { Check, LoaderCircle, UserRound } from "lucide-react";
import { supabase } from "../../supabase";
import {
  avatarPath,
  profileAvatars,
  profilePhoto,
} from "../../lib/profileAvatars";
import { withTimeout } from "../../lib/utils";
import { API_BASE } from "../../lib/api";
import type { AppUser } from "../../types";
import "./profile-avatars.css";

export function ProfileAvatarPicker({ user }: { user: AppUser }) {
  const current =
    profileAvatars.find((avatar) => avatarPath(avatar.id) === user.photoURL)
      ?.id ?? null;
  const [draft, setDraft] = useState<string | null>(current);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [pendingSync, setPendingSync] = useState<{
    photo: string | null;
  } | null>(null);
  useEffect(() => {
    setDraft(current);
    setMessage("");
  }, [current, user.uid]);
  useEffect(() => { setPendingSync(null); }, [user.uid]);
  async function syncLeaderboard(photo: string | null) {
    try {
      const token = await withTimeout(
        user.getIdToken(),
        10000,
        "Profile credentials timed out",
      );
      const response = await withTimeout(
        fetch(`${API_BASE}/me/profile-sync`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ photo_url: photo }),
        }),
        10000,
        "Leaderboard profile sync timed out",
      );
      if (!response.ok) throw new Error("Profile sync unavailable");
      setPendingSync(null);
      setMessage("Avatar saved to your account. Leaderboard update queued.");
    } catch {
      setPendingSync({ photo });
      setMessage(
        "Avatar saved to your account. Couldn’t update the leaderboard yet—please retry.",
      );
    }
  }
  async function save() {
    setSaving(true);
    setMessage("");
    setFailed(false);
    try {
      const { data, error } = await supabase.auth.updateUser({
        data: { pariksha_avatar_id: draft },
      });
      if (error) throw error;
      await syncLeaderboard(
        draft
          ? avatarPath(draft)
          : profilePhoto(data?.user?.user_metadata || {}),
      );
    } catch {
      setFailed(true);
      setMessage("Couldn’t save your avatar. Please try again.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="profile-portrait-picker" aria-label="Profile avatar">
      <div className="profile-portrait-heading">
        <div>
          <span>MAKE IT YOURS</span>
          <h2>Choose your portrait</h2>
          <p>
            A little personality for your study space. Keep your account photo
            or choose an illustrated avatar.
          </p>
        </div>
        <div
          className="profile-portrait-preview"
          aria-label="Selected avatar preview"
        >
          {draft ? (
            <ProfilePortrait
              src={avatarPath(draft)!}
              alt={profileAvatars.find((a) => a.id === draft)?.label}
            />
          ) : (
            <UserRound size={32} />
          )}
        </div>
      </div>
      <div
        className="profile-portrait-grid"
        role="group"
        aria-label="Choose an avatar"
      >
        <button
          type="button"
          aria-pressed={draft === null}
          disabled={saving}
          onClick={() => {
            setDraft(null);
            setMessage("");
          }}
        >
          <span className="profile-portrait-account">
            <UserRound size={30} />
          </span>
          <small>Account photo</small>
          {draft === null && (
            <Check className="profile-portrait-check" size={15} />
          )}
        </button>
        {profileAvatars.map((avatar) => (
          <button
            type="button"
            key={avatar.id}
            aria-pressed={draft === avatar.id}
            disabled={saving}
            onClick={() => {
              setDraft(avatar.id);
              setMessage("");
            }}
          >
            <ProfilePortrait src={avatarPath(avatar.id)!} alt="" />
            <small>{avatar.label}</small>
            {draft === avatar.id && (
              <Check className="profile-portrait-check" size={15} />
            )}
          </button>
        ))}
      </div>
      <div className="profile-portrait-footer">
        <p>Fictional portraits. Save your choice to your account.</p>
        <button
          type="button"
          disabled={saving || draft === current}
          onClick={() => void save()}
        >
          {saving ? (
            <LoaderCircle size={16} className="profile-portrait-spinner" />
          ) : (
            <Check size={16} />
          )}
          {saving ? "Saving…" : "Save avatar"}
        </button>
      </div>
      {pendingSync && (
        <button
          type="button"
          className="profile-portrait-sync-retry"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await syncLeaderboard(pendingSync.photo);
            } finally {
              setSaving(false);
            }
          }}
        >
          Retry leaderboard update
        </button>
      )}
      {message && (
        <p
          className="profile-portrait-message"
          role={failed ? "alert" : "status"}
        >
          {message}
        </p>
      )}
    </section>
  );
}
