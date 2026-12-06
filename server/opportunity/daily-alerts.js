/**
 * Daily alerts (owner 2026-12-05) - email + in-app, run straight after the
 * daily scrape (vacancy/run.js, 03:00 Africa/Johannesburg).
 *
 * 1. NEW JOBS - "We added X jobs that closely match your skills"
 *    queueDailyRefreshes(): every user who has a CV (baseline) AND a job list
 *    already gets their list rebuilt (opportunityJobs/{uid} -> queued, reason
 *    "daily"; the s2tOpportunityJob trigger runs each one). When a daily
 *    rebuild finishes, generate.js runRefresh() calls newJobsAlert() with the
 *    old and new lists: if there are jobs that weren't there before, one
 *    email: "N new jobs: A where you are a High match, B where you are one
 *    skill away, C with a few skills to learn". In the app the Jobs tab gets
 *    its red dot and "N new jobs" line (lib/job-alerts.js) - tap, view.
 *    At most one email a day; none when nothing is new.
 *
 * 2. CLOSING SOON - "Your job closes in 3 days. Are you on track?"
 *    closingReminders(): every job on someone's In progress that closes in 3
 *    days or less (and is still open) - once per job: an email with how many
 *    courses are done, and a notice at the top of In progress.
 *    Marked on the plan (jobPlans.closingReminderAt) so it never repeats.
 */
const crypto = require('crypto');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { sendMail, esc, APP_NAME } = require('../mail');

const db = () => getFirestore();
const today = () => new Date().toISOString().slice(0, 10);
const DAY = 86400000;
const REMIND_DAYS = 3;
const MAX_NOTICES = 10;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const daysUntil = (iso) => Math.ceil((new Date(`${iso}T23:59:59`) - Date.now()) / DAY);

async function userEmail(uid) {
  const u = await getAuth().getUser(uid);
  return { email: u.email, first: (u.displayName || '').split(' ')[0] };
}

function wrap(title, paragraphs) {
  return `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#101014;line-height:1.5">
      <h2 style="margin:0 0 16px">${esc(APP_NAME)}</h2>
      ${paragraphs.map((p) => `<p>${p}</p>`).join('\n      ')}
    </div>`;
}

async function addNotice(uid, notice) {
  const ref = db().doc(`users/${uid}`);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    tx.set(ref, { notices: [{ id: crypto.randomUUID(), at: Date.now(), ...notice }, ...(snap.get('notices') || [])].slice(0, MAX_NOTICES) }, { merge: true });
  });
}

// ---- 1. new jobs ------------------------------------------------------------

/** Queue a "daily" rebuild for everyone with a CV and an existing job list. */
async function queueDailyRefreshes() {
  const feeds = await db().collection('opportunities').select().get(); // doc id = uid
  const uids = feeds.docs.map((d) => d.id);
  let queued = 0;
  for (let i = 0; i < uids.length; i += 100) {
    const chunk = uids.slice(i, i + 100);
    const bases = await db().getAll(...chunk.map((u) => db().doc(`baselines/${u}`)));
    for (const b of bases) {
      if (!b.exists || !b.get('currentVersion')) continue; // no CV -> no jobs
      await require('./generate').startRefresh(b.id, { reason: 'daily' });
      queued++;
    }
  }
  console.log(`[daily-alerts] queued ${queued} daily job-list rebuilds`);
  return queued;
}

/** The email for new jobs (exported for tests). */
function newJobsEmail({ first, added }) {
  const high = added.filter((o) => o.label === 'Ready to apply').length;
  const one = added.filter((o) => o.label === 'One skill away').length;
  const rest = added.length - high - one;
  const parts = [high && `${high} where you are a High match`, one && `${one} where you are one skill away`, rest && `${rest} with a few skills to learn`].filter(Boolean);
  const top = added.slice(0, 3).map((o) => `${o.title} at ${o.employer}`);
  const subject = `We added ${plural(added.length, 'job', 'jobs')} that closely match your skills`;
  const lines = [
    `${first ? `Hi ${first},` : 'Hi,'}`,
    `We added ${plural(added.length, 'new tech job', 'new tech jobs')} that closely match your skills: ${parts.join(', ')}.`,
    `Top new jobs: ${top.join('; ')}.`,
    `Open ${APP_NAME} and tap Jobs to view them.`,
  ];
  return {
    subject,
    text: `${lines.join('\n\n')}\n\n- The ${APP_NAME} team`,
    html: wrap(subject, [
      esc(lines[0]),
      `We added <b>${esc(plural(added.length, 'new tech job', 'new tech jobs'))}</b> that closely match your skills: ${esc(parts.join(', '))}.`,
      `<b>Top new jobs</b><br>${top.map(esc).join('<br>')}`,
      `Open ${esc(APP_NAME)} and tap <b>Jobs</b> to view them.`,
    ]),
  };
}

