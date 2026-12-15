/**
 * "Your next move" API (spec Part D/E/F). Firebase ID token required.
 *
 *   GET  /opportunities                -> { feed, job, prefs, stale }
 *   POST /opportunities/refresh        -> start (re)generating the Top 50
 *   PUT  /opportunities/prefs  { studyHoursPerWeek, hasComputer } -> save + refresh
 *   GET  /opportunities/:vacancyId     -> full detail (re-checks the vacancy is open)
 *   POST /opportunities/:vacancyId/start
 *        "Start learning": re-validates the vacancy, then adds each skill to
 *        learn to "In progress" (due = learning deadline = closing - 2 days)
 *        with its verified free resources, and saves a structured learning
 *        plan (learningPlans/{uid}_{vacancyId}, spec §32)
 *   POST   /opportunities/:vacancyId/shortlist   { skills?: [name] }
 *        Shortlist a job: saves a card snapshot to users/{uid}.shortlist (shown
 *        on In progress) AND puts the skills the user ADDED ("Add course" on
 *        the job card; all of them when `skills` is left out) on the countdown.
 *        -> { goal, chasing, shortlist, saved: { courses, learningDeadline, daysLeft } }
 *   DELETE /opportunities/:vacancyId/shortlist
 *        Remove it, plus the unfinished skills that were added for it.
 *   POST /opportunities/:vacancyId/referral -> count an outbound "apply" click
 *   POST /opportunities/feedback  { vote, reasons?, comment? } -> one-time
 *        "Do these jobs look right for you?" answer
 */
const crypto = require('crypto');
const express = require('express');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { authed, HttpError } = require('./http');
const store = require('./engine/store');
const bucket = require('./vacancy/bucket');
const { startRefresh, matchOne, oppRef, jobRef, userRef, METHOD_VERSION } = require('./opportunity/generate');
const { slug } = require('./engine/baseline');
const { loadGoal } = require('./goal-routes');
const { savePlan, deletePlan } = require('./plan-routes');
const { edgeFor } = require('./opportunity/edge');
const { reqKey } = require('./opportunity/rank');

const router = express.Router();
const db = () => getFirestore();
const DAY = 86400000;

/** Small card view of an opportunity (the feed stays light). */
const card = (o) => ({
  rank: o.rank,
  vacancyId: o.vacancyId,
  title: o.title,
  employer: o.employer,
  location: o.location,
  workMode: o.workMode,
  closingDate: o.closingDate,
  daysRemaining: Math.max(0, Math.round((new Date(o.closingDate) - new Date(bucket.today())) / DAY)),
  label: o.label,
  missingCount: o.missingCount,
  toLearn: o.toLearn.map((t) => t.name),
  effort: o.effort,
  // hours to a starter level you can show when applying (rank.js)
  applyEffort: o.applyEffort || o.effort,
  stretch: !!o.stretch,
  weeklyHoursNeeded: o.weeklyHoursNeeded || 0,
  salaryText: o.salaryText,
  // the advert link, so a card can be shared (WhatsApp etc.) without opening it
  applyUrl: o.applyUrl || o.advertUrl || null,
  // the promise on the card: "you already have 4 of 5 - add Java and you're through"
  have: o.current?.satisfied ?? null,
  of: o.current?.mandatory ?? null,
  // after the courses (preview finish line, owner 2026-12-13)
  will: o.projected?.satisfied ?? null,
  // the Jobs card's plan (components/jobs/chance.js): certificates the job requires (not a course)
  // and things to confirm (a licence, Matric...) - owner 2026-12-15 "if I add certs 1, 2 and 3..."
  certs: (o.outstandingMandatory || []).filter((m) => !m.canConfirm).map((m) => m.requirement).slice(0, 3),
  checks: (o.outstandingMandatory || []).filter((m) => m.canConfirm).length + (o.toConfirm || []).length,
  uses: (o.experienceUsed || []).slice(0, 3),
  // every course to learn has a free option
  free: o.toLearn.length ? o.toLearn.every((t) => (t.resources || []).some((r) => /^free/.test(r.cost || ''))) : null,
});

