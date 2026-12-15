/**
 * "Something new" counts for Free certs and Competitions (owner 2026-12-15: "a badge as a button on
 * the top right, as well as competitions, so if we have any of those they count 1 or 2 - just a way
 * to show something is new, like the jobs page").
 *
 *   const { certs, comp, seeCerts, seeComp } = useNews();
 *     certs     free cert offers you haven't seen yet (opening the Free certs tab clears it)
 *     comp      1 when a competition runs and you haven't opened it this month (else 0)
 *
 * What you've seen is remembered on the phone (AsyncStorage, per user), like lib/job-alerts.js.
 * Checked on start, when the app comes back to the front, and every 30 minutes.
 * Used by components/NewsButtons.js and the Free certs tab's dot ((tabs)/_layout.js).
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from './api';
import { useAuth } from './auth-context';

const EVERY = 30 * 60 * 1000;
const month = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 7); // South African month

let s = { uid: null, offers: [], certsSeen: null, compActive: false, compSeen: null };
const subs = new Set();
const set = (patch) => {
  s = { ...s, ...patch };
  subs.forEach((f) => f());
};
const subscribe = (f) => (subs.add(f), () => subs.delete(f));
const snap = () => s;
const save = (key, value) => s.uid && AsyncStorage.setItem(`${key}:${s.uid}`, JSON.stringify(value)).catch(() => {});

let users = 0;
let stop = null;

async function check(user) {
  try {
    const r = await api('/vouchers', { method: 'GET', nextBuild: true });
    set({ offers: (r.offers || []).map((o) => o.id) });
  } catch {
    // offline etc. - next time
  }
  try {
    const c = await api('/leaderboard/status', { method: 'GET', token: await user.getIdToken() });
    set({ compActive: !!c.active });
  } catch {
    // same
  }
}

export function useNews() {
  const { user } = useAuth();
  const st = useSyncExternalStore(subscribe, snap);

  useEffect(() => {
    if (!user) return;
    users++;
    if (s.uid !== user.uid) {
      set({ uid: user.uid, offers: [], certsSeen: null, compActive: false, compSeen: null });
      Promise.all([AsyncStorage.getItem(`certs-seen:${user.uid}`), AsyncStorage.getItem(`comp-seen:${user.uid}`)])
        .then(([c, m]) => set({ certsSeen: c ? JSON.parse(c) : [], compSeen: m ? JSON.parse(m) : null }))
        .catch(() => set({ certsSeen: [], compSeen: null }));
      stop?.();
      check(user);
      const t = setInterval(() => AppState.currentState === 'active' && check(user), EVERY);
      const sub = AppState.addEventListener('change', (a) => a === 'active' && check(user));
      stop = () => (clearInterval(t), sub.remove());
    }
    return () => {
      users--;
      if (!users) {
        stop?.();
        stop = null;
        set({ uid: null });
      }
    };
  }, [user]);

  const seeCerts = useCallback(() => {
    if (!s.certsSeen) return;
    const next = [...new Set([...s.certsSeen, ...s.offers])].slice(-300);
    if (next.length === s.certsSeen.length) return;
    set({ certsSeen: next });
    save('certs-seen', next);
  }, []);
  const seeComp = useCallback(() => {
    if (!s.compActive || s.compSeen === month()) return;
    set({ compSeen: month() });
    save('comp-seen', month());
  }, []);

  const certs = st.certsSeen ? st.offers.filter((id) => !st.certsSeen.includes(id)).length : 0;
  const comp = st.compActive && st.compSeen !== month() ? 1 : 0;
  return { certs, comp, compActive: st.compActive, seeCerts, seeComp };
}
