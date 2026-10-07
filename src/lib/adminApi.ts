import { API_BASE } from './api';
import { supabase } from '../supabase';

let adminAuthToken = '';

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
  return Boolean(adminAuthToken);
}

export function adminHeaders(): HeadersInit {
  if (adminAuthToken) {
    return { Authorization: `Bearer ${adminAuthToken}` };
  }
  throw new Error('Admin sign-in is required for admin requests.');
}

export { API_BASE };
