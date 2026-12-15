/**
 * Monthly leaderboard - win R1000 (owner 2026-12-10: "people who have the
 * highest number of completed courses and the highest number of job
 * applications win R1000 at the end of the month - that's the viral loop").
 *
 * ONE winner a month, on one score (South African time, calendar month).
 * Owner 2026-12-15: "forget apply" (we can't check it), and certificates are the big achievement:
 *   CERT_POINTS    5  a free CERTIFICATION from Free certs (an exam passed), proof uploaded in
 *                     In progress and ACCEPTED by the AI check (cert-goal-routes.js)
 *   BADGE_POINTS   3  a free BADGE from Free certs (an official course badge), same check
 *   COURSE_POINTS  2  a course for a job - its certificate ACCEPTED by the AI check (plan-routes.js:
 *                     name, issuer, looks original, not used before)
 * Every one only counts when it was earned on/after the day it was added (the studying happened
 * here, not years ago), in this month, never in test mode, and once (a file can't be used twice).
 * NEVER a tie (owner 2026-12-15: "we can never ever have a tie, it's always 1 winner"): equal points ->
 *   whoever reached that score first (lastAt) ranks higher; if even that is equal, the order is still
 *   fixed (uid), so every place - and the winner - is always exactly one person.
 * Completed DURING the competition (owner 2026-12-15: "you can't upload old ones and claim them, that's
 *   not fair... the date of completion matters"): the date printed on the certificate or badge (read
 *   by the AI) must be on or after the day the competition started - the 1st of the month, or
 *   config/competition.startsOn if later - and on/after the day it was added in the app. Older proof
 *   still goes on the CV; it just scores 0, and the app says why (pointsFor).
 *
 * Only people who tap "Enter the competition" are on the board (and can win).
 * They show as "Thandi M. · Soweto" (first name, surname initial, city from
 * the CV). "Leave the competition" takes them off.
 *
 *   GET  /leaderboard/status        -> { active, prize } (the home tab label)
 *   GET  /leaderboard?month=ID      -> { active, id, month, closed, endsAt, endsOn, prize, points, top[], me }
 *                                      or { active: false } when no competition runs,
 *                                      or { active: false, soon: true, startsOn, endsOn, prize } before it starts
 *   POST /leaderboard/enter         -> same, after entering
 *   POST /leaderboard/leave         -> same, after leaving
 *
 * Data: leaderboard/{id}/entries/{uid}   id = startsOn (YYYY-MM-DD) with a closing date, else YYYY-MM
 *         { uid, name, city, score, courses, certs, badges, lastAt, updatedAt }
 *       users/{uid}.competition { entered, at, months: [YYYY-MM...] }
 * Scores are recomputed from the person's job plans (refreshScore) when a
 * certificate is accepted (plan-routes.js, cert-goal-routes.js),
 * and whenever they open the board - so they can't drift or be edited.
 * Account deletion: forgetEntries(uid) (server/index.js).
 */
const express = require('express');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { authed, HttpError } = require('./http');
const store = require('./engine/store');

const router = express.Router();
const db = () => getFirestore();
const PRIZE = 'R1000';
const COURSE_POINTS = 2;
const CERT_POINTS = 5;
const BADGE_POINTS = 3;
const TOP = 100;
const SAST = 2 * 3600e3; // South Africa: UTC+2, no daylight saving

/**
 * On/off switch (owner 2026-12-10: "while there is no competition the page
 * must say Competitions coming soon"). Firestore doc config/competition:
 *   { active: true, prize: "R1000", startsOn: "2026-12-20", endsOn: "2027-01-31" }
 * Owner 2026-12-15: "all I'll do is give you a closing date and tell you when to start". With both
 * dates, the competition runs from startsOn 00:00 to endsOn 23:59 (South African time) - it may cross
 * months - and its board is leaderboard/{startsOn}. Without endsOn it runs to the end of the calendar
 * month, as before (board leaderboard/{YYYY-MM}). Change it in the Firebase console, no deploy.
 * No doc, or active false = no competition: nothing scores, the app shows
 * "Competitions coming soon!" and the home tab says "Competitions".
 * Before startsOn: coming soon, with the date. After endsOn: the board is final (closed), nothing
 * scores, nobody can enter, and #1 is the one winner.
 */
