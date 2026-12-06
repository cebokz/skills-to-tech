/**
 * End-to-end Agent 2 demo on REAL vacancies (Vacancy Bucket) with a
 * throw-away test user: CV -> baseline -> "Your next move" Top list.
 * Prints the ranked result, then deletes the test user and their data.
 *   node scripts/opportunity-demo.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const KEY = require('../secrets/firebase-admin.json');
initializeApp({ credential: cert(KEY), storageBucket: `${KEY.project_id}.firebasestorage.app` });
process.env.FIREBASE_BUCKET = `${KEY.project_id}.firebasestorage.app`;

const { processCv } = require('../engine/pipeline');
const { generateOpportunities } = require('../opportunity/generate');
const store = require('../engine/store');

const CV = `Nomvula Dlamini
Johannesburg, Gauteng
Profile
Chartered accountant with 9 years in financial reporting and management accounting.
Experience
Senior Financial Accountant, Bidvest Group, Johannesburg, Feb 2019 - Present
Prepared monthly management accounts and IFRS financial statements for 6 business units.
Performed balance sheet and bank reconciliations.
Built Excel models with pivot tables and VLOOKUP to analyse variances.
Led a team of 3 junior accountants and reviewed their journals.
Automated a manual month-end checklist, saving two days per month.
Accountant, PwC South Africa, Johannesburg, Jan 2016 - Jan 2019
Audited financial statements of retail and manufacturing clients.
Tested internal controls and documented audit findings.
Education
BCom Accounting, University of Johannesburg, 2015
Certifications
SAICA Chartered Accountant (CA(SA)), 2019
Skills
Microsoft Excel, Pastel, SAP (finance module)`;

(async () => {
  const user = await getAuth().createUser({ email: `demo+${Date.now()}@example.com`, password: 'password123', displayName: 'Nomvula Dlamini' });
  const db = getFirestore();
  try {
    let t0 = Date.now();
    await processCv(user.uid, { buffer: Buffer.from(CV), fileName: 'Nomvula CV.txt', mimeType: 'text/plain' });
    const base = await store.getBaseline(user.uid);
    console.log(`CV -> baseline: ${base.skills.length} skills in ${Math.round((Date.now() - t0) / 1000)}s`);
    await db.doc(`users/${user.uid}`).set({ learningPrefs: { studyHoursPerWeek: 10, hasComputer: true } }, { merge: true });

    t0 = Date.now();
    const r = await generateOpportunities(user.uid, { onStep: (s) => console.log('  ...', s) });
    console.log(`\nGenerated in ${Math.round((Date.now() - t0) / 1000)}s`);
    console.log('Directions:', r.directions.map((d) => d.name).join(', '));
    console.log('Considered:', JSON.stringify(r.considered));
    for (const o of r.items.slice(0, 10)) {
      console.log(`\n#${o.rank} ${o.title} - ${o.employer} (${o.location.city}) | ${o.label} | closes ${o.closingDate} (${o.daysRemaining}d)`);
      console.log(`   meets ${o.current.satisfied}/${o.current.mandatory} now -> ${o.projected.satisfied}/${o.projected.mandatory} after learning | ~${o.effort.expected}h (${o.effort.low}-${o.effort.high})`);
      o.toLearn.forEach((t) => console.log(`   learn: ${t.name} ~${t.hours.expected}h -> ${t.resources.map((x) => x.title).join(' / ')}`));
      if (o.summary) console.log(`   why: ${o.summary}`);
    }
  } finally {
    await store.wipeCv(user.uid).catch(() => {});
    const m = await db.collection(`opportunities/${user.uid}/matches`).get();
    await Promise.all(m.docs.map((d) => d.ref.delete()));
    await db.doc(`opportunities/${user.uid}`).delete();
    await db.doc(`users/${user.uid}`).delete();
    await getAuth().deleteUser(user.uid);
  }
  process.exit(0);
})();
