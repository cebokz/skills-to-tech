/**
 * Tests the Goal tab rules through the running server:
 * set goal, chase skills, "Completed course" -> baseline, unfinished past the
 * closing date -> dropped with no record, validation.   node scripts/goal-test.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const KEY = require('../secrets/firebase-admin.json');
initializeApp({ credential: cert(KEY), storageBucket: `${KEY.project_id}.firebasestorage.app` });
const store = require('../engine/store');

const BASE = 'http://192.168.0.141:' + (process.env.PORT || 4000);
const API_KEY = 'AIzaSyBA7foTJ6BpRlbGEkTqGEb53Kt2_kAplg0';
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
let fails = 0;
const check = (l, ok, x = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${l}${x ? '  ' + x : ''}`);
  if (!ok) fails++;
};

(async () => {
  const user = await getAuth().createUser({ email: `goaltest+${Date.now()}@example.com`, password: 'password123' });
  const db = getFirestore();
  try {
    const { idToken } = await (
      await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: await getAuth().createCustomToken(user.uid), returnSecureToken: true }),
      })
    ).json();
    const call = async (method, path, body) => {
      const r = await fetch(BASE + path, { method, headers: { Authorization: 'Bearer ' + idToken, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
      return { status: r.status, ...(await r.json()) };
    };
    // A baseline to receive completed skills
    await store.createVersion(user.uid, { skills: [], stats: {}, engine: {}, document: { fileName: 'test' } });

    check('starts empty', (await call('GET', '/goal')).chasing.length === 0);
    check('set goal: tech skills', (await call('PUT', '/goal', { type: 'skills' })).goal.type === 'skills');
    check('past closing date refused', (await call('POST', '/goal/skills', { name: 'SQL', dueDate: day(-1) })).status === 400);
    await call('POST', '/goal/skills', { name: 'Python basics', dueDate: day(60) });
    const r = await call('POST', '/goal/skills', { name: 'Excel formulas', dueDate: day(14) });
    check('chasing sorted by closing date', r.chasing.map((c) => c.name).join(',') === 'Excel formulas,Python basics');
    check('duplicate refused', (await call('POST', '/goal/skills', { name: 'python BASICS', dueDate: day(30) })).status === 409);

    const excel = r.chasing.find((c) => c.name === 'Excel formulas');
    const done = await call('POST', `/goal/skills/${excel.id}/complete`);
    check('completed course leaves the list', !done.chasing.some((c) => c.id === excel.id) && done.achieved?.addedToBaseline === true);
    const base = (await call('GET', '/baseline')).baseline;
    const added = base.skills.find((s) => s.name === 'Excel formulas');
    check('...and joins the baseline as user-reported, not validated', added?.attributionStatus === 'User reported' && added.validationStatus === 'Not assessed');

    // Plant an unfinished skill whose closing date has passed -> must vanish
    const snap = await db.doc(`users/${user.uid}`).get();
    await db.doc(`users/${user.uid}`).set({ chasing: [...snap.get('chasing'), { id: 'old', name: 'Java', dueDate: day(-2), startedAt: Date.now() - 30 * 86400000 }] }, { merge: true });
    const after = await call('GET', '/goal');
    const stored = (await db.doc(`users/${user.uid}`).get()).get('chasing');
    check('unfinished past closing date dropped - no record kept', !after.chasing.some((c) => c.id === 'old') && !stored.some((c) => c.id === 'old'));

    const py = after.chasing.find((c) => c.name === 'Python basics');
    check('stop chasing', (await call('DELETE', `/goal/skills/${py.id}`)).chasing.length === 0);
  } finally {
    await store.wipeCv(user.uid).catch(() => {});
    await db.doc(`users/${user.uid}`).delete();
    await getAuth().deleteUser(user.uid);
  }
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