/**
 * After a DAILY rebuild: email the user if jobs were added (once a day).
 * prev / next: the user's job list before / after the rebuild.
 */
async function newJobsAlert(uid, prev, next) {
  if (!prev?.items) return 0; // first list ever - the app shows it, no email
  const before = new Set(prev.items.map((o) => o.vacancyId));
  const added = (next?.items || []).filter((o) => !before.has(o.vacancyId) && o.closingDate >= today());
  if (!added.length) return 0;
  const ref = db().doc(`users/${uid}`);
  const last = (await ref.get()).get('lastNewJobsEmail');
  if (last === today()) return 0; // at most one a day
  await ref.set({ lastNewJobsEmail: today() }, { merge: true });
  try {
    const { email, first } = await userEmail(uid);
    // Settings -> Job emails off: in-app red dot only
    if (email && (await require('../account-routes').wantsEmail(uid))) await sendMail({ to: email, footer: true, ...newJobsEmail({ first, added }) });
  } catch (e) {
    console.warn(`[daily-alerts] new-jobs email to ${uid} failed:`, e.message);
  }
  return added.length;
}

// ---- 2. closing soon --------------------------------------------------------

/** The email for a job closing soon (exported for tests). */
function closingEmail({ first, job, days, done, total }) {
  const what = `${job.title} at ${job.employer}`;
  const when = days <= 1 ? 'tomorrow' : `in ${days} days`;
  const progress = total
    ? done === total
      ? 'All your courses are done. Make your tailored CV in the app and apply before it closes.'
      : `You have finished ${done} of ${plural(total, 'course', 'courses')}. Upload your proof of completion in the app as soon as you finish, then make your tailored CV and apply.`
    : 'Make your tailored CV in the app and apply before it closes.';
  const subject = `${what} closes ${when}. Are you on track?`;
  return {
    subject,
    text: `${first ? `Hi ${first},` : 'Hi,'}\n\nThe job you are working towards, ${what}, closes ${when}.\n\n${progress}\n\nOpen ${APP_NAME} and tap In progress.\n\n- The ${APP_NAME} team`,
    html: wrap(subject, [
      esc(first ? `Hi ${first},` : 'Hi,'),
      `The job you are working towards, <b>${esc(what)}</b>, closes <b>${esc(when)}</b>.`,
      esc(progress),
      `Open ${esc(APP_NAME)} and tap <b>In progress</b>.`,
    ]),
  };
}

/** Once per job on In progress: closes in 3 days or less -> email + notice. */
async function closingReminders() {
  const plans = (await db().collection('jobPlans').get()).docs
    .map((d) => ({ ref: d.ref, ...d.data() }))
    .filter((p) => p.uid && !p.closed && !p.closingReminderAt && !p.feedback && p.job?.closingDate); // already applied: no reminder
  let sent = 0;
  for (const p of plans) {
    const days = daysUntil(p.job.closingDate);
    if (days < 1 || days > REMIND_DAYS) continue;
    // still on their In progress?
    const user = await db().doc(`users/${p.uid}`).get();
    if (!(user.get('shortlist') || []).some((j) => j.vacancyId === p.vacancyId)) continue;
    const total = (p.need || []).length;
    const done = (p.need || []).filter((n) => p.certificates?.[n.key]?.status === 'accepted').length;
    await p.ref.set({ closingReminderAt: Date.now() }, { merge: true });
    await addNotice(p.uid, { type: 'closing_soon', vacancyId: p.vacancyId, title: p.job.title, employer: p.job.employer, days, done, total });
    try {
      const { email, first } = await userEmail(p.uid);
      if (email && (await require('../account-routes').wantsEmail(p.uid))) await sendMail({ to: email, footer: true, ...closingEmail({ first, job: p.job, days, done, total }) });
    } catch (e) {
      console.warn(`[daily-alerts] closing email to ${p.uid} failed:`, e.message);
    }
    sent++;
  }
  console.log(`[daily-alerts] ${sent} closing-soon reminders`);
  return sent;
}

/** Run after the daily scrape. */
async function runDailyAlerts() {
  const out = {};
  out.closingSoon = await closingReminders().catch((e) => ({ error: e.message }));
  out.dailyRefreshes = await queueDailyRefreshes().catch((e) => ({ error: e.message }));
  return out;
}

module.exports = { runDailyAlerts, newJobsAlert, closingReminders, queueDailyRefreshes, newJobsEmail, closingEmail };
