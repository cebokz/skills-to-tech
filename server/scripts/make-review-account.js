/**
 * Makes (or refreshes) the App Review demo account, so Apple's / Google's
 * reviewer logs in to a full app: a CV read, skills found, a job feed.
 *
 *   node scripts/make-review-account.js            (password stays the same if set)
 *   node scripts/make-review-account.js --new-password
 *   node scripts/make-review-account.js "--password=<your choice>"
 *
 * Email = REVIEW_EMAIL in server/.env. Proof uploads are relaxed for this
 * account only (plan-routes.js), because a reviewer can't finish a course.
 * Prints the login to paste into App Store Connect -> App Review Information.
 * The CV is a made-up person; uses real AI calls (~1-3 minutes).
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const crypto = require('crypto');
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const KEY = require('../secrets/firebase-admin.json');
initializeApp({ credential: cert(KEY), storageBucket: process.env.FIREBASE_BUCKET || `${KEY.project_id}.firebasestorage.app` });
const db = getFirestore();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const EMAIL = String(process.env.REVIEW_EMAIL || '').trim().toLowerCase();
const USERNAME = 'appreview';
const CV = `Alex Reviewer
Johannesburg, South Africa | alex.reviewer@example.com | +27 11 000 0000

Professional Summary
Detail-oriented administrator moving into data and IT support. Five years of office administration, reporting in Excel and helping colleagues with computer problems.

Work Experience
Office Administrator - Example Logistics (Pty) Ltd, Johannesburg | Jan 2021 - Present
- Built weekly sales and stock reports in Microsoft Excel (pivot tables, VLOOKUP, charts) for 3 managers.
- First point of contact for IT problems for 25 staff: password resets, printers, email set-up, Microsoft 365.
- Kept customer records in a CRM and cleaned duplicate data each month.

Administrative Assistant - Example Retail Group, Johannesburg | Mar 2019 - Dec 2020
- Captured invoices and supplier data accurately; reconciled monthly statements.
- Wrote simple process guides for new staff.

Education
National Senior Certificate - Example High School, Johannesburg | 2018
Certificate in End User Computing (NQF 3) - Example College | 2019

Skills
Microsoft Excel, Microsoft 365, Data entry, Reporting, Customer service, Troubleshooting, Communication

Languages
English, isiZulu
`;

async function main() {
  if (!EMAIL) throw new Error('Set REVIEW_EMAIL in server/.env first.');
  const auth = getAuth();
  let user = await auth.getUserByEmail(EMAIL).catch(() => null);
  let password = null;
  // --password=<your choice>: set exactly this password (never stored in a file)
  const chosen = (process.argv.find((a) => a.startsWith('--password=')) || '').slice('--password='.length);
  if (chosen) {
    if (chosen.length < 8) throw new Error('Password must be at least 8 characters.');
    password = chosen;
  } else if (!user || process.argv.includes('--new-password')) {
    // easy to type for a reviewer, still strong: Review-xxxx-xxxx-26
    password = `Review-${crypto.randomBytes(2).toString('hex')}-${crypto.randomBytes(2).toString('hex')}-26`;
  }
  if (!user) user = await auth.createUser({ email: EMAIL, password, displayName: 'Alex Reviewer', emailVerified: true });
  else if (password) await auth.updateUser(user.uid, { password });
  const uid = user.uid;

  const at = Date.now();
  await db.doc(`usernames/${USERNAME}`).set({ uid });
  await db.doc(`users/${uid}`).set(
    {
      firstName: 'Alex',
      lastName: 'Reviewer',
      username: USERNAME,
      email: EMAIL,
      createdAt: FieldValue.serverTimestamp(),
      termsAcceptedAt: at,
      termsVersion: '2026-12-05',
      aiConsentAt: at,
      shareWithEmployers: false,
      shareConsentAt: null,
      emailAlerts: false, // don't email the review inbox every day
    },
    { merge: true }
  );
  console.log('account ready:', uid);

  // the CV -> profile, skills, then the job feed (pipeline starts it)
  const store = require('../engine/store');
  const { processCv } = require('../engine/pipeline');
  if (!(await store.getProfile(uid))) {
    console.log('reading the CV (AI)...');
    await processCv(uid, { buffer: Buffer.from(CV, 'utf8'), fileName: 'Alex-Reviewer-CV.txt', mimeType: 'text/plain' });
    const job = await store.getJob(uid);
    if (job?.state === 'failed') throw new Error(`CV failed: ${job.error}`);
  } else console.log('CV already there');

  console.log('waiting for the job feed...');
  for (let i = 0; i < 72; i++) {
    const job = (await db.doc(`opportunityJobs/${uid}`).get()).data() || {};
    if (job.state === 'done' || job.state === 'failed') {
      const items = (await db.doc(`opportunities/${uid}`).get()).get('items') || [];
      console.log(job.state === 'done' ? `job feed: ${items.length} jobs` : `job feed failed: ${job.error}`);
      break;
    }
    if (i === 71) console.log('job feed still building - it shows in the app when ready');
    await wait(5000);
  }

  console.log('\n=== App Store Connect -> App Review Information ===');
  console.log(`User name: ${EMAIL}`);
  console.log(`Password:  ${password || '(unchanged - run with --new-password to set a new one)'}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