let cfgCache = { at: 0, value: null };
async function competition() {
  if (Date.now() - cfgCache.at < 60000 && cfgCache.value) return cfgCache.value;
  const d = (await db().doc('config/competition').get().catch(() => null))?.data() || {};
  const isDay = (x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || ''));
  const startsOn = isDay(d.startsOn) ? d.startsOn : null;
  const endsOn = startsOn && isDay(d.endsOn) && d.endsOn >= startsOn ? d.endsOn : null;
  const value = { active: d.active === true, prize: String(d.prize || PRIZE), startsOn, endsOn };
  cfgCache = { at: Date.now(), value };
  return value;
}

const monthOf = (ms = Date.now()) => new Date(ms + SAST).toISOString().slice(0, 7);
/** [start, end) of a YYYY-MM month in South African time, as ms. */
function bounds(month) {
  const [y, m] = month.split('-').map(Number);
  return [Date.UTC(y, m - 1, 1) - SAST, Date.UTC(y, m, 1) - SAST];
}
/** 00:00 SAST of a YYYY-MM-DD day, as ms. */
const dayStart = (day) => Date.parse(`${day}T00:00:00Z`) - SAST;
/**
 * The competition running now (or last / next): { id, start, end, from, endsOn, state }.
 *   id    the board's key: startsOn when a closing date is set, else the month
 *   from  the first day that counts (completion dates on/after it)
 *   state 'soon' (before start) | 'open' | 'closed' (after end)
 */
function windowOf(cfg, now = Date.now()) {
  if (cfg.startsOn && cfg.endsOn) {
    const start = dayStart(cfg.startsOn);
    const end = dayStart(cfg.endsOn) + 86400000;
    return { id: cfg.startsOn, start, end, from: cfg.startsOn, endsOn: cfg.endsOn, state: now < start ? 'soon' : now >= end ? 'closed' : 'open' };
  }
  const month = monthOf(now);
  const [start, end] = bounds(month);
  const from = cfg.startsOn && cfg.startsOn > `${month}-01` && cfg.startsOn.slice(0, 7) === month ? cfg.startsOn : `${month}-01`;
  return { id: month, start, end, from, endsOn: null, state: now < dayStart(from) ? 'soon' : 'open' };
}
const current = async () => windowOf(await competition());
/** A board key from the app: the running competition's, or an old month YYYY-MM / start day YYYY-MM-DD. */
const validId = (id) => /^\d{4}-\d{2}(-\d{2})?$/.test(String(id || ''));
const entryRef = (id, uid) => db().doc(`leaderboard/${id}/entries/${uid}`);
const userRef = (uid) => db().doc(`users/${uid}`);

/** The one order of the board: points, then who got there first, then a fixed tie-break - never a tie. */
const order = (a, b) => b.score - a.score || (a.lastAt || 0) - (b.lastAt || 0) || String(a.uid).localeCompare(String(b.uid));

/** Day (SAST, YYYY-MM-DD) before something was added: proof must be dated on/after it. */
const dayBefore = (ms) => (ms ? new Date(ms - 86400000 + SAST).toISOString().slice(0, 10) : '0000-00-00');

/** Does this certificate score in this competition? Shared by the upload routes to tell the user. */
async function pointsFor({ completedOn, addedAt, kind }) {
  const P = { course: COURSE_POINTS, Certification: CERT_POINTS, Badge: BADGE_POINTS }[kind] || 0;
  const cfg = await competition();
  if (!cfg.active) return { points: 0, why: 'none' };
  const w = windowOf(cfg);
  if (w.state === 'soon') return { points: 0, why: 'none' };
  if (w.state === 'closed') return { points: 0, why: 'closed', to: w.endsOn };
  if (!completedOn) return { points: 0, why: 'no_date' };
  if (completedOn < w.from || completedOn < dayBefore(addedAt)) return { points: 0, why: 'too_old', from: w.from };
  return { points: P, why: '' };
}

