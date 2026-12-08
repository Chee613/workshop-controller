import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  connectAuthEmulator,
  initializeAuth,
  signOut,
  signInAnonymously,
  type User
} from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase, onValue, ref } from 'firebase/database';

const env = import.meta.env;

/** No API key configured means we talk to the local emulators (npm run dev). */
export const usingEmulators = !env.VITE_FIREBASE_API_KEY;

/**
 * A production build with no Firebase keys has nothing to talk to:
 * the app shows a setup notice instead of failing quietly.
 */
export const backendReady = (!usingEmulators && !!env.VITE_FIREBASE_DATABASE_URL) || import.meta.env.DEV;

const config = usingEmulators
  ? {
      apiKey: 'demo-key',
      authDomain: 'demo-workshop-room.firebaseapp.com',
      projectId: 'demo-workshop-room',
      databaseURL: 'https://demo-workshop-room-default-rtdb.firebaseio.com',
      appId: 'demo'
    }
  : {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      databaseURL: env.VITE_FIREBASE_DATABASE_URL,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID
    };

/**
 * `?tab` in the URL gives this tab its own identity, so one laptop can
 * play several participants while testing. Without it, the identity is
 * kept across reloads and app restarts, which is what phones need.
 */
const perTab = new URLSearchParams(location.search).has('tab');

export const app = initializeApp(config);
export const auth = initializeAuth(app, {
  persistence: perTab ? browserSessionPersistence : browserLocalPersistence
});
export const db = getDatabase(app);

if (usingEmulators && backendReady) {
  // location.hostname lets a phone on the same Wi-Fi reach the laptop's emulators.
  const host = location.hostname;
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectDatabaseEmulator(db, host, 9000);
}

let offset = 0;
if (backendReady) {
  onValue(ref(db, '.info/serverTimeOffset'), (s) => {
    offset = Number(s.val()) || 0;
  });
}

/** Current time on the database server, so every device agrees on step timers. */
export const serverNow = (): number => Date.now() + offset;

let pending: Promise<User> | null = null;

/**
 * Resolves with the signed-in user, signing in anonymously the first time.
 * A saved identity the server no longer accepts is dropped for a fresh one,
 * so the page never hangs waiting on a dead session.
 */
export function signedIn(): Promise<User> {
  pending ??= (async () => {
    await auth.authStateReady();
    const saved = auth.currentUser;
    if (saved) {
      try {
        await saved.getIdToken();
        return saved;
      } catch {
        await signOut(auth);
      }
    }
    return (await signInAnonymously(auth)).user;
  })();
  return pending;
}
