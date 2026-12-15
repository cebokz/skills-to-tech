/**
 * The logged-in user's CV, processing job, skills baseline, goal and the
 * skills they're chasing - shared by all logged-in screens.
 *
 *   const { cv, baseline, job, loading, error, refresh, upload, removeCv,
 *           setPhoto, addSkill, skillAction,
 *           goal, chasing, setGoal, addChase, completeChase, removeChase,
 *           shortlist, shortlistJob, unshortlistJob } = useCv();
 *
 *   cv / baseline: undefined = loading, null = none yet, object = loaded
 *   job: { state: 'processing'|'done'|'failed', step, error, fileName } | null
 *
 * upload(asset) sends the file, then polls /cv/status every 2s (the server
 * reads the CV in the background) and resolves when the baseline is ready,
 * or throws the server's plain-English error.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { readCache, writeCache } from './disk-cache';
import { File } from 'expo-file-system';
import * as LegacyFS from 'expo-file-system/legacy';
import { Linking } from 'react-native';
import { ask } from '../components/Ask';
import { api } from './api';
import { legalUrl } from '../config';
import { useAuth } from './auth-context';

const CvContext = createContext(null);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

/** Uint8Array -> base64 (chunked, so big files don't overflow the stack). */
function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return globalThis.btoa(bin);
}

/**
 * Read a picked file as base64, trying the readers Expo offers in turn
 * (file URIs differ between Android/iOS and pickers). Logs each failure to
 * the Expo terminal; if all fail, the error says why.
 */
export async function readBase64(asset) {
  if (asset.base64) return asset.base64; // camera already gave us the data
  const uri = asset.uri;
  const tries = [
    ...(asset.file ? [['picked File.base64', () => asset.file.base64()]] : []),
    ['legacy.readAsStringAsync', () => LegacyFS.readAsStringAsync(uri, { encoding: 'base64' })],
    ['File.base64', () => new File(uri).base64()],
    ['File.bytes', async () => bytesToBase64(await new File(uri).bytes())],
  ];
  const errors = [];
  for (const [name, read] of tries) {
    try {
      const out = await read();
      if (out && out.length) return out;
      errors.push(`${name}: empty`);
    } catch (e) {
      errors.push(`${name}: ${e?.message || e}`);
    }
  }
  console.warn('[upload] could not read', uri, errors);
  throw new Error("We couldn't open that file on your phone. Please try choosing it again." + (__DEV__ ? ` (${errors.join(' | ')})` : ''));
}

/**
 * Apple 5.1.2(i): ask before a CV goes to the third-party AI service.
 * Resolves true when the user taps "Yes, go ahead". Asked once per account.
 * Owner 2026-12-09: keep it short - just ask. It must still say the CV goes
 * to an OUTSIDE AI service (Apple); the provider's name and where it is
 * processed are in the Privacy Policy, one tap away.
 */
