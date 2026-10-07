import { API_BASE } from './api';
import { auth } from '../firebase';

export function setAdminAuthToken(_token: string | null | undefined) {
  // no-op — token is now fetched fresh on every request via getIdToken()
}

export function hasAdminAuth() {
  return Boolean(auth.currentUser);
}

export async function adminHeaders(): Promise<HeadersInit> {
  if (auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    return { Authorization: `Bearer ${token}` };
  }

  throw new Error('Admin sign-in is required for admin frontend requests.');
}

export { API_BASE };
