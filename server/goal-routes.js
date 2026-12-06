/**
 * The user's goal and the skills they're chasing (the "Goal" tab; shown
 * read-only on the Baseline tab). Firebase ID token required.
 *
 *   GET    /goal                  -> { goal, chasing[], shortlist[] }
 *          each shortlisted job carries `plan` (plan-routes view: its skills
 *          with done/needed status, days left, CV made, feedback) for its
 *          section on In progress
 *   PUT    /goal         { type } -> set the goal: "roles" (tech roles) or
 *                                   "skills" (add tech skills to my profile)
 *   POST   /goal/skills  { name, dueDate: 'YYYY-MM-DD' } -> start chasing a skill
 *   POST   /goal/skills/:id/complete                    -> "Completed course": the
 *          skill moves into the baseline as "User reported" (never validated)
 *          and leaves the chasing list
 *   DELETE /goal/skills/:id                             -> stop chasing
 *
 *   DELETE /goal/notices/:id                            -> dismiss an In progress notice
 *
 * Rule (owner): if the closing date passes and "Completed course" wasn't
 * tapped, the skill DROPS OFF as if it never happened - deleted, no record.
 * Guardrail (owner 2026-12-05): a course for a job on In progress stays while
 * that job is open. When the job closes or is withdrawn it is NOT dropped
 * silently: opportunity/closures.js releaseJob() emails the user, leaves a
 * notice, and keeps the courses (30+ more days, "keep going").
 *   notices: [{ id, type: 'job_closed', reason, title, employer, courses, at }]
 * The app's progress bar is time elapsed from startedAt to dueDate.
 *
 * Stored on users/{uid}: { goal: { type, setAt }, chasing: [{ id, name, dueDate, startedAt }],
 *   shortlist: [job card snapshot] (written by opportunity-routes.js) }
 */
const crypto = require('crypto');
const express = require('express');
const { getFirestore } = require('firebase-admin/firestore');
const { authed, HttpError } = require('./http');
const store = require('./engine/store');
const { slug } = require('./engine/baseline');
const { view: planView, hasApplied } = require('./plan-routes');
const { getFirestore: fs } = require('firebase-admin/firestore');
const { releaseJob } = require('./opportunity/closures');

const GOALS = ['roles', 'skills'];
const MAX_CHASING = 10;
const router = express.Router();
const ref = (uid) => getFirestore().doc(`users/${uid}`);
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Load goal + chasing + shortlisted jobs; silently delete anything past its
 * date: unfinished skills past their due date, and shortlisted jobs whose
 * application has closed (as if they never happened).
 */
async function load(uid) {
  let snap = await ref(uid).get();
  // A shortlisted job past its closing date: tell the user and keep its
  // courses (don't wait for the next daily check).
  // (A job the user applied for stays after it closes, to hear how it went.)
  const past = (snap.get('shortlist') || []).filter((j) => j.closingDate < today());
  const pastPlans = past.length ? await fs().getAll(...past.map((j) => fs().doc(`jobPlans/${uid}_${j.vacancyId}`))) : [];
  const keep = new Set(pastPlans.filter((d) => hasApplied(d.data())).map((d) => d.get('vacancyId')));
  const expired = past.filter((j) => !keep.has(j.vacancyId));
  if (expired.length) {
    for (const j of expired) await releaseJob(uid, j.vacancyId, 'closed').catch((e) => console.warn('[goal] release failed:', e.message));
    snap = await ref(uid).get();
  }
  const openJobs = (snap.get('shortlist') || []).filter((j) => j.closingDate >= today() || keep.has(j.vacancyId));
  const openIds = new Set(openJobs.map((j) => j.vacancyId));
  const all = snap.get('chasing') || [];
  // Courses for an open job on In progress stay until the job closes; other
  // skills drop off after their date (owner rule).
  const live = all.filter((c) => c.dueDate >= today() || (c.vacancyId && openIds.has(c.vacancyId)));
  if (live.length !== all.length) await ref(uid).set({ chasing: live }, { merge: true });
  // Each job's plan for its In progress section (one baseline read for all).
  const base = openJobs.length ? await store.getBaseline(uid) : null;
  const withPlans = await Promise.all(openJobs.map(async (j) => ({ ...j, plan: await planView(uid, j.vacancyId, base).catch(() => null) })));
  return {
    goal: snap.get('goal') || null,
    chasing: live.sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    shortlist: withPlans.sort((a, b) => a.closingDate.localeCompare(b.closingDate)),
    notices: snap.get('notices') || [],
  };
}
const save = (uid, chasing) => ref(uid).set({ chasing }, { merge: true });

router.get('/', authed(async (req, res) => res.json(await load(req.uid))));

router.put('/', authed(async (req, res) => {
  const type = String(req.body?.type || '');
  if (!GOALS.includes(type)) throw new HttpError(400, 'Please choose what you are looking for.');
  await ref(req.uid).set({ goal: { type, setAt: Date.now() } }, { merge: true });
  res.json(await load(req.uid));
}));

router.post('/skills', authed(async (req, res) => {
  const name = String(req.body?.name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const dueDate = String(req.body?.dueDate || '');
  if (!name) throw new HttpError(400, 'Please type the skill you are chasing.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || dueDate <= today()) throw new HttpError(400, 'Please choose a due date in the future.');
  const { chasing } = await load(req.uid);
  if (chasing.length >= MAX_CHASING) throw new HttpError(400, `You can chase up to ${MAX_CHASING} skills at a time.`);
  if (chasing.some((c) => slug(c.name) === slug(name))) throw new HttpError(409, "You're already chasing that skill.");
  chasing.push({ id: crypto.randomUUID(), name, dueDate, startedAt: Date.now() });
  await save(req.uid, chasing);
  res.json(await load(req.uid));
}));

router.post('/skills/:id/complete', authed(async (req, res) => {
  const { chasing } = await load(req.uid);
  const item = chasing.find((c) => c.id === req.params.id);
  if (!item) throw new HttpError(404, 'That skill is no longer on your list.');
  // Completed course: add to the baseline as user-reported (never validated), then leave the list.
    const added = await store.addSkill(req.uid, {
      id: crypto.randomUUID(),
      origin: 'user',
      name: item.name,
      key: slug(item.name),
      description: '',
      primaryCategory: 'Technical',
      secondaryCategories: [],
      evidence: [{ type: 'User reported', quote: `You completed the course for this skill (closing date ${item.dueDate})`, section: 'Your goal', line: 0 }],
      evidenceTypes: ['User reported'],
      evidenceStrength: 'Insufficient',
      proficiency: 'Not established',
      proficiencyJustification: 'You completed a course - not yet assessed.',
      proficiencySource: 'Self-reported',
      transferability: 'Moderate',
      transferabilityNote: '',
      attributionStatus: 'User reported',
      validationStatus: 'Not assessed',
      extractedAt: Date.now(),
      user: { confirmed: true, at: Date.now() },
    });
    await save(req.uid, chasing.filter((c) => c.id !== item.id));
    res.json({ ...(await load(req.uid)), achieved: { name: item.name, addedToBaseline: added } });
}));

router.delete('/notices/:id', authed(async (req, res) => {
  const snap = await ref(req.uid).get();
  await ref(req.uid).set({ notices: (snap.get('notices') || []).filter((n) => n.id !== req.params.id) }, { merge: true });
  res.json(await load(req.uid));
}));

router.delete('/skills/:id', authed(async (req, res) => {
  const { chasing } = await load(req.uid);
  await save(req.uid, chasing.filter((c) => c.id !== req.params.id));
  res.json(await load(req.uid));
}));

module.exports = router;
module.exports.loadGoal = load;