/** Score for one person in one competition window (windowOf). */
async function computeScore(uid, w) {
  const { start, end, from } = w;
  const inMonth = (t) => typeof t === 'number' && t >= start && t < end; // accepted inside the window
  const [plans, goals] = await Promise.all([db().collection('jobPlans').where('uid', '==', uid).get(), db().collection('certGoals').where('uid', '==', uid).get()]);
  let courses = 0;
  let certs = 0;
  let badges = 0;
  let lastAt = 0;
  // real and recent: AI-accepted (not test mode), completed on/after the day it was added, in the window
  const counts = (c, added) => c?.status === 'accepted' && !c.testMode && !!c.completedOn && c.completedOn >= from && c.completedOn >= dayBefore(added) && inMonth(c.at);
  const counted = new Set(); // a course counts once, even if it was for two jobs
  for (const doc of plans.docs) {
    const p = doc.data();
    for (const [key, c] of Object.entries(p.certificates || {})) {
      if (counts(c, p.createdAt) && !counted.has(key)) {
        counted.add(key);
        courses++;
        lastAt = Math.max(lastAt, c.at);
      }
    }
  }
  for (const doc of goals.docs) {
    const g = doc.data();
    if (!counts(g.certificate, g.addedAt)) continue;
    if (g.kind === 'Badge') badges++;
    else certs++;
    lastAt = Math.max(lastAt, g.certificate.at);
  }
  return { courses, certs, badges, score: courses * COURSE_POINTS + certs * CERT_POINTS + badges * BADGE_POINTS, lastAt };
}

/** "Thandi M." and "Soweto" for the board. */
async function display(uid) {
  const [u, profile] = await Promise.all([userRef(uid).get(), store.getProfile(uid).catch(() => null)]);
  const name = [u.get('firstName'), u.get('lastName') ? `${String(u.get('lastName'))[0].toUpperCase()}.` : ''].filter(Boolean).join(' ') || 'A learner';
  const city = String(profile?.location || '')
    .split(',')[0]
    .trim()
    .slice(0, 40);
  return { name, city };
}

/** Recompute this month's entry - only for people who entered. Safe to call any time. */
async function refreshScore(uid) {
  const cfg = await competition();
  if (!cfg.active) return null;
  const w = windowOf(cfg);
  if (w.state !== 'open') return null; // before the start nothing counts; after the close the board is final
  const u = await userRef(uid).get();
  if (!u.get('competition')?.entered) return null;
  const [s, who] = await Promise.all([computeScore(uid, w), display(uid)]);
  const entry = { uid, ...who, ...s, updatedAt: Date.now() };
  await entryRef(w.id, uid).set(entry);
  await userRef(uid).set({ competition: { months: FieldValue.arrayUnion(w.id) } }, { merge: true });
  return entry;
}

