/**
 * Backfill / rebuild the recruiter search index (candidate-index.js):
 *   node scripts/build-candidate-index.js
 * Builds a fingerprint + free local meaning code for everyone sharing their CV.
 * Safe to run again: unchanged people are skipped. No AI cost.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { initializeApp, cert } = require('firebase-admin/app');
initializeApp({ credential: cert(require('../secrets/firebase-admin.json')) });
const t = Date.now();
require('../candidate-index')
  .refreshAll(require('../recruiter-routes'), (tally) => console.log('index:', JSON.stringify(tally)))
  .then(() => { console.log(`done in ${Math.round((Date.now() - t) / 1000)}s`); process.exit(0); })
  .catch((e) => { console.error(e); process.exit(1); });
