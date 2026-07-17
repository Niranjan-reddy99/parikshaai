import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { firebaseConfig, firestoreDatabaseId } from './lib/firebaseConfig';

// Initialize Firebase SDK
const app = initializeApp(firebaseConfig);
export const firebaseApp = app;
export const auth = getAuth(app);

let dbInstance: import('firebase/firestore').Firestore | null = null;

export async function getDb() {
  if (dbInstance) return dbInstance;
  const { getFirestore } = await import('firebase/firestore');
  dbInstance = getFirestore(app, firestoreDatabaseId);
  return dbInstance;
}
