/**
 * Job feed data. Used by the Jobs tab, the Baseline jobs notice, the full
 * list and the detail screen.
 *
 *   const o = useOpportunities();
 *   o.feed      { items[], provisional, studyHoursPerWeek, directions, considered } | null
 *   o.job       { state: queued|processing|done|failed, step, error } | null
 *   o.prefs     { studyHoursPerWeek, hasComputer } | null
 *   o.refresh() o.savePrefs(prefs)
 * Auto-refreshes when the server says the list is stale (new vacancies or a
 * changed baseline) and polls while a refresh is running.
 *
 * ONE shared copy (owner 2026-12-05: "a click and here they are,
 * immediately"): every screen reads the same last-known feed, so opening Jobs
 * shows the cards at once - the same jobs the Baseline notice counted - and
 * then quietly updates in the background. The feed is first fetched when the
 * app starts (lib/job-alerts.js calls fetchOpportunities).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';
import { useCv } from './cv-context';
import { useAuth } from './auth-context';
import { readCache, writeCache } from './disk-cache';

// ---- the shared copy -------------------------------------------------------
const shared = { uid: null, data: null, seq: 0, subs: new Set() };

function publish(uid, data, { save = true } = {}) {
  shared.uid = uid;
  shared.data = data;
  shared.subs.forEach((fn) => fn(data));
  if (save) writeCache(uid, 'opportunities', data); // instant next launch
}

/**
 * Show last launch's jobs at once (saved on the phone), before the server
 * replies. Called when the app starts (lib/job-alerts.js).
 */
export async function hydrateOpportunities(uid) {
  if (!uid || (shared.uid === uid && shared.data)) return;
  const seq = shared.seq;
  const saved = await readCache(uid, 'opportunities');
  // only if no fresh reply arrived meanwhile
  if (saved && seq === shared.seq && !(shared.uid === uid && shared.data)) publish(uid, saved, { save: false });
}

// listFeedback: 'up' | 'down' once they answered "Do these jobs look right?",
// null before; undefined from an older server (then the question stays hidden).
const toState = (r) => ({ feed: r.feed, job: r.job, prefs: r.prefs, hasBaseline: r.hasBaseline !== false, listFeedback: r.listFeedback });

/**
 * Fetch the feed and share it with every screen. Only the newest reply is
 * kept: a slow, older one (e.g. from before a new CV was read) is dropped.
 * Returns the server reply, or null if this reply was outdated.
 */
export async function fetchOpportunities(user) {
  const n = ++shared.seq;
  const r = await api('/opportunities', { method: 'GET', token: await user.getIdToken() });
  if (n !== shared.seq) return null;
  publish(user.uid, r);
  return r;
}

/** Follow every new copy of the feed (any screen's fetch). Returns unsubscribe. */
export function onOpportunities(fn) {
  shared.subs.add(fn);
  return () => shared.subs.delete(fn);
}

/** Last-known feed for this user (instant), or null. */
const cached = (uid) => (shared.uid === uid && shared.data ? shared.data : null);

// ---- the hook ----------------------------------------------------------------
export function useOpportunities({ auto = true } = {}) {
  const { user } = useAuth();
  // Jobs are matched from the CV: reload when it's deleted or replaced.
  // undefined = still loading, null = no CV, else the baseline version.
  // (If the CV couldn't be loaded, don't wait for it - the server decides.)
  const { baseline, error: cvError } = useCv();
  const cvKey = baseline === undefined ? (cvError ? 'unknown' : undefined) : (baseline?.version ?? null);
  const [state, setState] = useState(() => {
    const c = cached(user?.uid);
    return c ? { loading: false, error: '', ...toState(c) } : { loading: true, feed: null, job: null, prefs: null, hasBaseline: true, error: '' };
  });
  const polling = useRef(false);
  const alive = useRef(true);
  useEffect(() => () => (alive.current = false), []);

  // Every screen follows the shared copy.
  useEffect(() => {
    const fn = (r) => alive.current && setState((s) => ({ ...s, loading: false, error: '', ...toState(r) }));
    shared.subs.add(fn);
    return () => shared.subs.delete(fn);
  }, []);

  const call = useCallback(async (path, opts = {}) => api(path, { ...opts, token: await user.getIdToken() }), [user]);

  const load = useCallback(async () => {
    try {
      const r = await fetchOpportunities(user);
      return r || cached(user.uid);
    } catch (e) {
      if (alive.current) setState((s) => ({ ...s, loading: false, error: s.feed ? '' : e.message }));
      return null;
    }
  }, [user]);

  const poll = useCallback(async () => {
    if (polling.current) return;
    polling.current = true;
    try {
      for (let i = 0; i < 120 && alive.current; i++) {
        await new Promise((r) => setTimeout(r, 2500));
        const r = await load();
        if (!r || !['queued', 'processing'].includes(r.job?.state)) break;
      }
    } finally {
      polling.current = false;
    }
  }, [load]);

  const refresh = useCallback(async () => {
    try {
      const { job } = await call('/opportunities/refresh', {});
      setState((s) => ({ ...s, job }));
      poll();
    } catch (e) {
      setState((s) => ({ ...s, error: e.message }));
    }
  }, [call, poll]);

  useEffect(() => {
    if (!user || cvKey === undefined) return;
    if (cvKey === null) {
      // No CV -> no jobs, for every screen, right away.
      shared.seq++;
      publish(user.uid, { feed: null, job: null, prefs: cached(user.uid)?.prefs || null, hasBaseline: false });
    }
    load().then((r) => {
      if (!r) return;
      if (['queued', 'processing'].includes(r.job?.state)) poll();
      // No prefs needed: the server ranks with a default 5 h/week until they're set.
      else if (auto && r.stale && r.hasBaseline) refresh();
    });
  }, [user, cvKey, load, poll, refresh, auto]);

  const savePrefs = async (prefs) => {
    const r = await call('/opportunities/prefs', { method: 'PUT', body: prefs });
    setState((s) => ({ ...s, prefs: r.prefs, job: r.job || s.job }));
    if (r.job) poll();
  };

  /** One-time "Do these jobs look right for you?" answer. */
  const sendFeedback = async (answer) => {
    const r = await call('/opportunities/feedback', { method: 'POST', body: answer });
    if (shared.uid === user.uid && shared.data) publish(user.uid, { ...shared.data, listFeedback: r.listFeedback });
    return r;
  };

  return { ...state, reload: load, refresh, savePrefs, sendFeedback, call };
}

export const busy = (job) => ['queued', 'processing'].includes(job?.state);
