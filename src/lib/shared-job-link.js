/**
 * A job link someone shared (WhatsApp etc.) that opened the app.
 *
 * +native-intent.js sends the link to the public job screen (app/job/[id].js).
 * That screen parks the job here when the person signs up / logs in from it
 * (or is already signed in); (app)/_layout.js opens the job as soon as they
 * are signed in. Kept on the phone so it survives closing the app during
 * sign-up / email checks.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'sharedJob';
const listeners = new Set();
let pending = null;

/** The job id inside a shared link path, or null. */
export function jobIdFromPath(path) {
  try {
    const m = /(?:^|\/)(?:opportunity|j)\/([A-Za-z0-9_-]{1,100})(?:[/?#]|$)/.exec(String(path || ''));
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export function setSharedJob(id) {
  pending = id;
  AsyncStorage.setItem(KEY, id).catch(() => {});
  listeners.forEach((fn) => fn(id));
}

/** Returns the waiting job id once (and forgets it), or null. */
export async function takeSharedJob() {
  const id = pending || (await AsyncStorage.getItem(KEY).catch(() => null));
  pending = null;
  AsyncStorage.removeItem(KEY).catch(() => {});
  return id;
}

export function onSharedJob(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
