/**
 * Sends a CV exactly the way the phone app does (POST /cv/upload-b64 with JSON
 * { fileName, mimeType, data: base64 }), waits for the
 * baseline, then cleans up.   node scripts/raw-upload-test.js   (server running)
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const KEY = require('../secrets/firebase-admin.json');
initializeApp({ credential: cert(KEY), storageBucket: `${KEY.project_id}.firebasestorage.app` });

const BASE = 'http://192.168.0.141:' + (process.env.PORT || 4000); // same address the phone uses
const API_KEY = 'AIzaSyBA7foTJ6BpRlbGEkTqGEb53Kt2_kAplg0';
const CV = `Sipho Ndlovu
Durban, South Africa
Experience
Warehouse Supervisor, Takealot, Durban, 2019 - Present
Supervised a team of 8 pickers and packers.
Checked incoming stock against delivery notes.
Trained new staff on the barcode scanners.
Education
Matric, 2014`;

(async () => {
  const user = await getAuth().createUser({ email: `raw+${Date.now()}@example.com`, password: 'password123', displayName: 'Sipho Ndlovu' });
  let ok = true;
  try {
    const { idToken } = await (
      await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: await getAuth().createCustomToken(user.uid), returnSecureToken: true }),
      })
    ).json();
    const auth = { Authorization: 'Bearer ' + idToken };
    const r = await fetch(`${BASE}/cv/upload-b64`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: 'Sipho CV.txt', mimeType: 'text/plain', data: Buffer.from(CV).toString('base64') }),
    });
    const up = await r.json();
    console.log(`upload-b64 -> ${r.status}`, up.job?.state || up.error);
    ok = r.status === 202;
    let job;
    for (let i = 0; ok && i < 60; i++) {
      await new Promise((res) => setTimeout(res, 2000));
      job = (await (await fetch(`${BASE}/cv/status`, { headers: auth })).json()).job;
      if (job.state !== 'processing') break;
    }
    const base = (await (await fetch(`${BASE}/baseline`, { headers: auth })).json()).baseline;
    console.log(`job: ${job?.state} | file: ${job?.fileName} | skills: ${base?.skills.map((s) => s.name).join(', ')}`);
    ok = ok && job?.state === 'done' && job.fileName === 'Sipho CV.txt' && base?.skills.length > 0;
  } finally {
    await require('../engine/store').wipeCv(user.uid).catch(() => {});
    await getAuth().deleteUser(user.uid);
  }
  console.log(ok ? 'PASS  raw upload works end to end' : 'FAIL');
  process.exit(ok ? 0 : 1);
})();
