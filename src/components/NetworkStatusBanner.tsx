import { useEffect, useRef, useState } from "react";
import { WifiOff, Wifi } from "lucide-react";
import { C } from "../lib/tokens";
import { useOnlineStatus } from "../hooks/useOnlineStatus";

// Network Information API — Chrome/Android only, not in the spec everywhere
// (notably absent on Safari/iOS). Read defensively and just skip the
// "slow connection" signal where it isn't available rather than guessing.
interface NetworkInformationLike {
  effectiveType?: "slow-2g" | "2g" | "3g" | "4g";
  addEventListener?: (type: "change", listener: () => void) => void;
  removeEventListener?: (type: "change", listener: () => void) => void;
}

function getConnection(): NetworkInformationLike | undefined {
  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    mozConnection?: NetworkInformationLike;
    webkitConnection?: NetworkInformationLike;
  };
  return nav.connection || nav.mozConnection || nav.webkitConnection;
}

function useSlowConnection(): boolean {
  const [isSlow, setIsSlow] = useState(() => {
    const type = getConnection()?.effectiveType;
    return type === "slow-2g" || type === "2g";
  });

  useEffect(() => {
    const connection = getConnection();
    if (!connection?.addEventListener) return;
    const update = () => {
      const type = connection.effectiveType;
      setIsSlow(type === "slow-2g" || type === "2g");
    };
    connection.addEventListener("change", update);
    return () => connection.removeEventListener?.("change", update);
  }, []);

  return isSlow;
}

const BACK_ONLINE_DISPLAY_MS = 2500;

/**
 * Persistent top-of-app connectivity banner. Mounted once at the true app
 * root (not inside the logged-in shell) so it covers every path — the
 * marketing landing page, auth screens, and the app itself — since a
 * logged-out visitor on a bad connection needs this just as much as a
 * logged-in one. Deliberately self-contained (no ToastProvider dependency)
 * so root placement doesn't require restructuring provider order.
 *
 * Three states, since they mean different things to a user:
 *  - fully offline: nothing will load, say so plainly.
 *  - flagged as a slow (2G-class) connection: things will still work, just
 *    slower than usual — a softer note, not an alarm.
 *  - just reconnected: a brief confirmation, then it gets out of the way.
 */
export function NetworkStatusBanner() {
  const isOnline = useOnlineStatus();
  const isSlow = useSlowConnection();
  const wasOffline = useRef(false);
  const [showBackOnline, setShowBackOnline] = useState(false);

  useEffect(() => {
    if (!isOnline) {
      wasOffline.current = true;
      setShowBackOnline(false);
      return;
    }
    if (wasOffline.current) {
      wasOffline.current = false;
      setShowBackOnline(true);
      const timer = window.setTimeout(() => setShowBackOnline(false), BACK_ONLINE_DISPLAY_MS);
      return () => window.clearTimeout(timer);
    }
  }, [isOnline]);

  if (isOnline && !isSlow && !showBackOnline) return null;

  const offline = !isOnline;
  const label = offline
    ? "You're offline — check your internet connection"
    : showBackOnline
      ? "Back online"
      : "Slow connection detected — some things may take longer to load";

  return (
    <div
      role="status"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        // Above every fixed header in the app (landing page header and the
        // in-app navbar both sit at z-index 100) and above the toast layer
        // (9999), but below full-screen auth/critical modals (99999+) so
        // those still take priority if one happens to be open.
        zIndex: 10000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        padding: "8px 16px",
        fontSize: 13,
        fontWeight: 600,
        color: offline ? "#fff" : showBackOnline ? C.success : C.warn,
        background: offline ? "var(--red)" : showBackOnline ? C.successDim : C.warnDim,
        borderBottom: `1px solid ${offline ? "var(--red)" : showBackOnline ? "var(--green)" : "var(--warn)"}`,
      }}
    >
      {offline ? <WifiOff size={14} /> : <Wifi size={14} />}
      <span>{label}</span>
    </div>
  );
}
