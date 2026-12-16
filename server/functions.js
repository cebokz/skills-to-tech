/**
 * Cloud entry point (Firebase Cloud Functions, 2nd gen) - deployed with:
 *   firebase deploy --only functions:skillstotech     (from expo-app/)
 *
 *   s2tApi              the whole HTTP API (same Express app as local dev)
 *   s2tDailyScrape      the central vacancy scraper, every day 03:00
 *                       Africa/Johannesburg (spec §7) - schedule here or via
 *                       SCRAPE_SCHEDULE in server/.env
 *   s2tVoucherScan      free exam vouchers from official websites, Monday and Thursday
 *                       04:30 Africa/Johannesburg (vouchers/run.js -> vouchers/latest)
 *   s2tOpportunityJob   builds a user's "Your next move" list when the app
 *                       queues a refresh (opportunityJobs/{uid} -> queued)
 *
 * Names are prefixed "s2t" so they never clash with other functions in the
 * same Firebase project (e.g. JobSprint's "api").
 * Credentials: the functions' built-in service account (no key file uploaded).
 */
require('./netfix'); // slow-connection fix - must be first
const { onRequest } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onDocumentWritten } = require('firebase-functions/v2/firestore');
// Heavy modules (PDF/OCR/image libraries, the app) load on first use, not at
// deploy/cold-start time - keeps deploys under Google's 10s load limit.
let appCache;
const getApp = () => (appCache ||= require('./index').app);
// On a real server (not while the CLI lists the functions), load the app in
// the background as soon as the instance starts, so the first request
// doesn't pay for it.
if (process.env.K_SERVICE && !process.env.FUNCTIONS_CONTROL_API)
  setTimeout(() => {
    getApp();
    // recruiter shortlist funnel: load the free meaning model + the index now, not on a recruiter's first search
    if (process.env.K_SERVICE === 's2tapi') {
      require('./engine/embed').warm().catch(() => {});
      require('./candidate-index').pull().catch(() => {});
    }
  }, 0);

const REGION = 'us-central1'; // same region as the Firestore database (nam5)

// minInstances 1: one server is always warm, so nobody waits for a cold
// start (several seconds) - owner 2026-12-05 "latency is a serious issue".
// Costs a small monthly fee for the idle instance; set 0 to save it.
// 2GiB (owner 2026-12-16 "get more computer if we need it"): a scanned PDF CV ran out of memory at 1GiB and crashed the server.
exports.s2tApi = onRequest({ region: REGION, timeoutSeconds: 540, memory: '2GiB', concurrency: 20, minInstances: 1 }, (req, res) => getApp()(req, res));

exports.s2tDailyScrape = onSchedule(
  { schedule: process.env.SCRAPE_SCHEDULE || '0 0,6,13,19 * * *', timeZone: 'Africa/Johannesburg', region: REGION, timeoutSeconds: 1800, memory: '1GiB' },
  async () => {
    getApp(); // initialises Firebase Admin
    // 24 of the 30 minutes for scraping; the rest for closed-job checks + daily alerts.
    // 4 runs a day at 00:00, 06:00, 13:00, 19:00 SAST - all in DeepSeek's half-price hours (peak is
    // 03:00-06:00 and 08:00-12:00 SAST on weekdays; owner 2026-12-16 "maximum jobs", "dirt cheap"). One
    // nightly run only got through ~160 of ~440 adverts. Emails stay once a day (daily-alerts.js).
    // Low balance: don't scrape at all (the app keeps working; CV reading needs the credit more).
    const MIN_BALANCE = Number(process.env.AI_MIN_BALANCE_USD) || 5;
    const bal = await fetch('https://api.deepseek.com/user/balance', { headers: { Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}` } })
      .then((r) => r.json())
      .then((d) => Number(d.balance_infos?.find((b) => b.currency === 'USD')?.total_balance))
      .catch(() => NaN);
    if (bal < MIN_BALANCE) return console.warn(`[scrape] skipped: AI balance $${bal} is below $${MIN_BALANCE} - top up DeepSeek`);
    await require('./vacancy/run').runScrape({ timeBudgetMs: 24 * 60e3, maxDetailsPerSource: 600 });
  }
);

exports.s2tVoucherScan = onSchedule({ schedule: '30 4 * * 1,4', timeZone: 'Africa/Johannesburg', region: REGION, timeoutSeconds: 900, memory: '512MiB' }, async () => {
  const { getFirestore } = require('firebase-admin/firestore');
  getApp(); // initialises firebase-admin
  const ref = getFirestore().doc('vouchers/latest');
  const result = await require('./vouchers/run').runVoucherScan({ previous: (await ref.get()).data() });
  await ref.set(result);
});

exports.s2tOpportunityJob = onDocumentWritten({ document: 'opportunityJobs/{uid}', region: REGION, timeoutSeconds: 540, memory: '1GiB' }, async (event) => {
  const after = event.data?.after?.data();
  if (after?.state !== 'queued') return;
  getApp();
  await require('./opportunity/generate').runRefresh(event.params.uid);
});

// Recruiter shortlist funnel: keep each person's search fingerprint fresh
// (candidate-index.js). Re-embeds only when the fingerprint text changed, so
// most writes cost a few reads and nothing else.
// 300s: a cold instance first downloads + loads the free meaning model (~23 MB)
const indexOpts = { region: REGION, timeoutSeconds: 300, memory: '1GiB' };
const reindex = async (uid) => {
  if (!uid) return;
  getApp();
  await require('./candidate-index').refreshUser(uid, require('./recruiter-routes'));
};
exports.s2tIndexUser = onDocumentWritten({ document: 'users/{uid}', ...indexOpts }, (e) => reindex(e.params.uid));
exports.s2tIndexCv = onDocumentWritten({ document: 'cvs/{uid}', ...indexOpts }, (e) => reindex(e.params.uid));
exports.s2tIndexBaseline = onDocumentWritten({ document: 'baselines/{uid}', ...indexOpts }, (e) => reindex(e.params.uid));
exports.s2tIndexPlan = onDocumentWritten({ document: 'jobPlans/{id}', ...indexOpts }, (e) => reindex((e.data?.after?.data() || e.data?.before?.data())?.uid));