async function board(uid, id) {
  const cfg = await competition();
  if (!cfg.active) return { active: false };
  const w = windowOf(cfg);
  if (w.state === 'soon') return { active: false, soon: true, startsOn: w.from, endsOn: w.endsOn, prize: cfg.prize };
  const month = id || w.id;
  const current = month === w.id;
  const open = current && w.state === 'open';
  const u = await userRef(uid).get();
  const entered = !!u.get('competition')?.entered;
  // keep your own line fresh (the running competition only - closed ones are final)
  let mine = open && entered ? await refreshScore(uid) : (await entryRef(month, uid).get()).data() || null;
  const snap = await db().collection(`leaderboard/${month}/entries`).orderBy('score', 'desc').limit(TOP).get();
  const rows = snap.docs
    .map((d) => d.data())
    .filter((r) => r.score > 0)
    .sort(order);
  let rank = rows.findIndex((r) => r.uid === uid) + 1 || null;
  if (!rank && mine?.score > 0) {
    // outside the top: everyone with more points, plus anyone level who got there first - never a shared place
    const col = db().collection(`leaderboard/${month}/entries`);
    const [above, level] = await Promise.all([col.where('score', '>', mine.score).count().get(), col.where('score', '==', mine.score).get()]);
    rank = above.data().count + level.docs.filter((d) => order(d.data(), { ...mine, uid }) < 0).length + 1;
  }
  // not entered yet: show what they WOULD have, to make entering tempting
  if (!mine && open) mine = await computeScore(uid, w);
  const end = current ? w.end : /^\d{4}-\d{2}$/.test(month) ? bounds(month)[1] : null;
  return {
    active: true,
    id: month,
    month: month.slice(0, 7), // the month it started in (labels)
    current,
    closed: !open, // final: nothing scores any more, #1 is the winner
    endsAt: end ? end - 1 : null,
    endsOn: current ? w.endsOn : null, // the closing date, when the owner set one
    daysLeft: open ? Math.max(0, Math.ceil((w.end - Date.now()) / 86400000) - 1) : 0, // full days after today
    prize: cfg.prize,
    points: { course: COURSE_POINTS, cert: CERT_POINTS, badge: BADGE_POINTS },
    startsOn: current ? w.from : null, // only proof completed on/after this day scores
    top: rows.slice(0, 50).map((r, i) => ({ rank: i + 1, name: r.name, city: r.city || '', score: r.score, courses: r.courses || 0, certs: r.certs || 0, badges: r.badges || 0, me: r.uid === uid })),
    me: {
      entered,
      rank: entered ? rank : null,
      score: mine?.score || 0,
      courses: mine?.courses || 0,
      certs: mine?.certs || 0,
      badges: mine?.badges || 0,
    },
  };
}

router.get(
  '/',
  authed(async (req, res) => {
    // ?month= an old board (YYYY-MM, or a competition's start day YYYY-MM-DD); default the current one
    const id = validId(req.query.month) ? String(req.query.month) : null;
    if (id && id > (await current()).id) throw new HttpError(400, 'That competition has not started yet.');
    res.json(await board(req.uid, id));
  }),
);

/** Light check for the home tab: { active, prize }. */
router.get(
  '/status',
  // active only while it's open: the news dot lights the day it starts, and goes out when it closes
  authed(async (req, res) => {
    const cfg = await competition();
    const w = windowOf(cfg);
    res.json({ ...cfg, active: cfg.active && w.state === 'open', state: cfg.active ? w.state : 'off' });
  }),
);

router.post(
  '/enter',
  authed(async (req, res) => {
    const cfg = await competition();
    const w = windowOf(cfg);
    if (!cfg.active || w.state === 'soon') throw new HttpError(409, 'There is no competition running right now.');
    if (w.state === 'closed') throw new HttpError(409, 'This competition has closed. Watch for the next one.');
    await userRef(req.uid).set({ competition: { entered: true, at: Date.now() } }, { merge: true });
    await refreshScore(req.uid);
    res.json(await board(req.uid, null));
  }),
);

router.post(
  '/leave',
  authed(async (req, res) => {
    await userRef(req.uid).set({ competition: { entered: false, leftAt: Date.now() } }, { merge: true });
    const w = await current();
    if (w.state === 'open') await entryRef(w.id, req.uid).delete(); // a closed board stays as it ended
    res.json(await board(req.uid, null));
  }),
);

/** Account deletion: take the person off every board they were on. */
async function forgetEntries(uid) {
  const months = (await userRef(uid).get()).get('competition')?.months || [];
  await Promise.all([...new Set([...months, monthOf(), (await current()).id])].map((m) => entryRef(m, uid).delete().catch(() => {})));
}

module.exports = router;
module.exports.refreshScore = refreshScore;
module.exports.forgetEntries = forgetEntries;
module.exports.computeScore = computeScore;
module.exports.monthOf = monthOf;
module.exports.pointsFor = pointsFor;
module.exports.windowOf = windowOf;
