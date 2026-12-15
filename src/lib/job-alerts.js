/**
 * New-job alerts for the Jobs tab.
 *
 * Owner (2026-12-05): the moment new jobs come in, the Jobs tab shows a
 * simple red dot, so people learn "this is where I find jobs". Opening the
 * tab clears it; while it's open, the new jobs carry a small red "New" dot.
 *
 *   <JobAlertsProvider> (inside CvProvider - see src/app/(app)/_layout.js)
 *   const { hasNew, fresh, report, setFocused } = useJobAlerts();
 *     hasNew      true -> red dot on the Jobs tab
 *     fresh       Set of vacancyIds that were new when the tab was opened
 *     report(feed) screens that load the feed pass it on (no extra request)
 *     reportRecruiter(jobs) the same, for jobs posted by recruiters (PREVIEW builds only)
 *     setFocused(on) the Jobs tab calls this on focus / blur
 *
 * The jobs a user has seen are remembered on the phone (AsyncStorage, per
 * user), so new jobs since the last visit still show after a restart. It
 * follows the ONE shared feed (lib/opportunities.js), and fetching here on
 * start also warms it, so the Jobs tab opens with its cards ready. Checked on start, when the app comes back to the front, when the
 * CV changes, and every few minutes while the app is open.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchOpportunities, hydrateOpportunities, onOpportunities } from './opportunities';
import { api } from './api';
import { useAuth } from './auth-context';
import { useCv } from './cv-context';
import { PREVIEW, PREVIEW_HEADERS } from './preview';

const CHECK_EVERY = 5 * 60 * 1000;
const KEEP = 500; // remembered job ids per user
const storageKey = (uid) => `jobs-seen:${uid}`;

const JobAlertsContext = createContext({ hasNew: false, fresh: new Set(), report: () => {}, reportRecruiter: () => {}, setFocused: () => {} });

export function JobAlertsProvider({ children }) {
  const { user } = useAuth();
  const { baseline } = useCv();
  const [seen, setSeen] = useState(null); // Set of seen vacancyIds; null until loaded
  const [feedIds, setFeedIds] = useState([]); // vacancyIds in the feed now
  const [recruiterIds, setRecruiterIds] = useState([]); // and those posted by recruiters
  const [fresh, setFresh] = useState(() => new Set());
  const [focused, setFocused] = useState(false);
  const uid = user?.uid;
  // No CV -> no jobs; a new CV -> check straight away.
  const cvVersion = baseline === undefined ? undefined : (baseline?.version ?? null);
  const current = useMemo(() => (cvVersion === null ? [] : [...feedIds, ...recruiterIds]), [cvVersion, feedIds, recruiterIds]);

  useEffect(() => {
    if (!uid) return;
    setSeen(null);
    setRecruiterIds([]);
    hydrateOpportunities(uid); // last launch's jobs, at once
    AsyncStorage.getItem(storageKey(uid))
      .then((v) => setSeen(new Set(v ? JSON.parse(v) : [])))
      .catch(() => setSeen(new Set()));
  }, [uid]);

  const report = useCallback((feed) => setFeedIds((feed?.items || []).map((o) => o.vacancyId)), []);
  // only the ones the Jobs tab lists: matched, and not turned down by the recruiter
  const reportRecruiter = useCallback((jobs) => setRecruiterIds((jobs || []).filter((j) => j.opportunity && !j.rejected).map((j) => j.opportunity.vacancyId)), []);
  useEffect(() => onOpportunities((r) => report(r.feed)), [report]);

  const check = useCallback(async () => {
    if (!user) return;
    try {
      await fetchOpportunities(user); // shared with every screen
    } catch {
      // offline etc. - try again next time
    }
    if (!PREVIEW) return;
    try {
      const r = await api('/recruiter-jobs', { method: 'GET', token: await user.getIdToken(), headers: PREVIEW_HEADERS });
      reportRecruiter(r.jobs);
    } catch {
      // same: next check
    }
  }, [user, reportRecruiter]);

  useEffect(() => {
    if (!user || cvVersion === undefined) return;
    if (cvVersion === null) setFeedIds([]);
    check();
    const timer = setInterval(() => AppState.currentState === 'active' && check(), CHECK_EVERY);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [user, cvVersion, check]);

  // While the Jobs tab is open, everything on it counts as seen; the jobs that
  // were new keep their "New" dot until the user leaves the tab.
  useEffect(() => {
    if (!focused || !seen || !uid) return;
    const added = current.filter((id) => !seen.has(id));
    if (!added.length) return;
    setFresh((f) => new Set([...f, ...added]));
    const next = new Set([...seen, ...added]);
    setSeen(next);
    AsyncStorage.setItem(storageKey(uid), JSON.stringify([...next].slice(-KEEP))).catch(() => {});
  }, [focused, current, seen, uid]);

  useEffect(() => {
    if (!focused) setFresh(new Set());
  }, [focused]);

  const value = useMemo(
    () => ({
      hasNew: !focused && !!seen && current.some((id) => !seen.has(id)),
      fresh,
      report,
      reportRecruiter,
      setFocused,
    }),
    [focused, seen, current, fresh, report, reportRecruiter],
  );
  return <JobAlertsContext.Provider value={value}>{children}</JobAlertsContext.Provider>;
}

export const useJobAlerts = () => useContext(JobAlertsContext);