router.get(
  '/',
  authed(async (req, res) => {
    const [opp, job, user, base, dbv] = await Promise.all([
      oppRef(req.uid).get(),
      jobRef(req.uid).get(),
      userRef(req.uid).get(),
      store.getBaseline(req.uid),
      bucket.dbVersion(),
    ]);
    // No CV -> no jobs (also covers a feed written by a build that was still
    // running when the CV was deleted).
    const feed = base && opp.exists ? opp.data() : null;
    const today = bucket.today();
    const known = new Set((base?.skills || []).filter((s) => !s.user?.removed).map((s) => slug(s.user?.corrected?.name || s.name)));
    const stale =
      !!base &&
      (!feed ||
        feed.baselineVersion !== base.version ||
        feed.dbVersion !== dbv ||
        feed.methodVersion !== METHOD_VERSION ||
        Date.now() - feed.generatedAt > 24 * 3600e3);
    res.json({
      hasBaseline: !!base,
      feed: feed && {
        generatedAt: feed.generatedAt,
        provisional: feed.provisional,
        studyHoursPerWeek: feed.studyHoursPerWeek,
        // "Study 10 hours a week and 14 more jobs come within reach"
        unlock: feed.unlock || {},
        directions: feed.directions,
        considered: feed.considered,
        // still being built: these are the jobs found so far (opportunity/generate.js)
        partial: !!feed.partial,
        checked: feed.checked || null,
        total: feed.total || null,
        // never show a vacancy that has since closed
        // edge: names of the optional "give you an edge" courses (opportunity/edge.js)
        items: feed.items.filter((o) => o.closingDate >= today).map((o) => ({ ...card(o), edge: edgeFor(o, known).map((e) => e.name) })),
      },
      job: (base && job.data()) || null,
      prefs: user.get('learningPrefs') || null,
      // "Do these jobs look right for you?" - asked once (null = not answered yet)
      listFeedback: user.get('listFeedback')?.vote || null,
      stale,
    });
  }),
);

/**
 * POST /opportunities/feedback { vote: 'up'|'down', reasons?: [code], comment? }
 * The one-time "Do these jobs look right for you?" answer (owner 2026-12-09:
 * how satisfied are people?). Saved on the user (so it is asked once) and
 * logged to listFeedback with a snapshot of the list they were looking at.
 */
const FEEDBACK_REASONS = ['too_senior', 'wrong_field', 'too_few', 'too_far', 'other'];
router.post(
  '/feedback',
  authed(async (req, res) => {
    const vote = req.body?.vote;
    if (!['up', 'down'].includes(vote)) throw new HttpError(400, 'Please choose yes or no.');
    const reasons = (Array.isArray(req.body?.reasons) ? req.body.reasons : []).filter((r) => FEEDBACK_REASONS.includes(r)).slice(0, FEEDBACK_REASONS.length);
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim().slice(0, 500) : '';
    const feed = (await oppRef(req.uid).get()).data();
    const items = feed?.items || [];
    const entry = {
      vote,
      reasons: vote === 'down' ? reasons : [],
      comment,
      at: Date.now(),
      jobs: items.length,
      labels: items.reduce((m, o) => ({ ...m, [o.label]: (m[o.label] || 0) + 1 }), {}),
    };
    await userRef(req.uid).set({ listFeedback: entry }, { merge: true });
    await db()
      .collection('listFeedback')
      .add({ uid: req.uid, ...entry, titles: items.slice(0, 10).map((o) => o.title) })
      .catch((e) => console.warn('[feedback] log failed:', e.message));
    res.json({ listFeedback: vote });
  }),
);

router.post(
  '/refresh',
  authed(async (req, res) => {
    if (!(await store.getBaseline(req.uid))) throw new HttpError(400, 'Please upload your CV first.');
    res.json({ job: await startRefresh(req.uid) });
  }),
);

router.put(
  '/prefs',
  authed(async (req, res) => {
    const h = Number(req.body?.studyHoursPerWeek);
    if (!Number.isFinite(h) || h < 1 || h > 60) throw new HttpError(400, 'Please choose how many hours a week you can learn.');
    const prefs = {
      studyHoursPerWeek: Math.round(h),
      hasComputer: req.body?.hasComputer === true ? true : req.body?.hasComputer === false ? false : null,
      setAt: Date.now(),
    };
    await userRef(req.uid).set({ learningPrefs: prefs }, { merge: true });
    const job = (await store.getBaseline(req.uid)) ? await startRefresh(req.uid) : null;
    res.json({ prefs, job });
  }),
);

