/**
 * Guardrail (owner 2026-12-05): a job someone is working towards closes or
 * disappears.
 *
 * The daily scrape (functions.js s2tDailyScrape, 03:00 Africa/Johannesburg)
 * marks adverts the source removed as "withdrawn" and past-closing ones as
 * "expired". Straight after it, checkClosedJobs() looks at every job on
 * someone's In progress. For each one that has closed or is no longer
 * available, releaseJob():
 *   1. takes the job off In progress (users/{uid}.shortlist)
 *   2. KEEPS its courses - they move to "Other skills", no longer tied to the
 *      job, with at least 30 more days (`closedJob` says which job it was):
 *      similar jobs will need the same skills, so the user is closer
 *   3. leaves an in-app notice on In progress (users/{uid}.notices)
 *   4. emails the user: the job was marked closed / no longer available, and
 *      we recommend continuing the courses
 *   5. marks the plan (jobPlans/{uid}_{vacancyId}.closed) so it never repeats
 * Exactly once per job: the shortlist entry is removed in a transaction, and
 * only the call that removed it sends the email.
 *
 * GET /goal also calls releaseJob for a shortlisted job whose closing date
 * has passed, so the user is told even before the next daily run.
 *
 * Exception (owner 2026-12-05): once the user says they APPLIED (any answer
 * but "I did not apply"), the job is theirs to keep: it stays on In progress
 * after it closes - no release, no "closed" email - so they can still tell
 * us about the interview / offer / rejection. They remove it when done.
 */
const crypto = require('crypto');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { sendMail, esc, APP_NAME } = require('../mail');

const db = () => getFirestore();
const today = () => new Date().toISOString().slice(0, 10);
const KEEP_DAYS = 30; // courses from a closed job stay at least this long
const MAX_NOTICES = 10;

const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Why a job is no longer open, or null if it still is. */
function closedReason(vacancy, job) {
  if (!vacancy) return 'withdrawn';
  if (vacancy.status === 'withdrawn') return 'withdrawn';
  if (vacancy.status === 'expired') return 'closed';
  if ((vacancy.closingDate || job?.closingDate || '9999') < today()) return 'closed';
  return null;
}

function email({ name, job, reason, courses }) {
  const what = `${job.title} at ${job.employer}`;
  const status = reason === 'withdrawn' ? 'is no longer available (the advert was taken down)' : 'has closed';
  const keep = courses
    ? `We recommend that you keep going with your ${courses === 1 ? 'course' : `${courses} courses`}. Similar jobs often ask for the same skills, so when one appears you will be closer to it. Your ${courses === 1 ? 'course is' : 'courses are'} still in the app under In progress.`
    : 'Similar jobs appear often. We will keep matching new jobs to your skills.';
  const hello = name ? `Hi ${name.split(' ')[0]},` : 'Hi,';
  return {
    subject: `${what} ${reason === 'withdrawn' ? 'is no longer available' : 'has closed'}`,
    text: `${hello}\n\nThe job you were working towards, ${what}, ${status}.\n\n${keep}\n\nOpen ${APP_NAME} to see new jobs that match your skills.\n\n- The ${APP_NAME} team`,
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#101014;line-height:1.5">
      <h2 style="margin:0 0 16px">${esc(APP_NAME)}</h2>
      <p>${esc(hello)}</p>
      <p>The job you were working towards, <b>${esc(what)}</b>, ${esc(status)}.</p>
      <p>${esc(keep)}</p>
      <p>Open ${esc(APP_NAME)} to see new jobs that match your skills.</p>
      <p style="color:#667085;font-size:13px;margin-top:24px">You get this email because this job was on your In progress list.</p>
    </div>`,
  };
}

/**
 * Take one closed job off a user's In progress, keep its courses, notify.
 * Returns { job, courses } if this call released it, or null if it was
 * already gone (another run got there first).
 */
async function releaseJob(uid, vacancyId, reason = 'closed') {
  const userRef = db().doc(`users/${uid}`);
  const now = Date.now();
  const keepUntil = addDays(today(), KEEP_DAYS);

  const result = await db().runTransaction(async (tx) => {
    const snap = await tx.get(userRef);
    const shortlist = snap.get('shortlist') || [];
    const job = shortlist.find((j) => j.vacancyId === vacancyId);
    if (!job) return null;
    let courses = 0;
    const chasing = (snap.get('chasing') || []).map((c) => {
      if (c.vacancyId !== vacancyId) return c;
      courses++;
      return { ...c, vacancyId: null, closedJob: `${job.title} at ${job.employer}`, dueDate: c.dueDate > keepUntil ? c.dueDate : keepUntil };
    });
    const notice = { id: crypto.randomUUID(), type: 'job_closed', reason, title: job.title, employer: job.employer, courses, at: now };
    tx.set(
      userRef,
      {
        shortlist: shortlist.filter((j) => j.vacancyId !== vacancyId),
        chasing,
        notices: [notice, ...(snap.get('notices') || [])].slice(0, MAX_NOTICES),
      },
      { merge: true }
    );
    return { job, courses };
  });
  if (!result) return null;

  await db().doc(`jobPlans/${uid}_${vacancyId}`).set({ closed: { reason, at: now } }, { merge: true }).catch(() => {});

  // Email last: a failed email must never undo the in-app part.
  try {
    const user = await getAuth().getUser(uid);
    if (user.email && (await require('../account-routes').wantsEmail(uid))) await sendMail({ to: user.email, footer: true, ...email({ name: user.displayName, job: result.job, reason, courses: result.courses }) });
  } catch (e) {
    console.warn(`[closures] email to ${uid} for ${vacancyId} failed:`, e.message);
  }
  return result;
}

/**
 * Daily: every job on anyone's In progress (one jobPlans doc per shortlisted
 * job) is checked against the vacancy bucket. Returns { checked, released }.
 */
async function checkClosedJobs() {
  const plans = (await db().collection('jobPlans').get()).docs.map((d) => d.data()).filter((p) => p.uid && p.vacancyId && !p.closed);
  const ids = [...new Set(plans.map((p) => p.vacancyId))];
  const vacancies = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const refs = ids.slice(i, i + 100).map((id) => db().doc(`vacancies/${id}`));
    (await db().getAll(...refs)).forEach((s) => vacancies.set(s.id, s.exists ? s.data() : null));
  }
  let released = 0;
  for (const p of plans) {
    if (p.feedback && p.feedback.outcome !== 'not_applied') continue; // applied: stays (see above)
    const reason = closedReason(vacancies.get(p.vacancyId), p.job);
    if (!reason) continue;
    try {
      if (await releaseJob(p.uid, p.vacancyId, reason)) released++;
      else await db().doc(`jobPlans/${p.uid}_${p.vacancyId}`).set({ closed: { reason, at: Date.now() } }, { merge: true });
    } catch (e) {
      console.warn(`[closures] ${p.uid}/${p.vacancyId}:`, e.message);
    }
  }
  console.log(`[closures] checked ${plans.length} jobs on In progress, released ${released}`);
  return { checked: plans.length, released };
}

module.exports = { checkClosedJobs, releaseJob, closedReason, emailFor: email };
