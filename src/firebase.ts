import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { firebaseConfig, firestoreDatabaseId } from './lib/firebaseConfig';

// Initialize Firebase SDK
const app = initializeApp(firebaseConfig);
export const firebaseApp = app;
export const auth = getAuth(app);

let dbInstance: import('firebase/firestore').Firestore | null = null;
let storageInstance: import('firebase/storage').FirebaseStorage | null = null;

export async function getDb() {
  if (dbInstance) return dbInstance;
  const { getFirestore } = await import('firebase/firestore');
  dbInstance = getFirestore(app, firestoreDatabaseId);
  return dbInstance;
}

export async function getStorageInstance() {
  if (storageInstance) return storageInstance;
  const { getStorage } = await import('firebase/storage');
  storageInstance = getStorage(app);
  return storageInstance;
}