/**
 * A job that is not in the person's list but was shared with them (WhatsApp
 * link): match it on demand. If it is not a fit (or there is no CV yet) the
 * job is still shown, plainly, with the reason - never as a match.
 */
function basicView(v, label, note) {
  const mandatory = (v.requirements || []).filter((r) => r.necessity === 'mandatory');
  return {
    vacancyId: v.vacancyId,
    vacancyVersion: v.version,
    title: v.title,
    employer: v.employer,
    location: v.location,
    workMode: v.workMode,
    employmentType: v.employmentType,
    salaryText: v.salaryText || '',
    occupation: v.occupation,
    closingDate: v.closingDate,
    advertUrl: v.advertUrl,
    applyUrl: v.applyUrl,
    label,
    summary: note,
    experienceUsed: [],
    existing: [],
    toLearn: [],
    prerequisites: [],
    effort: { low: 0, expected: 0, high: 0 },
    missingCount: 0,
    current: { satisfied: 0, mandatory: mandatory.length },
    projected: { satisfied: 0, mandatory: mandatory.length },
    outstandingMandatory: [],
    toConfirm: mandatory.map((r) => ({ requirement: r.text, why: 'Check the advert to see if you meet this.' })),
    outstandingPreferred: [],
    lines: [],
    basic: true,
  };
}

/**
 * "Yes, I have this" - the person confirms a requirement their CV does not
 * show (communication, Matric, driver's licence...). Their list is re-ranked
 * from cached matches (no new AI calls). { requirement, undo? }
 * Never for tech skills - those are learned and shown, not confirmed (rank.js).
 */
router.post(
  '/confirm',
  authed(async (req, res) => {
    const text = String(req.body?.requirement || '')
      .replace(/[\u0000-\u001f<>]/g, ' ')
      .trim()
      .slice(0, 200);
    const key = reqKey(text);
    if (!key) throw new HttpError(400, 'Which requirement do you mean?');
    const ref = userRef(req.uid);
    const list = ((await ref.get()).get('confirmedReqs') || []).filter((c) => c.key !== key);
    if (!req.body?.undo) list.push({ key, text, at: Date.now() });
    await ref.set({ confirmedReqs: list.slice(-200) }, { merge: true });
    res.json({ confirmed: !req.body?.undo, job: await startRefresh(req.uid) });
  }),
);

/**
 * "One course to a match" (owner 2026-12-13: "our massive value proposition"): when a job is ruled
 * out by a hard requirement that a CERTIFICATE can meet (e.g. "IT qualification (N4-N6, diploma or
 * CompTIA A+)"), offer the course for that certificate. Every blocking requirement must have such a
 * route - a degree or years of experience stay honestly out of reach (returns null).
 */
const CERT = /\b(comptia\s+[a-z]+\+?|a\+|network\+|security\+|az-\d{3}|ccna|itil|aws certified[a-z ]*|google [a-z ]*certificate)/i;
function unlockFor(unmet) {
  if (!unmet?.length) return null;
  const { coursesFor } = require('./opportunity/edge');
  const out = [];
  for (const text of unmet) {
    const cert = text.match(CERT);
    const hit = cert && coursesFor(text)[0];
    if (!hit) return null;
    const name = /^a\+$/i.test(cert[1]) ? 'CompTIA A+' : cert[1].replace(/\s+/g, ' ').trim();
    const r = hit.r;
    out.push({ requirement: text, name, resources: [{ title: r.title, provider: r.provider, url: r.url, cost: r.cost }] });
  }
  return out;
}

