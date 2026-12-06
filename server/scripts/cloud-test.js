/**
 * End-to-end test against the DEPLOYED cloud API, the way the phone uses it:
 * CV upload -> baseline -> learning prefs -> "Your next move" (cloud worker)
 * -> detail -> Start learning -> In progress. Cleans up afterwards.
 *   node scripts/cloud-test.js [baseUrl]
 */
require('../netfix'); // slow-connection fix - must be first
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const KEY = require('../secrets/firebase-admin.json');
initializeApp({ credential: cert(KEY), storageBucket: `${KEY.project_id}.firebasestorage.app` });
process.env.FIREBASE_BUCKET = `${KEY.project_id}.firebasestorage.app`;

const BASE = process.argv[2] || 'https://us-central1-eduapp-5aa3d.cloudfunctions.net/s2tApi';
const API_KEY = 'AIzaSyBA7foTJ6BpRlbGEkTqGEb53Kt2_kAplg0';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (l, ok, x = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${x ? '  ' + x : ''}`);
  if (!ok) fails++;
};

const CV = `Thabo Mokoena
Pretoria, Gauteng
Experience
Management Accountant, Tiger Brands, Pretoria, 2018 - Present
Prepared monthly management accounts and variance reports.
Performed balance sheet reconciliations.
Built Excel dashboards with pivot tables to track costs.
Automated the monthly cost report with Excel macros.
Junior Accountant, Deloitte, Johannesburg, 2015 - 2018
Audited financial statements and tested internal controls.
Education
BCom Accounting, University of Pretoria, 2014
Skills
Microsoft Excel, SAP, Pastel`;

(async () => {
  const user = await getAuth().createUser({ email: `cloud+${Date.now()}@example.com`, password: 'password123', displayName: 'Thabo Mokoena' });
  const db = getFirestore();
  try {
    const { idToken } = await (
      await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: await getAuth().createCustomToken(user.uid), returnSecureToken: true }),
      })
    ).json();
    const call = async (method, path, body, timeout = 300000) => {
      const r = await fetch(BASE + path, { method, headers: { Authorization: 'Bearer ' + idToken, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
      return { status: r.status, ...(await r.json().catch(() => ({}))) };
    };

    let t0 = Date.now();
    const up = await call('POST', '/cv/upload-b64', { fileName: 'Thabo CV.txt', mimeType: 'text/plain', data: Buffer.from(CV).toString('base64') });
    check('cloud: CV upload + reading', up.status === 202 && up.job?.state === 'done', `${Math.round((Date.now() - t0) / 1000)}s ${up.job?.state || up.error || ''}`);
    const base = (await call('GET', '/baseline')).baseline;
    check('cloud: baseline created', base?.skills?.length > 0, `${base?.skills?.length} skills`);

    t0 = Date.now();
    const pr = await call('PUT', '/opportunities/prefs', { studyHoursPerWeek: 10, hasComputer: true });
    check('cloud: learning prefs saved + refresh queued', pr.prefs?.studyHoursPerWeek === 10 && pr.job?.state === 'queued');
    let feed;
    for (let i = 0; i < 100; i++) {
      await wait(5000);
      const r = await call('GET', '/opportunities');
      if (r.job?.state === 'done' || r.job?.state === 'failed') {
        feed = r;
        break;
      }
    }
    check('cloud: worker built "Your next move"', feed?.job?.state === 'done', `${Math.round((Date.now() - t0) / 1000)}s ${feed?.job?.error || ''}`);
    const items = feed?.feed?.items || [];
    console.log(`      considered: ${JSON.stringify(feed?.feed?.considered)}`);
    items.slice(0, 5).forEach((o) => console.log(`      #${o.rank} ${o.title} - ${o.employer} | ${o.label} | ${o.daysRemaining}d | learn: ${o.toLearn.join(', ') || '-'} ~${o.effort.expected}h`));
    check('cloud: ranked opportunities returned', items.length > 0, `${items.length} jobs`);

    const learnable = items.find((o) => o.toLearn.length);
    if (learnable) {
      const d = await call('GET', `/opportunities/${learnable.vacancyId}`);
      check('cloud: detail screen data', !!d.opportunity?.existing && d.opportunity.open === true);
      const s = await call('POST', `/opportunities/${learnable.vacancyId}/start`, {});
      check('cloud: Start learning -> In progress', s.added > 0 && s.chasing.some((c) => c.vacancyId === learnable.vacancyId && c.resources?.length), `${s.added} skills`);
      const plan = await db.doc(`learningPlans/${user.uid}_${learnable.vacancyId}`).get();
      check('cloud: structured learning plan saved', plan.exists);
    }
  } finally {
    // same clean-up as Delete account
    await require('../engine/store').wipeCv(user.uid).catch(() => {});
    const m = await db.collection(`opportunities/${user.uid}/matches`).get();
    await Promise.all(m.docs.map((d) => d.ref.delete()));
    const plans = await db.collection('learningPlans').where('userId', '==', user.uid).get();
    await Promise.all(plans.docs.map((d) => d.ref.delete()));
    await Promise.all([`opportunities/${user.uid}`, `opportunityJobs/${user.uid}`, `users/${user.uid}`].map((p) => db.doc(p).delete()));
    await getAuth().deleteUser(user.uid);
  }
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
