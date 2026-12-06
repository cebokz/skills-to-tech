/**
 * Read-only: copy today's ACTIVE job adverts (public adverts, no personal data)
 * to a local file, so the persona test runs offline against the same pool
 * the app uses. Writes nothing to Firestore.
 *
 *   node scripts/persona-test/snapshot-vacancies.js
 */
const path = require('path');
require('../../netfix');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });
const fs = require('fs');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp({ credential: cert(require('../../secrets/firebase-admin.json')) });

(async () => {
  const snap = await getFirestore().collection('vacancies').where('status', '==', 'active').get();
  const vacancies = snap.docs.map((d) => {
    const v = d.data();
    return {
      vacancyId: v.vacancyId,
      version: v.version || 1,
      title: v.title,
      employer: v.employer,
      industry: v.industry,
      occupation: v.occupation,
      location: v.location,
      workMode: v.workMode,
      employmentType: v.employmentType,
      responsibilities: v.responsibilities || [],
      requirements: v.requirements || [],
      salaryText: v.salaryText || '',
      closingDate: v.closingDate,
      advertUrl: v.advertUrl,
      applyUrl: v.applyUrl,
    };
  });
  const out = path.join(__dirname, 'data', 'vacancies.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), vacancies }, null, 1));
  const occ = {};
  vacancies.forEach((v) => (occ[v.occupation] = (occ[v.occupation] || 0) + 1));
  console.log(`${vacancies.length} active vacancies saved`);
  console.log(Object.entries(occ).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n}  ${k}`).join('\n'));
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
