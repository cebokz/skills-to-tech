/**
 * App-wide settings. Change APP_NAME here (and APP_NAME in server/.env so the
 * emails match) to rename the app everywhere it is shown.
 */
import Constants from 'expo-constants';

export const APP_NAME = 'Skills to Tech';
/** Where users write for help (also on the Help page and in the Privacy Policy). */
export const SUPPORT_EMAIL = 'support@umncube.co.za';
export const TAGLINE = 'Build on What You Know';

/** Public Firebase web config (safe to ship in an app; NOT the admin key). */
export const firebaseConfig = {
  apiKey: 'AIzaSyBA7foTJ6BpRlbGEkTqGEb53Kt2_kAplg0',
  authDomain: 'eduapp-5aa3d.firebaseapp.com',
  projectId: 'eduapp-5aa3d',
  storageBucket: 'eduapp-5aa3d.firebasestorage.app',
  messagingSenderId: '1092807724490',
  appId: '1:1092807724490:web:1c9574bc962dbd9ef71333',
};

/**
 * Where the auth server (server/index.js) lives.
 * - Production / store builds: set EXPO_PUBLIC_API_URL (e.g. https://api.example.com).
 * - Development in Expo Go: uses the same laptop that serves the app, port 4000.
 * - nextBuild: a server route that isn't deployed yet. In Expo Go it is answered by this computer
 *   (server/scripts/next-build.js); a store build always uses the real server.
 */
export function apiBaseUrl({ nextBuild = false } = {}) {
  if (!(__DEV__ && nextBuild) && process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0] || 'localhost';
  return `http://${host}:4000`;
}

/** Public pages the stores require (served by the server: account-routes.js). */
export const legalUrl = (page) => `${apiBaseUrl()}/account/legal/${page}`; // 'privacy' | 'terms' | 'support'
