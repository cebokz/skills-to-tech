/**
 * One-off Firebase project setup, run with:  node scripts/firebase-setup.js
 *
 * Uses the admin service-account key (secrets/firebase-admin.json) to:
 *   1. Find (or create) a Web app in the Firebase project and print its
 *      public config (apiKey, authDomain, ...) - the Expo app needs this.
 *   2. Turn on the Email/Password sign-in provider in Firebase Auth.
 *
 * Safe to run more than once.
 */
const path = require('path');
const { cert } = require('firebase-admin/app');

const key = require(path.join(__dirname, '..', 'secrets', 'firebase-admin.json'));
const PROJECT = key.project_id;

async function api(token, method, url, body) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${text}`);
  return text ? JSON.parse(text) : {};
}

(async () => {
  const { access_token: token } = await cert(key).getAccessToken();
  const fb = `https://firebase.googleapis.com/v1beta1/projects/${PROJECT}`;

  // 1. Web app config
  let { apps = [] } = await api(token, 'GET', `${fb}/webApps`);
  if (!apps.length) {
    console.log('No web app yet - creating one...');
    let op = await api(token, 'POST', `${fb}/webApps`, { displayName: 'Expo app' });
    while (!op.done) {
      await new Promise((r) => setTimeout(r, 2000));
      op = await api(token, 'GET', `https://firebase.googleapis.com/v1beta1/${op.name}`);
    }
    ({ apps = [] } = await api(token, 'GET', `${fb}/webApps`));
  }
  const config = await api(token, 'GET', `${fb}/webApps/${apps[0].appId}/config`);
  console.log('WEB_CONFIG ' + JSON.stringify(config));

  // 2. Enable Email/Password sign-in
  const idt = `https://identitytoolkit.googleapis.com/admin/v2/projects/${PROJECT}/config`;
  await api(token, 'PATCH', `${idt}?updateMask=signIn.email.enabled,signIn.email.passwordRequired`, {
    signIn: { email: { enabled: true, passwordRequired: true } },
  });
  console.log('Email/Password sign-in: enabled');

  // 3. Lock Firestore: the app never talks to it directly, only the server
  //    (admin key, which ignores rules). So deny all client access.
  const rules = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} { allow read, write: if false; }
  }
}`;
  const fr = `https://firebaserules.googleapis.com/v1/projects/${PROJECT}`;
  const ruleset = await api(token, 'POST', `${fr}/rulesets`, {
    source: { files: [{ name: 'firestore.rules', content: rules }] },
  });
  const release = `projects/${PROJECT}/releases/cloud.firestore`;
  try {
    await api(token, 'PATCH', `${fr}/releases/cloud.firestore`, {
      release: { name: release, rulesetName: ruleset.name },
    });
  } catch {
    await api(token, 'POST', `${fr}/releases`, { name: release, rulesetName: ruleset.name });
  }
  console.log('Firestore rules: locked (server-only access)');
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});

