/**
 * Cloud entry point (Firebase Cloud Functions, 2nd gen) - deployed with:
 *   firebase deploy --only functions:skillstotech     (from expo-app/)
 *
 *   s2tApi              the whole HTTP API (same Express app as local dev)
 *   s2tDailyScrape      the central vacancy scraper, every day 03:00
 *                       Africa/Johannesburg (spec §7) - schedule here or via
 *                       SCRAPE_SCHEDULE in server/.env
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
if (process.env.K_SERVICE && !process.env.FUNCTIONS_CONTROL_API) setTimeout(() => getApp(), 0);

const REGION = 'us-central1'; // same region as the Firestore database (nam5)

// minInstances 1: one server is always warm, so nobody waits for a cold
// start (several seconds) - owner 2026-12-05 "latency is a serious issue".
// Costs a small monthly fee for the idle instance; set 0 to save it.
exports.s2tApi = onRequest({ region: REGION, timeoutSeconds: 540, memory: '1GiB', concurrency: 20, minInstances: 1 }, (req, res) => getApp()(req, res));

exports.s2tDailyScrape = onSchedule(
  { schedule: process.env.SCRAPE_SCHEDULE || '0 3 * * *', timeZone: 'Africa/Johannesburg', region: REGION, timeoutSeconds: 1800, memory: '1GiB' },
  async () => {
    getApp(); // initialises Firebase Admin
    // 24 of the 30 minutes for scraping; the rest for closed-job checks + daily alerts
    await require('./vacancy/run').runScrape({ timeBudgetMs: 24 * 60e3 });
  }
);

exports.s2tOpportunityJob = onDocumentWritten({ document: 'opportunityJobs/{uid}', region: REGION, timeoutSeconds: 540, memory: '1GiB' }, async (event) => {
  const after = event.data?.after?.data();
  if (after?.state !== 'queued') return;
  getApp();
  await require('./opportunity/generate').runRefresh(event.params.uid);
});
