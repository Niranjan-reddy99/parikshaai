/**
 * When a Google sign-in callback fails, Supabase sends the browser to the home page
 * with ?error=…&error_code=…&error_description=… in the address.
 *
 * The common case is harmless: the phone opens the callback page twice (back button,
 * a slow connection re-sending it). The first visit signs the student in; the
 * second finds the one-time sign-in code already used ("bad_oauth_state"). The
 * student is signed in but sees an error address.
 */
const OAUTH_ERROR_KEYS = ['error', 'error_code', 'error_description'] as const;

/** The error code in a sign-in return address, or null when there is none. */
export function readOAuthError(search: string): string | null {
  const params = new URLSearchParams(search);
  if (!params.has('error_code') && !params.has('error_description')) return null;
  return params.get('error_code') || params.get('error') || 'unknown';
}

/** The same address without the sign-in error (path, other query and hash kept). */
export function stripOAuthError(href: string): string {
  const url = new URL(href);
  OAUTH_ERROR_KEYS.forEach(key => url.searchParams.delete(key));
  return url.pathname + url.search + url.hash;
}
