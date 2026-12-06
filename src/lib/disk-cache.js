/**
 * Last-known server data, saved on the phone per user (owner 2026-12-05:
 * "latency is a serious issue"). The server is far away (~0.6 s a trip), so
 * screens show what they showed last time AT ONCE, then quietly update when
 * the fresh reply arrives.
 *
 *   await readCache(uid, 'cv')            -> value | null
 *   writeCache(uid, 'cv', value)          (fire and forget)
 *   clearCache(uid)                       (log out / delete account)
 *
 * Never throws: a phone that can't store it simply loads the normal way.
 * Values over ~1.5 MB (e.g. a big photo) are skipped.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const VERSION = 1; // bump when the shape of what we store changes
const MAX = 1.5e6;
const keyOf = (uid, name) => `s2t:v${VERSION}:${uid}:${name}`;

export async function readCache(uid, name) {
  if (!uid) return null;
  try {
    const raw = await AsyncStorage.getItem(keyOf(uid, name));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeCache(uid, name, value) {
  if (!uid) return;
  try {
    const raw = JSON.stringify(value ?? null);
    if (raw.length > MAX) return;
    AsyncStorage.setItem(keyOf(uid, name), raw).catch(() => {});
  } catch {
    // ignore
  }
}

export async function clearCache(uid) {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(`s2t:v${VERSION}:${uid}:`));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  } catch {
    // ignore
  }
}
