import { API_BASE } from './api';
import { auth } from '../firebase';

const DEV_DEFAULT_ADMIN_KEY = 'upsc-admin-secret-2024';

const rawAdminKey =
  (typeof window !== 'undefined' ? (window as any).__ADMIN_APP_CONFIG__?.VITE_ADMIN_KEY : undefined) ||
  (import.meta.env.VITE_ADMIN_KEY as string | undefined) ||
  DEV_DEFAULT_ADMIN_KEY;

export function setAdminAuthToken(_token: string | null | undefined) {
  // no-op — token is now fetched fresh on every request via getIdToken()
}

export function hasAdminAuth() {
  return Boolean(auth?.currentUser || rawAdminKey);
}

export async function adminHeaders(): Promise<HeadersInit> {
  const headers: Record<string, string> = {};

  if (auth?.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    } catch {
      // fall through to rawAdminKey
    }
  }

  const key = rawAdminKey || DEV_DEFAULT_ADMIN_KEY;
  if (key) {
    headers['x-admin-key'] = key;
  }

  return headers;
}

export { API_BASE };
