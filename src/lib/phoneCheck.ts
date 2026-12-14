/* The phone check before the free Premium day: Google (Firebase Authentication, the
   project in firebaseConfig) sends a one-time SMS code to an Indian mobile number,
   the student types it, and we get a short-lived Google token that proves they hold
   that number. The server checks the token and keeps only a scrambled form of the
   number (backend: subscriptions._verified_free_day_phone, start_free_premium_day).

   Nothing is kept in the browser: the Firebase session lives in memory only, and the
   phone sign-in Firebase creates is deleted again as soon as the token is in hand, so
   the number is not left in our Firebase user list either. Firebase is loaded only
   when a student reaches this step, so it costs every other page nothing. */

import type { FirebaseError } from 'firebase/app';
import type { Auth, ConfirmationResult, RecaptchaVerifier } from 'firebase/auth';

export type PhoneCheckProblem =
  | 'invalid_number'
  | 'too_many'
  | 'wrong_code'
  | 'code_expired'
  | 'blocked'
  | 'not_ready'
  | 'network'
  | 'unknown';

export class PhoneCheckFailure extends Error {
  constructor(public readonly problem: PhoneCheckProblem) {
    super(problem);
    this.name = 'PhoneCheckFailure';
  }
}

export interface PhoneCodeSession {
  /** Checks the 6-digit code and returns the Google token for the number. */
  confirm(code: string): Promise<string>;
  /** Drops the session and the invisible security check. */
  cancel(): void;
}

/* "98765 43210", "+91 98765-43210", "098765 43210" → "9876543210"; null when it is not
   a 10-digit Indian mobile number (starting 6 to 9). */
export function normalizeIndianMobile(input: string): string | null {
  let digits = String(input ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/* "+91 98xxxxxx10" — enough for the student to see where the code went. */
export function maskIndianMobile(mobile: string): string {
  return mobile.length === 10 ? `+91 ${mobile.slice(0, 2)}xxxxxx${mobile.slice(8)}` : '+91';
}

export function phoneCheckProblemOf(error: unknown): PhoneCheckProblem {
  if (error instanceof PhoneCheckFailure) return error.problem;
  const code = String((error as FirebaseError | null)?.code ?? '');
  switch (code) {
    case 'auth/invalid-phone-number':
    case 'auth/missing-phone-number':
      return 'invalid_number';
    case 'auth/too-many-requests':
    case 'auth/quota-exceeded':
      return 'too_many';
    case 'auth/invalid-verification-code':
    case 'auth/missing-verification-code':
      return 'wrong_code';
    case 'auth/code-expired':
    case 'auth/session-expired':
      return 'code_expired';
    case 'auth/captcha-check-failed':
    case 'auth/invalid-app-credential':
    case 'auth/missing-app-credential':
    case 'auth/web-storage-unsupported':
      return 'blocked';
    case 'auth/operation-not-allowed':
    case 'auth/unauthorized-domain':
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid':
    case 'auth/billing-not-enabled':
    case 'auth/app-not-authorized':
      return 'not_ready';
    case 'auth/network-request-failed':
    case 'auth/timeout':
      return 'network';
    default:
      return 'unknown';
  }
}

export function phoneCheckProblemText(problem: PhoneCheckProblem): string {
  switch (problem) {
    case 'invalid_number':
      return 'Enter a 10-digit Indian mobile number.';
    case 'too_many':
      return 'Too many tries for now. Please wait a while and try again.';
    case 'wrong_code':
      return 'That code is not right. Check the SMS and try again.';
    case 'code_expired':
      return 'That code has expired. Send a new one.';
    case 'blocked':
      return 'The security check did not load. Turn off any blocker for this site and try again.';
    case 'not_ready':
      return 'The phone check is not available just now. Please try again later.';
    case 'network':
      return 'No connection. Check your internet and try again.';
    default:
      return 'The code could not be sent. Please try again.';
  }
}

const APP_NAME = 'phone-check';
let authPromise: Promise<Auth> | null = null;

async function phoneAuth(): Promise<Auth> {
  if (!authPromise) {
    authPromise = (async () => {
      const [{ getApps, initializeApp }, { getAuth, initializeAuth, inMemoryPersistence }, { firebaseConfig }] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('./firebaseConfig'),
      ]);
      if (!firebaseConfig.apiKey || !firebaseConfig.projectId) throw new PhoneCheckFailure('not_ready');
      const existing = getApps().find((a) => a.name === APP_NAME);
      const app = existing ?? initializeApp(firebaseConfig, APP_NAME);
      // In memory only: no phone sign-in is ever saved in this browser.
      const auth = existing ? getAuth(app) : initializeAuth(app, { persistence: inMemoryPersistence });
      auth.languageCode = 'en';
      return auth;
    })().catch((error) => {
      authPromise = null;
      throw error;
    });
  }
  return authPromise;
}

function freshContainer(): HTMLElement {
  document.getElementById('fd-recaptcha')?.remove();
  const el = document.createElement('div');
  el.id = 'fd-recaptcha';
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);
  return el;
}

/* Sends the SMS code to +91<mobile>. Throws PhoneCheckFailure. */
export async function sendPhoneCode(mobile: string): Promise<PhoneCodeSession> {
  const digits = normalizeIndianMobile(mobile);
  if (!digits) throw new PhoneCheckFailure('invalid_number');
  let verifier: RecaptchaVerifier | null = null;
  let confirmation: ConfirmationResult | null = null;
  const auth = await phoneAuth().catch((error) => {
    throw new PhoneCheckFailure(phoneCheckProblemOf(error) === 'unknown' ? 'not_ready' : phoneCheckProblemOf(error));
  });
  const { RecaptchaVerifier: Verifier, signInWithPhoneNumber, signOut } = await import('firebase/auth');
  const cleanup = () => {
    try { verifier?.clear(); } catch { /* already gone */ }
    verifier = null;
    document.getElementById('fd-recaptcha')?.remove();
  };
  try {
    verifier = new Verifier(auth, freshContainer(), { size: 'invisible' });
    confirmation = await signInWithPhoneNumber(auth, `+91${digits}`, verifier);
  } catch (error) {
    cleanup();
    throw new PhoneCheckFailure(phoneCheckProblemOf(error));
  }

  return {
    async confirm(code: string) {
      const clean = String(code ?? '').replace(/\D/g, '');
      if (clean.length !== 6) throw new PhoneCheckFailure('wrong_code');
      if (!confirmation) throw new PhoneCheckFailure('code_expired');
      try {
        const credential = await confirmation.confirm(clean);
        const token = await credential.user.getIdToken();
        // The token stays valid for the server; the Firebase sign-in is not needed again.
        try { await credential.user.delete(); } catch { /* best effort */ }
        try { await signOut(auth); } catch { /* best effort */ }
        cleanup();
        return token;
      } catch (error) {
        throw new PhoneCheckFailure(phoneCheckProblemOf(error));
      }
    },
    cancel() {
      confirmation = null;
      cleanup();
    },
  };
}