const askAiConsent = () =>
  new Promise((resolve) =>
    ask(
      'Can we read your CV?',
      'We use an outside AI service to find your skills and match you to jobs. See our Privacy Policy for how your information is protected.',
      [
        { text: 'Privacy Policy', onPress: () => (Linking.openURL(legalUrl('privacy')).catch(() => {}), resolve(false)) },
        { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Yes, go ahead', onPress: () => resolve(true) },
      ],
      { cancelable: false },
    ),
  );

export function CvProvider({ children }) {
  const { user } = useAuth();
  const [cv, setCv] = useState(undefined);
  const [baseline, setBaseline] = useState(undefined);
  const [job, setJob] = useState(null);
  const [goal, setGoalState] = useState(undefined);
  const [chasing, setChasing] = useState([]);
  const [shortlist, setShortlist] = useState([]);
  const [notices, setNotices] = useState([]); // e.g. "this job has closed" (server/opportunity/closures.js)
  const applyGoal = (g) => {
    setGoalState(g.goal);
    setChasing(g.chasing || []);
    setShortlist(g.shortlist || []);
    setNotices(g.notices || []);
  };
  const [error, setError] = useState('');
  const [account, setAccount] = useState(null); // { emailAlerts, aiConsentAt } (server account-routes.js)
  const polling = useRef(false);

  const call = useCallback(async (path, opts = {}) => api(path, { ...opts, token: await user.getIdToken() }), [user]);

  const refresh = useCallback(async () => {
    setError('');
    try {
      const [c, b, j, g] = await Promise.all([
        call('/cv', { method: 'GET' }),
        call('/baseline', { method: 'GET' }),
        call('/cv/status', { method: 'GET' }),
        call('/goal', { method: 'GET' }),
      ]);
      setCv(c.cv);
      setBaseline(b.baseline);
      setJob(j.job);
      applyGoal(g);
      return j.job;
    } catch (e) {
      setError(e.message);
      return null;
    }
  }, [call]);

  /** Poll the processing job until it finishes. */
  const follow = useCallback(async () => {
    if (polling.current) return;
    polling.current = true;
    try {
      for (let i = 0; i < 150; i++) {
        await wait(2000);
        const { job: j } = await call('/cv/status', { method: 'GET' }).catch(() => ({ job: null }));
        if (j) setJob(j);
        if (j?.state === 'done') {
          await refresh();
          return j;
        }
        if (j?.state === 'failed') throw new Error(j.error || 'We could not read your CV.');
      }
      throw new Error('This is taking longer than expected. Please check back in a minute.');
    } finally {
      polling.current = false;
    }
  }, [call, refresh]);

  // Speed: show last time's CV, skills and jobs AT ONCE (saved on the phone),
  // then replace them with the fresh server reply (lib/disk-cache.js).
  useEffect(() => {
    if (!user) return;
    let live = true;
    Promise.all([readCache(user.uid, 'cv'), readCache(user.uid, 'baseline'), readCache(user.uid, 'goal')]).then(([c, b, g]) => {
      if (!live) return;
      if (c !== null) setCv((x) => (x === undefined ? c : x));
      if (b !== null) setBaseline((x) => (x === undefined ? b : x));
      if (g) setGoalState((x) => (x === undefined ? (applyGoalIfEmpty(g), g.goal) : x));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);
  const applyGoalIfEmpty = (g) => {
    setChasing((x) => (x.length ? x : g.chasing || []));
    setShortlist((x) => (x.length ? x : g.shortlist || []));
    setNotices((x) => (x.length ? x : g.notices || []));
  };
  // keep the phone's copy up to date
  useEffect(() => {
    if (user && cv !== undefined) writeCache(user.uid, 'cv', cv);
  }, [user, cv]);
  useEffect(() => {
    if (user && baseline !== undefined) writeCache(user.uid, 'baseline', baseline);
  }, [user, baseline]);
  useEffect(() => {
    if (user && goal !== undefined) writeCache(user.uid, 'goal', { goal, chasing, shortlist, notices });
  }, [user, goal, chasing, shortlist, notices]);

  useEffect(() => {
    if (!user) return;
    call('/account', { method: 'GET' })
      .then(setAccount)
      .catch(() => {});
    refresh().then((j) => {
      if (j?.state === 'processing') follow().catch(() => {}); // resume after an app restart
    });
  }, [user, call, refresh, follow]);

  /** asset: { uri, name, mimeType } from the document/image picker. */
  const upload = async (asset) => {
    // ask once before the first CV goes to the AI service
    // (an older server without /account: ask anyway, and don't block the upload)
    const acc = account || (await call('/account', { method: 'GET' }).catch(() => ({})));
    if (!acc.aiConsentAt) {
      if (!(await askAiConsent())) throw new Error('We need your OK before we can read your CV. Tap upload again when you are ready.');
      const ok = await call('/account/ai-consent', { body: { agree: true } }).catch(() => null);
      if (ok) setAccount(ok);
    }
    const ext = (asset.name || '').split('.').pop().toLowerCase();
    const data = await readBase64(asset);
    const { job: j } = await call('/cv/upload-b64', {
      body: { fileName: asset.name || 'cv', mimeType: asset.mimeType || MIME[ext] || 'application/octet-stream', data },
      timeout: 300000, // the cloud reads the CV before replying (~1 minute)
    });
    setJob(j);
    return follow();
  };

  const value = {
    cv,
    baseline,
    job,
    loading: (cv === undefined || baseline === undefined) && !error,
    error,
    refresh,
    upload,
    account,
    /** TermsGate: older accounts accept the Terms (+ optional employer sharing) once. */
    acceptTerms: async (shareWithEmployers) => setAccount(await call('/account/terms', { body: { agree: true, shareWithEmployers: !!shareWithEmployers } })),
    /** Settings: share my CV with employers (opt-in, consent logged on the server). */
    setShareWithEmployers: async (on) => {
      setAccount((a) => ({ ...(a || {}), shareWithEmployers: on }));
      try {
        setAccount(await call('/account', { method: 'PUT', body: { shareWithEmployers: on } }));
      } catch (e) {
        setAccount((a) => ({ ...(a || {}), shareWithEmployers: !on }));
        throw e;
      }
    },
    /** Settings: job emails (new jobs, closing soon, closed) on/off. */
    setEmailAlerts: async (on) => {
      setAccount((a) => ({ ...(a || {}), emailAlerts: on })); // instant switch
      try {
        setAccount(await call('/account', { method: 'PUT', body: { emailAlerts: on } }));
      } catch (e) {
        setAccount((a) => ({ ...(a || {}), emailAlerts: !on }));
        throw e;
      }
    },
    removeCv: async () => {
      await call('/cv', { method: 'DELETE' });
      setCv(null);
      setBaseline(null);
      setJob(null);
      // the server also dropped the shortlist and job-linked countdown skills
      setShortlist([]);
      setChasing((list) => list.filter((c) => !c.vacancyId));
    },
    setPhoto: async (base64) => setCv((await call('/cv/photo', { body: { image: base64 }, timeout: 60000 })).cv),
    addSkill: async (skill) => setBaseline((await call('/baseline/skills', { body: skill })).baseline),
    skillAction: async (id, action, extra = {}) =>
      setBaseline((await call(`/baseline/skills/${id}`, { method: 'PATCH', body: { action, ...extra } })).baseline),
    goal,
    chasing,
    shortlist,
    notices,
    dismissNotice: async (id) => {
      setNotices((list) => list.filter((n) => n.id !== id));
      applyGoal(await call(`/goal/notices/${id}`, { method: 'DELETE' }));
    },
    /** Shortlist a job: it lands on In progress with its skills counting down. */
    /**
     * Upload a certificate of completion for a skill in a shortlisted job's
     * ATS checklist (server/plan-routes.js). Returns { accepted, reason?,
     * courseTitle?, plan }. On acceptance the CV, baseline and countdown change,
     * so everything is reloaded.
     */
    /** links: optional proof links (GitHub...) for this job's CV. */
    uploadCertificate: async (vacancyId, skillKey, asset, links = []) => {
      const ext = (asset.name || '').split('.').pop().toLowerCase();
      const data = await readBase64(asset);
      const r = await call(`/plan/${vacancyId}/certificate`, {
        body: { skill: skillKey, fileName: asset.name || 'certificate', mimeType: asset.mimeType || MIME[ext] || 'application/octet-stream', data, links },
        timeout: 180000,
      });
      if (r.accepted) {
        // the reply carries the new state (no second trip); the CV's
        // certificates update in the background
        if (r.goal) applyGoal(r.goal);
        if (r.baseline) setBaseline(r.baseline);
        if (!r.goal || !r.baseline) await refresh();
        else
          call('/cv', { method: 'GET' })
            .then((c) => setCv(c.cv))
            .catch(() => {});
      }
      return r;
    },
    /** The ATS checklist for a shortlisted job. */
    loadPlan: async (vacancyId) => (await call(`/plan/${vacancyId}`, { method: 'GET' })).plan,
    /**
     * Shortlist a job with the skills the user added ("Add course").
     * Returns { courses, learningDeadline, daysLeft } for the "saved" message.
     */
    shortlistJob: async (vacancyId, skills) => {
      const r = await call(`/opportunities/${vacancyId}/shortlist`, { body: skills ? { skills } : {}, timeout: 60000 });
      applyGoal(r);
      return r.saved;
    },
    /** Full job details (every requirement: ones you have, ones to learn). */
    loadJob: async (vacancyId) => (await call(`/opportunities/${vacancyId}`, { method: 'GET' })).opportunity,
    /** Tailored ATS-ready CV for a job whose courses are all done -> { cv: { profile, skills }, tailoring, at }. */
    makeJobCv: async (vacancyId) => {
      const r = await call(`/plan/${vacancyId}/cv`, { body: {}, timeout: 300000 }); // three AI stages and up to 3 check rounds;
      applyGoal(r.goal || (await call('/goal', { method: 'GET' })));
      return r; // { cv: { profile, skills }, tailoring, at }
    },
    /** Courses that can still be added to a job on In progress. */
    loadCourseOptions: (vacancyId) => call(`/plan/${vacancyId}/course-options`, { method: 'GET' }),
    /** Add a course to a job any time: a skipped skill, an edge course or your own (name + optional link). */
    addJobCourse: async (vacancyId, name, url = '') => {
      const r = await call(`/plan/${vacancyId}/courses`, { body: { name, url } });
      applyGoal(r.goal);
      return r;
    },
    /** Take one unfinished course off a job on In progress (it can be added again later). */
    removeJobCourse: async (vacancyId, key) => {
      const r = await call(`/plan/${vacancyId}/courses/${encodeURIComponent(key)}`, { method: 'DELETE', nextBuild: true });
      applyGoal(r.goal);
      return r;
    },
    /** The CV as a Word file (base64) - the server builds .docx (export-routes.js). */
    exportDocx: (body) => call('/export/docx', { body, timeout: 30000 }),
    /** The tailored CV made earlier for a job (r.cv null if none yet). */
    loadJobCv: (vacancyId) => call(`/plan/${vacancyId}/cv`, { method: 'GET' }),
    /** Later news on an application: applied -> interview -> offer / rejected. */
    updateOutcome: async (vacancyId, outcome) => {
      const r = await call(`/plan/${vacancyId}/outcome`, { body: { outcome } });
      applyGoal(r.goal || (await call('/goal', { method: 'GET' })));
    },
    /** "Rate the experience / how did the application go". */
    sendFeedback: async (vacancyId, feedback) => {
      const r = await call(`/plan/${vacancyId}/feedback`, { body: feedback });
      applyGoal(r.goal || (await call('/goal', { method: 'GET' })));
    },
    /** Remove a shortlisted job (and the unfinished skills added for it). */
    unshortlistJob: async (vacancyId) => applyGoal(await call(`/opportunities/${vacancyId}/shortlist`, { method: 'DELETE' })),
    setGoal: async (type) => applyGoal(await call('/goal', { method: 'PUT', body: { type } })),
    addChase: async ({ name, dueDate }) => applyGoal(await call('/goal/skills', { body: { name, dueDate } })),
    removeChase: async (id) => applyGoal(await call(`/goal/skills/${id}`, { method: 'DELETE' })),
    /** Completed course -> skill joins the baseline; returns { name, addedToBaseline }. */
    completeChase: async (id) => {
      const r = await call(`/goal/skills/${id}/complete`, {});
      applyGoal(r);
      setBaseline((await call('/baseline', { method: 'GET' })).baseline);
      return r.achieved;
    },
  };

  return <CvContext.Provider value={value}>{children}</CvContext.Provider>;
}

export const useCv = () => useContext(CvContext);

/** Skills as the user sees them (their corrections applied), plus groupings. */
export function viewSkills(baseline) {
  const all = (baseline?.skills || []).map((s) => ({
    ...s,
    displayName: s.user?.corrected?.name || s.name,
    displayDescription: s.user?.corrected?.description ?? s.description,
    displayCategory: s.user?.corrected?.primaryCategory || s.primaryCategory,
    confirmed: !!s.user?.confirmed,
    removed: !!s.user?.removed,
  }));
  const visible = all.filter((s) => !s.removed);
  const toConfirm = visible.filter((s) => s.attributionStatus === 'Requires confirmation' && !s.confirmed);
  const established = visible.filter((s) => !toConfirm.includes(s));
  return {
    all,
    visible,
    established,
    toConfirm,
    removed: all.filter((s) => s.removed),
    counts: {
      total: visible.length,
      reported: visible.filter((s) => s.attributionStatus === 'Directly reported').length,
      derived: visible.filter((s) => s.attributionStatus === 'Reasonably derived').length,
      confirm: toConfirm.length,
      user: visible.filter((s) => s.attributionStatus === 'User reported').length,
    },
  };
}
