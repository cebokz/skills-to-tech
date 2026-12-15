/**
 * Accountability-partner invites (server/partner-routes.js).
 *
 *   shareInvite(user)        share your invite link (WhatsApp, SMS...)
 *   inviteCodeFromPath(p)    the code in skillstotech://invite/<code> or /i/<code>
 *   setPendingInvite(code)   park an invite while the person signs up / logs in
 *   takePendingInvite()      returns it once (and forgets it)
 *   onPendingInvite(fn)      told when one is parked
 *
 * Someone WITHOUT the app: the /i/<code> page sends them to the store; once
 * installed, they tap the invite link again.
 */
import { Share } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';
import { haptic } from '../components/ui';

const KEY = 'pendingInvite';
const SHARE = (process.env.EXPO_PUBLIC_SHARE_URL || '').replace(/\/$/, '');
const listeners = new Set();
let pending = null;

export function inviteCodeFromPath(path) {
  try {
    const m = /(?:^|\/)(?:invite|i)\/([A-Za-z0-9]{6,16})(?:[/?#]|$)/.exec(String(path || ''));
    return m ? m[1].toUpperCase() : null;
  } catch {
    return null;
  }
}

export function setPendingInvite(code) {
  pending = code;
  AsyncStorage.setItem(KEY, code).catch(() => {});
  listeners.forEach((fn) => fn(code));
}

export async function takePendingInvite() {
  const code = pending || (await AsyncStorage.getItem(KEY).catch(() => null));
  pending = null;
  AsyncStorage.removeItem(KEY).catch(() => {});
  return code;
}

export function onPendingInvite(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Opens the share sheet with your invite link. Throws a message on failure. */
export async function shareInvite(user) {
  haptic.tap();
  const r = await api('/partners/invite', { token: await user.getIdToken() });
  const link = SHARE ? `${SHARE}/i/${r.code}` : r.link;
  const message = [
    `🤝 ${r.name ? `${r.name} has` : "I've"} invited you to be ${r.name ? 'their' : 'my'} accountability partner on Skills to Tech.`,
    `We'll see the tech jobs we're each going for, the courses left and the days to closing - and keep each other on track.`,
    `\n👉 Tap to accept:\n${link}`,
  ].join('\n');
  try {
    await Share.share({ message, title: 'Be my accountability partner' }, { dialogTitle: 'Invite a partner', subject: 'Be my accountability partner' });
  } catch {
    // closed the share sheet
  }
}
