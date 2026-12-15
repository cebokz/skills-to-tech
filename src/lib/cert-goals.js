/**
 * Free certificates and badges someone is going for (owner 2026-12-15: "if
 * they are doing a cert or a badge, show them the CV with that as well, from
 * the free cert section, so they salivate at that new cert").
 *
 *   const { goals, add, remove, has, upload } = useCertGoals();
 *   goals: [{ id, name, provider, kind: 'Certification' | 'Badge', by: 'YYYY-MM-DD' | null, url, addedAt,
 *             certificate: null | { status: 'accepted' | 'rejected', reason, at } }]
 *   upload(id, asset) -> { accepted, reason? }   the proof, checked by AI on the server
 *   A goal whose date has passed drops off (not shown; it stays stored, harmlessly) - unless its
 *   certificate was accepted: that one stays, it's earned.
 *
 * Kept on the phone (AsyncStorage, per user) so it shows instantly, AND on the server
 * (server/cert-goal-routes.js) - owner 2026-12-15: an accepted certificate scores 5 points on the
 * leaderboard, a badge 3. Goals picked before the server knew about them are sent up on the next load.
 * Read by the future CV (components/cv/CvGrowth.js) and In progress (components/progress/CalmProgress.js).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { readCache, writeCache } from './disk-cache';
import { useAuth } from './auth-context';
import { api } from './api';
import { MIME, readBase64 } from './cv-context';

const NAME = 'certGoals';
let state = { uid: null, goals: [] };
let who = null; // the signed-in Firebase user, for server calls
const listeners = new Set();
const emit = () => listeners.forEach((f) => f(state.goals));

// not deployed yet: the laptop helper answers these in Expo Go (lib/api.js nextBuild)
const call = async (path, opts = {}) => api(path, { ...opts, token: await who.getIdToken(), nextBuild: true });

async function load(user) {
  who = user;
  const uid = user.uid;
  if (state.uid === uid) return emit(); // already loaded: just bring this screen up to date
  state = { uid, goals: [] };
  emit();
  const saved = await readCache(uid, NAME);
  if (state.uid !== uid) return;
  state = { uid, goals: Array.isArray(saved) ? saved : [] };
  emit();
  sync(uid);
}

/** The server's list wins; goals only on the phone are sent up (or kept, if the server can't take them). */
async function sync(uid) {
  try {
    const { goals: server } = await call('/cert-goals', { method: 'GET' });
    const ids = new Set(server.map((g) => g.id));
    const local = state.goals.filter((g) => !ids.has(g.id));
    const sent = await Promise.all(
      local.map((g) =>
        call(`/cert-goals/${encodeURIComponent(g.id)}`, { method: 'PUT' })
          .then((r) => r.goal)
          .catch(() => g),
      ),
    );
    if (state.uid === uid) save([...server, ...sent]);
  } catch {
    // offline or helper not running: the phone's list still works
  }
}

function save(goals) {
  state = { ...state, goals };
  writeCache(state.uid, NAME, goals);
  emit();
}
const patch = (id, change) => save(state.goals.map((g) => (g.id === id ? { ...g, ...change } : g)));

/** A free-cert offer (server/vouchers) -> a goal. Course badges are "Badge"; exams are "Certification". */
export const goalFromOffer = (o) => ({
  id: o.id,
  name: o.certification,
  provider: o.provider || '',
  kind: o.kind === 'free_training' ? 'Badge' : 'Certification',
  by: o.status === 'holders_only' ? o.examBy || null : o.getBy || o.examBy || null,
  url: o.url || '',
  addedAt: Date.now(),
  certificate: null,
});

export function useCertGoals() {
  const { user } = useAuth();
  const uid = user?.uid || null;
  const [goals, setGoals] = useState(state.uid === uid ? state.goals : []);
  useEffect(() => {
    listeners.add(setGoals);
    if (user) load(user);
    return () => listeners.delete(setGoals);
  }, [user]);
  const add = useCallback((offer) => {
    if (state.goals.some((g) => g.id === offer.id)) return;
    save([...state.goals, goalFromOffer(offer)]);
    if (who)
      call(`/cert-goals/${encodeURIComponent(offer.id)}`, { method: 'PUT' })
        .then((r) => r.goal && patch(offer.id, r.goal))
        .catch(() => {});
  }, []);
  const remove = useCallback((id) => {
    save(state.goals.filter((g) => g.id !== id));
    if (who) call(`/cert-goals/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
  }, []);
  /** Upload the certificate or badge: the server's AI checks it before it counts. */
  const upload = useCallback(async (id, asset) => {
    const ext = (asset.name || '').split('.').pop().toLowerCase();
    const data = await readBase64(asset);
    // make sure the server has the goal first (picked offline, or before this build)
    await call(`/cert-goals/${encodeURIComponent(id)}`, { method: 'PUT' }).catch(() => {});
    const r = await call(`/cert-goals/${encodeURIComponent(id)}/certificate`, {
      body: { fileName: asset.name || 'certificate', mimeType: asset.mimeType || MIME[ext] || 'application/octet-stream', data },
      timeout: 180000,
    });
    if (r.goal) patch(id, r.goal);
    return r;
  }, []);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const live = useMemo(() => goals.filter((g) => g.certificate?.status === 'accepted' || !g.by || g.by >= today), [goals, today]);
  const has = useCallback((id) => live.some((g) => g.id === id), [live]);
  return { goals: live, add, remove, has, upload };
}
