/**
 * End-to-end check of the auth server WITHOUT needing email:
 * plants known codes straight into Firestore, then runs
 * sign-up -> login -> forgot password -> login with new password -> delete.
 *
 *   node index.js            (in one terminal)
 *   node scripts/smoke-test.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const crypto = require('crypto');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

initializeApp({ credential: cert(require('../secrets/firebase-admin.json')) });
const db = getFirestore();
const BASE = 'http://localhost:' + (process.env.PORT || 4000);
const API_KEY = 'AIzaSyBA7foTJ6BpRlbGEkTqGEb53Kt2_kAplg0';
const email = `smoketest+${Date.now()}@example.com`;
const username = `smoke_${Date.now() % 1e6}`;

const hash = (p, c) => crypto.createHmac('sha256', process.env.OTP_SECRET).update(`${p}:${email}:${c}`).digest('hex');
const plant = (purpose, data = {}) =>
  db.doc(`otps/${purpose}:${email}`).set({ hash: hash(purpose, '123456'), expiresAt: Date.now() + 600000, attempts: 0, lastSentAt: 0, data });

async function call(path, body, token) {
  const r = await fetch(BASE + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: body && JSON.stringify(body),
  });
  return { status: r.status, ...(await r.json()) };
}
async function login(password) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  return r.json();
}
const check = (label, ok) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) process.exitCode = 1;
};

(async () => {
  check('username available', (await call(`/auth/username-available?username=${username}`)).available === true);
  check('bad username rejected', (await call('/auth/username-available?username=a')).valid === false);

  await plant('signup', { firstName: 'Smoke', lastName: 'Test', username });
  check('wrong code rejected', (await call('/auth/signup/verify', { email, code: '000000', password: 'password123' })).status === 400);
  check('sign-up verify', (await call('/auth/signup/verify', { email, code: '123456', password: 'password123' })).ok);
  check('username now taken', (await call(`/auth/username-available?username=${username}`)).available === false);
  check('login with password', !!(await login('password123')).idToken);

  await plant('reset');
  check('reset code check', (await call('/auth/reset/check', { email, code: '123456' })).ok);
  check('reset set new password', (await call('/auth/reset/verify', { email, code: '123456', newPassword: 'newpass456' })).ok);
  check('old password refused', !(await login('password123')).idToken);
  const session = await login('newpass456');
  check('login with new password', !!session.idToken);

  check('delete account', (await call('/auth/delete-account', {}, session.idToken)).ok);
  check('login after delete fails', !(await login('newpass456')).idToken);
  check('username freed', (await call(`/auth/username-available?username=${username}`)).available === true);
  process.exit();
})();
