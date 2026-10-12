import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Camera,
  Check,
  ChevronRight,
  Crown,
  FileText,
  Flame,
  LifeBuoy,
  LoaderCircle,
  LogOut,
  Mail,
  Pencil,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { type AppUser, type CommissionMap, type View } from "../types";
import { localDateStr, type UserStats, xpToLevel } from "../lib/stats";
import { API_BASE } from "../lib/api";
import { supabase } from "../supabase";
import { useAuth } from "../contexts/AuthContext";
import { ProfileAvatarPicker } from "../components/profile/ProfileAvatarPicker";
import { ProfilePortrait } from "../components/profile/ProfilePortrait";
import "./profile-page.css";

interface ProfileViewProps {
  user: AppUser;
  stats: UserStats;
  commissionMap: CommissionMap;
  handleLogout: () => void;
  isPremium: boolean;
  onUpgrade: () => void;
  setView: (v: View) => void;
}
const GOALS = [10, 20, 30, 50, 75, 100];
const SUPPORT_EMAIL = "support@parikshagpt.in";
const LABELS: Record<string, string> = {
  UPSC: "UPSC CSE",
  APPSC: "APPSC",
  TSPSC: "TSPSC",
  TSLPRB: "Telangana Police",
  APSLPRB: "AP Police",
  APHC: "AP High Court",
  TSHC: "TS High Court",
  SSC: "SSC CGL / CHSL",
  IBPS: "IBPS Banking",
  RRB: "Railways",
  AP: "AP State Exams",
  TS: "TS State Exams",
};
type Section = "overview" | "preparation" | "account";
function readPreference(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function readExams(uid: string): string[] {
  try {
    const saved = JSON.parse(
      readPreference(`pyq_commissions_${uid}`) || "null",
    );
    return Array.isArray(saved) &&
      saved.every((value) => typeof value === "string")
      ? saved
      : ["UPSC", "APPSC", "TSPSC"];
  } catch {
    return ["UPSC", "APPSC", "TSPSC"];
  }
}
function Heading({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="pp-card-heading">
      <span className="pp-icon">{icon}</span>
      <div>
        <h2>{title}</h2>
        <p>{children}</p>
      </div>
    </div>
  );
}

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
  const [section, setSection] = useState<Section>("overview");
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user.displayName || "");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [avatar, setAvatar] = useState(user.photoURL || "");
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(
    null,
  );
  const photoInput = useRef<HTMLInputElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const [goal, setGoal] = useState(() => {
    const saved = Number(readPreference(`pyq_dailygoal_${user.uid}`));
    return GOALS.includes(saved) ? saved : 20;
  });
  const [target, setTarget] = useState(
    () =>
      readPreference(`pyq_targetcommission_${user.uid}`) ||
      Object.keys(commissionMap)[0] ||
      "UPSC",
  );
  const [exams, setExams] = useState(() => readExams(user.uid));
  useEffect(() => {
    setAvatar(user.photoURL || "");
  }, [user.photoURL]);
  useEffect(() => {
    if (!editing) setName(user.displayName || "");
  }, [user.displayName, editing]);
  useEffect(() => {
    if (editing) nameInput.current?.focus();
  }, [editing, section]);
  const { level, levelName, xpNext } = xpToLevel(stats.xp);
  const xpProgress = Math.min(100, Math.round((stats.xp / xpNext) * 100));
  const initials = (user.displayName || user.email || "You")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const totals = Object.values(stats.bySubject || {}).reduce(
    (sum, item) => ({
      correct: sum.correct + item.correct,
      total: sum.total + item.total,
    }),
    { correct: 0, total: 0 },
  );
  const accuracy = totals.total
    ? Math.round((totals.correct / totals.total) * 100)
    : null;
  const today = stats.dailyActivity?.[localDateStr()] || 0;
  const goalPercent = Math.min(100, Math.round((today / goal) * 100));
  const commissions = Object.keys(commissionMap).sort();
  const available = commissions.length
    ? commissions
    : ["UPSC", "APPSC", "TSPSC", "TSLPRB", "APSLPRB", "SSC", "IBPS"];
  const subjects = Object.entries(stats.bySubject || {})
    .filter(([, item]) => item.total > 0)
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 8);
  const patterns = Object.entries(stats.byPattern || {})
    .filter(([, item]) => item.total > 0)
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 6);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - 6 + index);
    return {
      key: localDateStr(date),
      label: date.toLocaleDateString("en-IN", { weekday: "short" }),
      count: stats.dailyActivity?.[localDateStr(date)] || 0,
    };
  });
  function notify(text: string, error = false) {
    setNotice({ text, error });
  }
  function writePreferences(
    values: Record<string, string>,
    success: () => void,
  ) {
    try {
      for (const [key, value] of Object.entries(values))
        localStorage.setItem(key, value);
      success();
      notify("Preparation preferences saved on this device.");
    } catch {
      notify("Couldn’t save your preferences. Please try again.", true);
    }
  }
  async function syncProfile(profile: {
    display_name?: string;
    photo_url?: string;
  }): Promise<boolean> {
    try {
      const token = await user.getIdToken();
      const response = await fetch(`${API_BASE}/me/profile-sync`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(profile),
      });
      if (!response.ok) return false;
      localStorage.setItem(
        `pariksha_profile_sync_v1:${user.uid}`,
        String(Date.now()),
      );
      return true;
    } catch {
      return false;
    }
  }
  function endEditing() {
    setEditing(false);
    requestAnimationFrame(() => editButton.current?.focus());
  }
  async function saveName() {
    const trimmed = name.trim();
    if (!trimmed) {
      notify("Please enter a display name.", true);
      return;
    }
    if (trimmed === user.displayName) {
      endEditing();
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({
        data: { full_name: trimmed },
      });
      if (error) throw error;
      updateDisplayName(trimmed);
      endEditing();
      const synced = await syncProfile({ display_name: trimmed });
      notify(
        synced
          ? "Display name saved."
          : "Name saved to your account. Progress pages may take longer to update.",
      );
    } catch {
      notify(
        "Couldn’t save your name. Your changes are still here—please try again.",
        true,
      );
    } finally {
      setSaving(false);
    }
  }
  async function uploadPhoto(file: File) {
    if (!file.type.startsWith("image/")) {
      notify("Choose an image file.", true);
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      notify("Choose a photo under 3 MB.", true);
      return;
    }
    setUploading(true);
    try {
      const extension =
        file.name
          .split(".")
          .pop()
          ?.toLowerCase()
          .replace(/[^a-z0-9]/g, "") || "jpg";
      const path = `${user.uid}/avatar-${Date.now()}.${extension}`;
      const { data, error } = await supabase.storage
        .from("profile-photos")
        .upload(path, file, { contentType: file.type, upsert: true });
      if (error) throw error;
      const {
        data: { publicUrl },
      } = supabase.storage.from("profile-photos").getPublicUrl(data.path);
      const { error: profileError } = await supabase.auth.updateUser({
        data: { avatar_url: publicUrl, pariksha_avatar_id: null },
      });
      if (profileError) throw profileError;
      setAvatar(publicUrl);
      const synced = await syncProfile({ photo_url: publicUrl });
      notify(
        synced
          ? "Profile photo saved."
          : "Photo saved to your account. Progress pages may take longer to update.",
      );
    } catch {
      notify("Couldn’t save your photo. Please try again.", true);
    } finally {
      setUploading(false);
      if (photoInput.current) photoInput.current.value = "";
    }
  }

  return (
    <main className="pp-page" aria-label="Your profile">
      <header className="pp-page-heading">
        <div>
          <span className="pp-eyebrow">
            <Sparkles size={14} /> YOUR STUDY SPACE
          </span>
          <h1>A little more you.</h1>
          <p>Your personality, your pace, your next step.</p>
        </div>
        <span className="pp-heading-sticker" aria-hidden="true">
          <BookOpen size={24} />
          <span>Make it yours</span>
          <svg viewBox="0 0 120 12">
            <path d="M3 8Q60 0 117 6" />
          </svg>
        </span>
      </header>
      {notice && (
        <div
          className={`pp-notice ${notice.error ? "is-error" : ""}`}
          role={notice.error ? "alert" : "status"}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setNotice(null)}
          >
            <X size={17} />
          </button>
        </div>
      )}
      <section className="pp-identity pp-card" aria-label="Profile overview">
        <div className="pp-identity-top">
          <div className="pp-photo-wrap">
            <div className="pp-photo">
              {avatar ? (
                <ProfilePortrait
                  src={avatar}
                  alt={`${user.displayName || "Your"} profile avatar`}
                  onError={() => setAvatar("")}
                />
              ) : (
                <span>{initials}</span>
              )}
            </div>
            <button
              type="button"
              className="pp-photo-button"
              onClick={() => photoInput.current?.click()}
              disabled={uploading}
              aria-label="Upload profile photo"
            >
              {uploading ? (
                <LoaderCircle size={17} className="pp-spin" />
              ) : (
                <Camera size={17} />
              )}
            </button>
          </div>
          <div className="pp-identity-copy">
            <span className="pp-plan-tag">
              {isPremium ? <Crown size={13} /> : <ShieldCheck size={13} />}
              {isPremium ? "Premium member" : "Free member"}
            </span>
            <h2>{user.displayName || "Welcome, aspirant"}</h2>
            <p>{user.email}</p>
            <span className="pp-target-label">
              <Target size={14} />
              {LABELS[target] || target} · {goal} questions a day
            </span>
          </div>
          <button
            ref={editButton}
            type="button"
            className="pp-button pp-button-secondary pp-edit"
            onClick={() => {
              setSection("account");
              setEditing(true);
            }}
          >
            <Pencil size={15} /> Edit profile
          </button>
        </div>
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void uploadPhoto(file);
          }}
        />
        <div className="pp-identity-bottom">
          <div className="pp-level">
            <span className="pp-icon">
              <Sparkles size={19} />
            </span>
            <div>
              <strong>
                Level {level} · {levelName}
              </strong>
              <p>
                {stats.xp.toLocaleString("en-IN")} /{" "}
                {xpNext.toLocaleString("en-IN")} XP
              </p>
            </div>
            <progress
              aria-label="Experience towards next level"
              value={xpProgress}
              max={100}
            />
          </div>
          <div className="pp-metrics">
            <div>
              <BookOpen size={17} />
              <strong>{stats.totalAnswered.toLocaleString("en-IN")}</strong>
              <span>Answered</span>
            </div>
            <div>
              <BarChart3 size={17} />
              <strong>{accuracy === null ? "—" : `${accuracy}%`}</strong>
              <span>Accuracy</span>
            </div>
            <div>
              <Flame size={17} />
              <strong>{stats.streak || 0}</strong>
              <span>Day streak</span>
            </div>
          </div>
        </div>
      </section>
      <div className="pp-layout">
        <div className="pp-main">
          <nav className="pp-sections" aria-label="Profile sections">
            {(
              [
                {
                  id: "overview",
                  label: "Overview",
                  icon: <Sparkles size={16} />,
                },
                {
                  id: "preparation",
                  label: "Preparation",
                  icon: <Target size={16} />,
                },
                {
                  id: "account",
                  label: "Account",
                  icon: <ShieldCheck size={16} />,
                },
              ] as const
            ).map((item) => (
              <button
                type="button"
                key={item.id}
                aria-current={section === item.id ? "page" : undefined}
                aria-controls="pp-section-content"
                onClick={() => setSection(item.id)}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>
          <div
            key={section}
            id="pp-section-content"
            className="pp-section-content"
          >
            {section === "overview" && (
              <>
                <ProfileAvatarPicker user={user} />
                <section className="pp-card">
                  <Heading
                    icon={<BarChart3 size={20} />}
                    title="Your practice, in perspective"
                  >
                    A clear picture of what you’ve worked on.
                  </Heading>
                  {subjects.length ? (
                    <div className="pp-subjects">
                      {subjects.map(([subject, item]) => {
                        const percent = Math.round(
                          (item.correct / item.total) * 100,
                        );
                        return (
                          <div key={subject} className="pp-subject">
                            <div>
                              <strong>{subject}</strong>
                              <span>
                                {item.correct} / {item.total} correct ·{" "}
                                {percent}%
                              </span>
                            </div>
                            <progress
                              aria-label={`${subject} accuracy`}
                              value={percent}
                              max={100}
                            />
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="pp-empty">
                      <span className="pp-empty-art" aria-hidden="true">
                        <BookOpen size={30} />
                        <Sparkles size={19} />
                      </span>
                      <h3>Your first chapter starts here.</h3>
                      <p>
                        Answer a few questions to see your subject strengths. A
                        small session is enough to get going.
                      </p>
                      <button
                        type="button"
                        className="pp-button"
                        onClick={() => setView("home")}
                      >
                        Find a paper <ArrowRight size={17} />
                      </button>
                    </div>
                  )}
                  {subjects.length > 0 && (
                    <button
                      type="button"
                      className="pp-text-button"
                      onClick={() => setView("dashboard")}
                    >
                      Open full progress review <ArrowRight size={16} />
                    </button>
                  )}
                </section>
                {patterns.length > 0 && (
                  <section className="pp-card">
                    <Heading
                      icon={<BookOpen size={20} />}
                      title="Question patterns"
                    >
                      See how you handle different question styles.
                    </Heading>
                    <div className="pp-patterns">
                      {patterns.map(([pattern, item]) => (
                        <div key={pattern}>
                          <span>{pattern}</span>
                          <strong>
                            {Math.round((item.correct / item.total) * 100)}%
                          </strong>
                          <small>{item.total} questions answered</small>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
            {section === "preparation" && (
              <>
                <section className="pp-card">
                  <Heading
                    icon={<Target size={20} />}
                    title="Set your daily pace"
                  >
                    A goal that fits your day beats an ambitious one you can’t
                    keep.
                  </Heading>
                  <div
                    className="pp-goals"
                    role="group"
                    aria-label="Daily question goal"
                  >
                    {GOALS.map((value) => (
                      <button
                        type="button"
                        key={value}
                        aria-label={`${value} questions`}
                        aria-pressed={goal === value}
                        onClick={() =>
                          writePreferences(
                            { [`pyq_dailygoal_${user.uid}`]: String(value) },
                            () => setGoal(value),
                          )
                        }
                      >
                        <strong>{value}</strong>
                        <span>questions</span>
                        {goal === value && <Check size={13} />}
                      </button>
                    ))}
                  </div>
                  <p className="pp-setting-note">
                    Preparation preferences are saved on this device.
                  </p>
                </section>
                <section className="pp-card">
                  <Heading
                    icon={<BookOpen size={20} />}
                    title="Make your focus clear"
                  >
                    Choose the target shown on your Home screen.
                  </Heading>
                  <label className="pp-field">
                    Primary target exam
                    <select
                      value={target}
                      onChange={(event) => {
                        const value = event.target.value;
                        writePreferences(
                          {
                            [`pyq_targetcommission_${user.uid}`]: value,
                            [`pyq_targetcommission_selected_${user.uid}`]:
                              "true",
                          },
                          () => setTarget(value),
                        );
                      }}
                    >
                      {[...new Set([target, ...available])].map((value) => (
                        <option key={value} value={value}>
                          {LABELS[value] || value}
                        </option>
                      ))}
                    </select>
                  </label>
                  <h3 className="pp-setting-title">
                    Other exams you’re preparing for
                  </h3>
                  <div
                    className="pp-exams"
                    role="group"
                    aria-label="Exam interests"
                  >
                    {[...new Set([...available, ...exams])].map((value) => (
                      <button
                        type="button"
                        key={value}
                        aria-pressed={exams.includes(value)}
                        onClick={() => {
                          const next = exams.includes(value)
                            ? exams.filter((exam) => exam !== value)
                            : [...exams, value];
                          writePreferences(
                            {
                              [`pyq_commissions_${user.uid}`]:
                                JSON.stringify(next),
                            },
                            () => setExams(next),
                          );
                        }}
                      >
                        {exams.includes(value) ? (
                          <Check size={14} />
                        ) : (
                          <span className="pp-unchecked" />
                        )}
                        {LABELS[value] || value}
                      </button>
                    ))}
                  </div>
                </section>
                <section className="pp-card">
                  <Heading
                    icon={<Flame size={20} />}
                    title="One week at a time"
                  >
                    Every practice session counts. A missed day is a chance to
                    restart.
                  </Heading>
                  <div className="pp-week">
                    {days.map((day, index) => (
                      <div
                        key={day.key}
                        data-today={index === 6}
                        data-active={day.count > 0}
                        aria-label={`${day.label}, ${day.count} questions${index === 6 ? ", today" : ""}`}
                      >
                        <span>{day.label}</span>
                        <strong>{day.count || "—"}</strong>
                        <small>{index === 6 ? "Today" : "Qs"}</small>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}
            {section === "account" && (
              <>
                <section className="pp-card">
                  <Heading
                    icon={<ShieldCheck size={20} />}
                    title="Personal details"
                  >
                    The name and photo that make this space yours.
                  </Heading>
                  {editing ? (
                    <form
                      className="pp-name-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void saveName();
                      }}
                    >
                      <label className="pp-field">
                        Display name
                        <input
                          ref={nameInput}
                          value={name}
                          maxLength={100}
                          onChange={(event) => setName(event.target.value)}
                          disabled={saving}
                        />
                      </label>
                      <div>
                        <button
                          type="button"
                          className="pp-button pp-button-secondary"
                          onClick={endEditing}
                          disabled={saving}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="pp-button"
                          disabled={saving}
                        >
                          {saving ? "Saving…" : "Save changes"}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      className="pp-row"
                      onClick={() => setEditing(true)}
                    >
                      <span className="pp-icon">
                        <Pencil size={18} />
                      </span>
                      <span>
                        <strong>Display name</strong>
                        <small>{user.displayName || "Add your name"}</small>
                      </span>
                      <ChevronRight size={18} />
                    </button>
                  )}
                  <div className="pp-row pp-row-static">
                    <span className="pp-icon">
                      <Mail size={18} />
                    </span>
                    <span>
                      <strong>Email address</strong>
                      <small>{user.email || "No email available"}</small>
                    </span>
                    {user.emailVerified && (
                      <span className="pp-verified">
                        <Check size={12} /> Verified
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="pp-row"
                    onClick={() => photoInput.current?.click()}
                    disabled={uploading}
                  >
                    <span className="pp-icon">
                      <Camera size={18} />
                    </span>
                    <span>
                      <strong>
                        {uploading
                          ? "Uploading photo…"
                          : "Upload a profile photo"}
                      </strong>
                      <small>
                        Choose an image under 3 MB, or pick an avatar in
                        Overview.
                      </small>
                    </span>
                    <ChevronRight size={18} />
                  </button>
                </section>
                <section className="pp-card">
                  <Heading
                    icon={<LifeBuoy size={20} />}
                    title="We’re here to help"
                  >
                    Questions about your account, payment, or a paper?
                  </Heading>
                  <a className="pp-row" href={`mailto:${SUPPORT_EMAIL}`}>
                    <span className="pp-icon">
                      <Mail size={18} />
                    </span>
                    <span>
                      <strong>Contact support</strong>
                      <small>{SUPPORT_EMAIL}</small>
                    </span>
                    <ChevronRight size={18} />
                  </a>
                  <button
                    type="button"
                    className="pp-row"
                    onClick={() => setView("legal")}
                  >
                    <span className="pp-icon">
                      <FileText size={18} />
                    </span>
                    <span>
                      <strong>Privacy & terms</strong>
                      <small>Learn how your information is handled.</small>
                    </span>
                    <ChevronRight size={18} />
                  </button>
                  <p className="pp-setting-note">
                    Spotted a question error? Use its report button or email us
                    with the question details.
                  </p>
                </section>
                <section className="pp-signout">
                  <div>
                    <strong>Ready to step away?</strong>
                    <p>Your account stays here for your next session.</p>
                  </div>
                  <button
                    type="button"
                    className="pp-button pp-button-secondary"
                    onClick={handleLogout}
                  >
                    <LogOut size={17} /> Sign out
                  </button>
                </section>
              </>
            )}
          </div>
        </div>
        <aside className="pp-side" aria-label="Daily goal and membership">
          <section className="pp-card pp-daily">
            <span className="pp-eyebrow">
              <Target size={14} /> AT YOUR PACE
            </span>
            <h2>
              {today >= goal
                ? "A goal well met."
                : "Small steps. Real progress."}
            </h2>
            <p>
              {today >= goal
                ? "You’ve reached your question goal today. Take a moment to review what you learned."
                : "There’s room for a little practice today. Start where you are."}
            </p>
            <div className="pp-daily-progress">
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle className="pp-ring-track" cx="50" cy="50" r="42" />
                <circle
                  className="pp-ring-fill"
                  cx="50"
                  cy="50"
                  r="42"
                  pathLength="100"
                  strokeDasharray={`${goalPercent} 100`}
                />
              </svg>
              <span>
                <strong>
                  {today}
                  <small> / {goal}</small>
                </strong>
                <small>questions today</small>
              </span>
            </div>
            <progress
              className="pp-sr-only"
              aria-label="Daily question goal progress"
              value={Math.min(today, goal)}
              max={goal}
            />
            <button
              type="button"
              className="pp-button"
              onClick={() => setView("home")}
            >
              Browse papers <ArrowRight size={17} />
            </button>
            <button
              type="button"
              className="pp-text-button"
              onClick={() => setSection("preparation")}
            >
              Adjust your goal
            </button>
          </section>
          <section className="pp-card pp-membership">
            <span className="pp-icon">
              <Crown size={22} />
            </span>
            <span className="pp-eyebrow">YOUR MEMBERSHIP</span>
            <h2>
              {isPremium
                ? "Premium, ready for you."
                : "Your free starting point."}
            </h2>
            <p>
              {isPremium
                ? "Explore the papers and features available with your Premium membership."
                : "Start with one free paper per commission. Explore Premium when you’re ready for more."}
            </p>
            <div className="pp-membership-status">
              <Check size={15} />
              {isPremium ? "Premium active" : "Free plan"}
            </div>
            <button
              type="button"
              className="pp-text-button"
              onClick={() => (isPremium ? setView("premium") : onUpgrade())}
            >
              {isPremium ? "View membership" : "Explore Premium"}
              <ArrowRight size={16} />
            </button>
          </section>
        </aside>
      </div>
    </main>
  );
}
