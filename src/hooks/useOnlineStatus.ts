import { useEffect, useState } from "react";

/**
 * Tracks browser connectivity via the online/offline events. navigator.onLine
 * only reflects "has a network interface," not "can actually reach the
 * internet," so this is a best-effort signal — good enough to distinguish
 * "airplane mode / wifi dropped" from a slow-but-live connection, which is
 * the case that actually needs its own labeling (handled separately via
 * request timeouts, not this hook).
 */
export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return isOnline;
}