async function findOpportunity(uid, vacancyId, { allowBasic = false } = {}) {
  const [feed, vSnap] = await Promise.all([oppRef(uid).get(), db().doc(`vacancies/${vacancyId}`).get()]);
  const v = vSnap.data();
  const open = !!v && v.status === 'active' && v.closingDate >= bucket.today();
  let o = feed.data()?.items.find((x) => x.vacancyId === vacancyId);
  if (!o && v) {
    // shared with them: same matcher and rules as their own list
    const r = open ? await matchOne(uid, { ...v, vacancyId }) : { excluded: 'closed' };
    if (r.opportunity) o = { ...r.opportunity, shared: true };
    else if (allowBasic) {
      const why = r.noCv
        ? 'Upload your CV to see how close you are to this job.'
        : r.excluded === 'closed'
          ? 'This job is closed.'
          : `This job is not a match for you yet: ${r.excluded}.`;
      const unlock = r.noCv ? null : unlockFor(r.unmet);
      o = unlock
        ? { ...basicView({ ...v, vacancyId }, 'One course to a match', `To be a match you need: ${unlock.map((u) => u.requirement).join('; ')}. ${unlock.map((u) => u.name).join(' and ')} gets you there.`), unlock, shared: true }
        : { ...basicView({ ...v, vacancyId }, r.noCv ? 'Upload your CV' : 'Not a match yet', why), shared: true };
    }
  }
  if (!o) throw new HttpError(404, 'This job is no longer available. Pull down to refresh your list.');
  return { o, v, open };
}

/** Slugs of the skills on the user's baseline. */
async function knownKeys(uid) {
  const base = await store.getBaseline(uid);
  return new Set((base?.skills || []).filter((s) => !s.user?.removed).map((s) => slug(s.user?.corrected?.name || s.name)));
}

router.get(
  '/:id',
  authed(async (req, res) => {
    const [{ o, v, open }, known] = await Promise.all([findOpportunity(req.uid, req.params.id, { allowBasic: true }), knownKeys(req.uid)]);
    // edge: optional "Recommended to give you an edge" courses (opportunity/edge.js)
    res.json({
      opportunity: {
        ...o,
        edge: edgeFor(o, known),
        daysRemaining: card(o).daysRemaining,
        open,
        changedSince: v && v.version !== o.vacancyVersion,
        // the job page's spec (app/(app)/job-spec): full advert text (stored from the 2026-12-15 build), type, salary
        description: v?.description || null,
        employmentType: o.employmentType || v?.employmentType || null,
        salaryText: o.salaryText || v?.salaryText || null,
      },
    });
  }),
);

/**
 * Puts a job's skills to learn on the user's countdown (chasing) and saves
 * the structured learning plan. Shared by "Start learning" and "Shortlist".
 * Returns { added, chasing }.
 */
async function startLearning(uid, o, v, picked = null) {
  if (picked) o = { ...o, toLearn: o.toLearn.filter((t) => picked.some((n) => slug(n) === slug(t.name))) };
  const ref = userRef(uid);
  const snap = await ref.get();
  const today = bucket.today();
  const chasing = (snap.get('chasing') || []).filter((c) => c.dueDate >= today);
  const forJob = `${o.title} at ${o.employer}`;
  let added = 0;
  for (const t of o.toLearn) {
    if (chasing.some((c) => slug(c.name) === slug(t.name))) continue;
    if (chasing.length >= 10) break;
    chasing.push({
      id: crypto.randomUUID(),
      name: t.name,
      dueDate: o.learningDeadline,
      startedAt: Date.now(),
      vacancyId: o.vacancyId,
      forJob,
      hours: t.hours,
      resources: t.resources.map((r) => ({ title: r.title, provider: r.provider, url: r.url, cost: r.cost })),
    });
    added++;
  }
  await ref.set({ chasing }, { merge: true });
  if (!o.toLearn.length) return { added, chasing };
  // Structured hand-over to the Structured Learning Engine (spec §32)
  const base = await store.getBaseline(uid);
  await db()
    .doc(`learningPlans/${uid}_${o.vacancyId}`)
    .set({
      userId: uid,
      vacancyId: o.vacancyId,
      vacancyVersion: v.version,
      baselineVersion: base?.version || null,
      targetOutcome: forJob,
      existingCapabilities: o.existing.map((e) => e.requirement),
      // (edge courses have no hours/breakdown: store null - Firestore refuses undefined)
      requiredCapabilities: o.toLearn.map((t) => ({
        name: t.name,
        forRequirement: t.forRequirement || '',
        hours: t.hours || null,
        breakdown: t.breakdown || null,
        optional: !!t.edge,
      })),
      prerequisites: o.prerequisites,
      resources: o.toLearn.flatMap((t) => (t.resources || []).map((r) => JSON.parse(JSON.stringify({ capability: t.name, ...r })))), // drops undefined fields
      estimatedHours: o.effort,
      studyHoursPerWeek: (snap.get('learningPrefs') || {}).studyHoursPerWeek || null,
      startDate: today,
      learningDeadline: o.learningDeadline,
      applicationClosingDate: o.closingDate,
      assessment: 'pending - Assessment and Validation Engine (phase 2)',
      createdAt: Date.now(),
    });
  return { added, chasing };
}

