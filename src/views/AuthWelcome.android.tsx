import { useState } from "react";
import { BookOpenCheck, Loader2, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import { PWAInstallBanner } from "../components/PWAInstallBanner";

interface AuthWelcomeAndroidProps {
  onGoogleSignIn: () => Promise<void>;
  onDevLogin?: () => Promise<void>;
  onOpenLegal: () => void;
}

export function AuthWelcomeAndroid({ onGoogleSignIn, onDevLogin, onOpenLegal }: AuthWelcomeAndroidProps) {
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");
  const isLoading = status === "loading";

  const handleGoogleSignIn = async () => {
    if (isLoading) return;
    setError("");
    setStatus("loading");
    try {
      await onGoogleSignIn();
    } catch (err: any) {
      const message = friendlyAuthError(err?.code);
      if (!message) {
        setStatus("idle");
        return;
      }
      setError(message);
      setStatus("error");
    }
  };

  return (
    <main className="android-auth-screen">
      <section className="android-auth-card" aria-label="Sign in to ParikshaGPT">
        <div className="android-auth-brand-row">
          <img src="/icon.svg" alt="" className="android-auth-logo" />
          <div>
            <div className="android-auth-brand">Pariksha<span>GPT</span></div>
            <div className="android-auth-kicker">Previous-year practice app</div>
          </div>
        </div>

        <div className="android-auth-hero">
          <div className="android-auth-pill">
            <Sparkles size={15} />
            Built for serious aspirants
          </div>
          <h1>Pick up your preparation exactly where you left off.</h1>
          <p>
            Sign in to save attempts, bookmarks, exam history, and premium access across your devices.
          </p>
        </div>

        <div className="android-auth-benefits" aria-label="App benefits">
          <div>
            <BookOpenCheck size={20} />
            <span>Verified PYQs</span>
          </div>
          <div>
            <TrendingUp size={20} />
            <span>Progress tracking</span>
          </div>
          <div>
            <ShieldCheck size={20} />
            <span>Secure Google login</span>
          </div>
        </div>

        <button
          type="button"
          className="android-auth-google"
          onClick={handleGoogleSignIn}
          disabled={isLoading}
        >
          {isLoading ? (
            <Loader2 size={19} className="android-auth-spinner" />
          ) : (
            <GoogleIcon />
          )}
          <span>{isLoading ? "Opening Google..." : "Continue with Google"}</span>
        </button>

        {onDevLogin && (
          <button
            type="button"
            className="android-auth-google"
            style={{ marginTop: 10, background: "rgba(15, 159, 140, 0.12)", color: "#0f9f8c", border: "1px solid rgba(15, 159, 140, 0.3)" }}
            onClick={async () => {
              setStatus("loading");
              try { await onDevLogin(); } catch {}
              setStatus("idle");
            }}
            disabled={isLoading}
          >
            <span>Explore App (Dev Guest Mode)</span>
          </button>
        )}

        {error && <div className="android-auth-error">{error}</div>}

        <p className="android-auth-footnote">
          By continuing, you agree to our{" "}
          <button type="button" onClick={onOpenLegal}>Terms</button>
          {" "}and{" "}
          <button type="button" onClick={onOpenLegal}>Privacy Policy</button>.
        </p>
      </section>
      <PWAInstallBanner />
    </main>
  );
}

function GoogleIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
      <path fill="#FF3D00" d="m6.306 14.691 6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
      <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
      <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
    </svg>
  );
}

function friendlyAuthError(code?: string): string {
  switch (code) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "";
    case "auth/network-request-failed":
      return "Network error. Check your connection and try again.";
    case "auth/too-many-requests":
      return "Too many attempts. Try again in a few minutes.";
    default:
      return "Google sign-in failed. Please try again.";
  }
}
