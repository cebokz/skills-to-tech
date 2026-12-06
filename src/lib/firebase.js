/**
 * Firebase client. Only Auth is used in the app: logging in, staying logged
 * in between launches (AsyncStorage persistence), and logging out.
 * Everything that needs secrets (emails, creating users) is on the server.
 */
import { initializeApp, getApps, getApp } from 'firebase/app';
import { initializeAuth, getAuth, getReactNativePersistence } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { firebaseConfig } from '../config';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

let auth;
try {
  auth = initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
} catch {
  // Already initialised (e.g. after a fast refresh in development).
  auth = getAuth(app);
}

export { auth };

/** Turn Firebase error codes into plain words for the user. */
export function friendlyAuthError(e) {
  switch (e?.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'Wrong email or password.';
    case 'auth/too-many-requests':
      return 'Too many tries. Please wait a minute and try again.';
    case 'auth/network-request-failed':
      return 'No internet connection. Please try again.';
    default:
      return 'Could not log in. Please try again.';
  }
}
