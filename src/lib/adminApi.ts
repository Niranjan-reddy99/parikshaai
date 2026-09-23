import { API_BASE } from './api';
import { supabase } from '../supabase';

let adminAuthToken = '';
// NOTE: string moved inside DEV branch so Rollup tree-shakes it from the production bundle.
const rawAdminKey = import.meta.env.DEV
  ? ((import.meta.env.VITE_ADMIN_KEY as string | undefined) || 'upsc-admin-secret-2024')
  : undefined;

supabase.auth.onAuthStateChange((_event, session) => {
  adminAuthToken = session?.access_token ?? '';
});

supabase.auth.getSession().then(({ data }) => {
  adminAuthToken = data.session?.access_token ?? '';
});

export function setAdminAuthToken(token: string | null | undefined) {
  adminAuthToken = (token || '').trim();
}

export function hasAdminAuth() {
  return Boolean(adminAuthToken || rawAdminKey);
}

export function adminHeaders(): HeadersInit {
  if (adminAuthToken) {
    return { Authorization: `Bearer ${adminAuthToken}` };
  }
  if (rawAdminKey) {
    return { 'x-admin-key': rawAdminKey };
  }
  throw new Error('Admin sign-in is required for admin requests.');
}

export { API_BASE };
