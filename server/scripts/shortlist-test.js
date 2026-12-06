/**
 * Shortlist flow test (needs the server running: node index.js).
 * Creates a throw-away user with a one-job feed built from a REAL active
 * vacancy, then: shortlist -> job + its skills appear (GET /goal) ->
 * shortlist again is idempotent -> ATS plan (GET /plan) -> certificate
 * upload: unrelated course rejected, someone else's name rejected, a real
 * one accepted (skill done, counted on the ATS meter) -> remove -> job,
 * its skills and its plan are gone.
 * Deletes the test user and data at the end.
 *   node scripts/shortlist-test.js [baseUrl]
 */
require('../netfix'); // slow-connection fix - must be first
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ credential: cert(require('../secrets/firebase-admin.json')) });
const API_KEY = require('fs').readFileSync(require('path').join(__dirname, '../../src/config.js'), 'utf8').match(/apiKey: '([^']+)'/)[1];
const BASE = process.argv[2] || 'http://localhost:' + (process.env.PORT || 4000); // or pass the cloud URL
const db = getFirestore();
let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${extra}`); if (!ok) fails++; };

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  const v = (await db.collection('vacancies').where('status', '==', 'active').get()).docs.map((d) => d.data()).find((x) => x.closingDate >= today);
  if (!v) throw new Error('no active vacancy in this project');
  const user = await getAuth().createUser({ email: `shortlist-test-${Date.now()}@example.com`, password: 'Test-12345!', displayName: 'Thandiwe Mokoena' });
  const uid = user.uid;
  try {
    const token = await getAuth().createCustomToken(uid);
    const idToken = (await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, returnSecureToken: true }) })).json()).idToken;
    const call = async (path, method = 'GET', body = {}) => { const r = await fetch(BASE + path, { method, headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
    const cert = (text) => ({ skill: 'sql-basics', fileName: 'certificate.txt', mimeType: 'text/plain', data: Buffer.from(text).toString('base64') });
    const item = {
      rank: 1, vacancyId: v.vacancyId, vacancyVersion: v.version, title: v.title, employer: v.employer || 'Employer', location: v.location || null, workMode: v.workMode || null,
      closingDate: v.closingDate, learningDeadline: v.closingDate, label: 'One skill away', missingCount: 1, effort: { low: 8, expected: 12, high: 20 },
      toLearn: [{ name: 'SQL basics', hours: 12, forRequirement: 'SQL', breakdown: [], resources: [{ title: 'Course', provider: 'Free', url: 'https://example.com', cost: 'free' }] }],
      existing: [], prerequisites: [], applyUrl: v.applyUrl || v.advertUrl || 'https://example.com',
    };
    await db.doc(`opportunities/${uid}`).set({ items: [item], generatedAt: Date.now(), baselineVersion: 0, dbVersion: 0 });

    let r = await call(`/opportunities/${v.vacancyId}/shortlist`, 'POST');
    check('shortlist a job', r.status === 200, `status ${r.status} ${r.body.error || ''}`);
    check('job is on the shortlist', r.body.shortlist?.length === 1 && r.body.shortlist[0].vacancyId === v.vacancyId);
    check('its skill is counting down', r.body.chasing?.some((c) => c.vacancyId === v.vacancyId && c.name === 'SQL basics'));
    r = await call(`/opportunities/${v.vacancyId}/shortlist`, 'POST');
    check('shortlisting twice adds nothing twice', r.body.shortlist?.length === 1 && r.body.chasing?.length === 1);
    r = await call('/goal');
    check('GET /goal returns the shortlist', r.body.shortlist?.length === 1 && !!r.body.shortlist[0].applyUrl);
    r = await call(`/plan/${v.vacancyId}`);
    check('ATS plan opens', r.status === 200 && r.body.plan?.need?.length === 1, `status ${r.status} ${r.body.error || ''}`);
    check('plan shows the skill as needed', r.body.plan?.need?.[0]?.status === 'needed' && r.body.plan.need[0].resources.length === 1);
    const skillKey = r.body.plan?.need?.[0]?.key;
    check('skill key is sql-basics', skillKey === 'sql-basics', skillKey);
    r = await call(`/plan/${v.vacancyId}/certificate`, 'POST', cert(['CERTIFICATE OF COMPLETION', 'This certifies that Thandiwe Mokoena has successfully completed the course', 'Basic Home Cooking and Baking', 'Culinary Online Academy, 2 December 2026'].join('\n')));
    check('unrelated course is rejected', r.status === 200 && r.body.accepted === false, r.body.reason || r.body.error);
    r = await call(`/plan/${v.vacancyId}/certificate`, 'POST', cert(['CERTIFICATE OF COMPLETION', 'This certifies that John Peterson has successfully completed', 'SQL for Beginners: Querying Databases', 'freeCodeCamp, 1 December 2026'].join('\n')));
    check("someone else's certificate is rejected", r.status === 200 && r.body.accepted === false, r.body.reason || r.body.error);
    r = await call(`/plan/${v.vacancyId}/certificate`, 'POST', cert(['CERTIFICATE OF COMPLETION', 'This certifies that Thandiwe Mokoena has successfully completed', 'SQL for Beginners: Querying Databases', 'freeCodeCamp, 3 December 2026'].join('\n')));
    check('real certificate is accepted', r.status === 200 && r.body.accepted === true, r.body.reason || r.body.error || '');
    check('skill now certified on the ATS meter', r.body.plan?.need?.[0]?.status === 'certified' && r.body.plan.ats.met === r.body.plan.ats.total, JSON.stringify(r.body.plan?.ats));
    r = await call('/goal');
    check('its countdown item is finished', !r.body.chasing?.some((c) => c.vacancyId === v.vacancyId));
    r = await call(`/opportunities/${v.vacancyId}/shortlist`, 'DELETE');
    check('remove from shortlist', r.status === 200 && r.body.shortlist?.length === 0);
    check('its unfinished skill is removed too', r.body.chasing?.length === 0);
    r = await call(`/plan/${v.vacancyId}`);
    check('its plan is removed', r.status === 404);
  } finally {
    await Promise.all([getAuth().deleteUser(uid), db.doc(`users/${uid}`).delete(), db.doc(`opportunities/${uid}`).delete(), db.recursiveDelete(db.doc(`learningPlans/${uid}_x`)).catch(() => {})]);
    const plans = await db.collection('learningPlans').where('userId', '==', uid).get();
    const files = await db.collection('certificateFiles').where('uid', '==', uid).get();
    await Promise.all([...plans.docs, ...files.docs].map((d) => d.ref.delete()));
    await db.doc(`jobPlans/${uid}_${v.vacancyId}`).delete();
  }
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
