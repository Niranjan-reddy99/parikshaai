import { initializeApp, getApps } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import { firebaseConfig } from './lib/firebaseConfig';

let authInstance: Auth | null = null;
try {
  const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  authInstance = getAuth(app);
} catch (e) {
  console.warn('Firebase initialization fallback:', e);
}

export const auth = authInstance as Auth;