router.post(
  '/:id/start',
  authed(async (req, res) => {
    const { o, v, open } = await findOpportunity(req.uid, req.params.id);
    if (!open) throw new HttpError(409, 'This vacancy has closed or been withdrawn. Pull down to refresh your list.');
    if (!o.toLearn.length) throw new HttpError(400, 'Nothing to learn for this one - you can prepare your application.');
    res.json(await startLearning(req.uid, o, v));
  }),
);

const MAX_SHORTLIST = 10;

router.post(
  '/:id/shortlist',
  authed(async (req, res) => {
    const [found, known] = await Promise.all([findOpportunity(req.uid, req.params.id), knownKeys(req.uid)]);
    const { v, open } = found;
    const asked = Array.isArray(req.body?.skills) ? req.body.skills.map((n) => slug(String(n))) : null;
    // Optional edge courses the user added join this job's courses (marked edge).
    const edge = asked ? edgeFor(found.o, known).filter((e) => asked.includes(e.key)) : [];
    const o = { ...found.o, toLearn: [...found.o.toLearn, ...edge] };
    // The skills the user added on the job card; only real skills of this job.
    const picked = asked ? o.toLearn.filter((t) => asked.includes(slug(t.name))).map((t) => t.name) : null;
    if (!open) throw new HttpError(409, 'This vacancy has closed or been withdrawn. Pull down to refresh your list.');
    const ref = userRef(req.uid);
    const list = ((await ref.get()).get('shortlist') || []).filter((j) => j.closingDate >= bucket.today());
    if (!list.some((j) => j.vacancyId === o.vacancyId)) {
      if (list.length >= MAX_SHORTLIST) throw new HttpError(400, `You can shortlist up to ${MAX_SHORTLIST} jobs. Remove one on In progress first.`);
      const c = card(o);
      list.push({
        vacancyId: c.vacancyId,
        title: c.title,
        employer: c.employer,
        location: c.location || null,
        workMode: c.workMode || null,
        closingDate: c.closingDate,
        learningDeadline: o.learningDeadline || null,
        label: c.label,
        toLearn: c.toLearn,
        effort: c.effort || null,
        salaryText: c.salaryText || null,
        applyUrl: o.applyUrl || o.advertUrl || null,
        shortlistedAt: Date.now(),
      });
      await ref.set({ shortlist: list }, { merge: true });
    }
    await startLearning(req.uid, o, v, picked);
    await savePlan(req.uid, o, picked); // the job's section on In progress
    const courses = picked ? picked.length : o.toLearn.length;
    const deadline = o.learningDeadline || o.closingDate;
    const daysLeft = Math.max(0, Math.ceil((new Date(`${deadline}T23:59:59`) - Date.now()) / DAY));
    res.json({ ...(await loadGoal(req.uid)), saved: { courses, learningDeadline: deadline, daysLeft } });
  }),
);

router.delete(
  '/:id/shortlist',
  authed(async (req, res) => {
    const ref = userRef(req.uid);
    const snap = await ref.get();
    const shortlist = (snap.get('shortlist') || []).filter((j) => j.vacancyId !== req.params.id);
    const chasing = (snap.get('chasing') || []).filter((c) => c.vacancyId !== req.params.id);
    await ref.set({ shortlist, chasing }, { merge: true });
    await deletePlan(req.uid, req.params.id);
    res.json(await loadGoal(req.uid));
  }),
);

router.post(
  '/:id/referral',
  authed(async (req, res) => {
    await db()
      .doc(`vacancies/${req.params.id}`)
      .set({ referrals: FieldValue.increment(1) }, { merge: true })
      .catch(() => {});
    await db()
      .doc('vacancyMeta/state')
      .set({ referrals: FieldValue.increment(1) }, { merge: true });
    res.json({ ok: true });
  }),
);

module.exports = router;
module.exports.helpers = { card, knownKeys, findOpportunity };
