/**
 * End-to-end test of CV upload + Baseline engine through the real server
 * (start it first: node index.js). Uses real AI calls (~2 minutes).
 *
 *   node scripts/e2e-test.js
 *
 * Covers: Word CV with photo -> profile + photo + baseline; every quote is in
 * the stored CV text; nothing "Validated"; confirm / correct / remove /
 * restore / manual add (user-reported, not validated) / duplicate add;
 * re-upload as .txt -> version 2 keeps user-added skills and replaces the
 * stored original; unreadable file -> failed job, no baseline change;
 * OCR of a photographed CV; delete -> file, text, profile, baselines gone.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const JSZip = require('jszip');
const sharp = require('sharp');
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');

const KEY = require('../secrets/firebase-admin.json');
initializeApp({ credential: cert(KEY), storageBucket: `${KEY.project_id}.firebasestorage.app` });
const { extractText } = require('../engine/ingest');
const { norm } = require('../engine/baseline');

const BASE = 'http://localhost:' + (process.env.PORT || 4000);
const API_KEY = 'AIzaSyBA7foTJ6BpRlbGEkTqGEb53Kt2_kAplg0';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (label, ok, extra = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`);
  if (!ok) fails++;
};

const CV_LINES = [
  'Thandi Mokoena',
  'Cape Town, South Africa | thandi.m@example.com | +27 82 000 0000',
  'Date of birth: 12 March 1994',
  'Profile',
  'Customer service team leader with 6 years in banking call centres.',
  'Experience',
  'Team Leader, Capitec Call Centre, Cape Town, Mar 2021 - Present',
  'Led a team of 12 agents and coached new hires on the CRM system.',
  'Cut average call handling time by 18% by rewriting the call scripts.',
  'Prepared the weekly team performance report in Excel.',
  'Call Centre Agent, Vodacom, Johannesburg, Jan 2018 - Feb 2021',
  'Resolved customer billing complaints by phone and email.',
  'Education',
  'National Senior Certificate, Khanya High School, 2017',
  'Certificate in Project Management Fundamentals, UNISA, 2022',
  'Skills',
  'Microsoft Excel, Salesforce CRM',
  'Languages: English, isiXhosa, Afrikaans',
];

async function docx() {
  const logo = await sharp({ create: { width: 600, height: 90, channels: 3, background: '#003AD3' } }).png().toBuffer();
  const photo = await sharp({ create: { width: 400, height: 460, channels: 3, background: '#d9a066' } }).jpeg().toBuffer();
  const para = (t) => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  const pic = (rid) => `<w:p><w:r><w:drawing><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData><a:blip r:embed="${rid}"/></a:graphicData></a:graphic></w:drawing></w:r></w:p>`;
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/><Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image2.jpeg"/></Relationships>`);
  zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${pic('rId7')}${pic('rId8')}${CV_LINES.map(para).join('')}</w:body></w:document>`);
  zip.file('word/media/image1.png', logo);
  zip.file('word/media/image2.jpeg', photo);
  return zip.generateAsync({ type: 'nodebuffer' });
}

/** A "photographed" CV: the text rendered to an image. */
async function cvImage() {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const lines = CV_LINES.map((l, i) => `<text x="40" y="${60 + i * 34}" font-family="Arial" font-size="22">${esc(l)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="${100 + CV_LINES.length * 34}"><rect width="100%" height="100%" fill="#fbfaf7"/>${lines}</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

(async () => {
  // OCR first (no server needed)
  const ocr = await extractText(await cvImage(), 'cv-photo.jpg', 'image/jpeg');
  check('photo of a CV is read with OCR', /team leader/i.test(ocr.text) && /capitec/i.test(ocr.text), `method=${ocr.method}`);

  const user = await getAuth().createUser({ email: `e2e+${Date.now()}@example.com`, password: 'password123', displayName: 'Thandi Mokoena' });
  const db = getFirestore();
  const bucket = getStorage().bucket();
  try {
    const custom = await getAuth().createCustomToken(user.uid);
    const { idToken } = await (
      await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: custom, returnSecureToken: true }),
      })
    ).json();
    const call = async (method, path, body, isForm) => {
      const r = await fetch(BASE + path, {
        method,
        headers: { Authorization: 'Bearer ' + idToken, ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
      });
      return { status: r.status, ...(await r.json()) };
    };
    const upload = async (buf, name, type) => {
      const f = new FormData();
      f.append('file', new Blob([buf], { type }), name);
      const r = await call('POST', '/cv/upload', f, true);
      if (r.status !== 202) return r;
      for (let i = 0; i < 120; i++) {
        await wait(2000);
        const { job } = await call('GET', '/cv/status');
        if (job.state !== 'processing') return job;
      }
      return { state: 'timeout' };
    };

    check('starts with no CV and no baseline', (await call('GET', '/cv')).cv === null && (await call('GET', '/baseline')).baseline === null);

    // 1. Word CV
    let t0 = Date.now();
    const job1 = await upload(await docx(), 'Thandi CV.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    check('Word CV processed', job1.state === 'done', `${((Date.now() - t0) / 1000).toFixed(0)}s ${job1.error || ''}`);
    const cv = (await call('GET', '/cv')).cv;
    check('profile built', cv?.profile?.fullName === 'Thandi Mokoena' && cv.profile.work.length === 2, cv?.profile?.headline);
    check('profile photo taken from the CV (logo skipped)', !!cv?.photo);
    let base = (await call('GET', '/baseline')).baseline;
    const skills = base?.skills || [];
    check('baseline version 1 with skills', base?.version === 1 && skills.length > 0, `${skills.length} skills`);
    for (const s of skills) console.log(`        - ${s.name}  [${s.primaryCategory} | ${s.attributionStatus} | ${s.proficiency}]  ${s.evidence.map((e) => e.type).join(',')}`);

    const stored = (await db.doc(`cvText/${user.uid}`).get()).data()?.text || '';
    check('every evidence quote exists in the stored CV text', skills.every((s) => s.evidence.every((e) => norm(stored).includes(norm(e.quote)))));
    check('no skill is "Validated" after a CV upload', skills.every((s) => s.validationStatus === 'Not assessed'));
    check('records have all required fields', skills.every((s) => s.id && s.name && s.primaryCategory && s.evidence.length && s.evidenceStrength && s.proficiency && s.attributionStatus && s.extractedAt && s.baselineVersion === 1));
    check('date of birth never used as evidence', skills.every((s) => s.evidence.every((e) => !/1994|birth/i.test(e.quote))));
    check('qualification skills only "requires confirmation"', skills.filter((s) => s.evidenceTypes.length === 1 && s.evidenceTypes[0] === 'Qualification').every((s) => s.attributionStatus === 'Requires confirmation' && s.proficiency === 'Not established'));
    const doc1 = (await db.doc(`cvDocuments/${user.uid}`).get()).data();
    check('original CV stored privately in Storage', !!doc1 && (await bucket.file(doc1.storagePath).exists())[0]);

    // 2. User actions
    const a = skills[0];
    base = (await call('PATCH', `/baseline/skills/${a.id}`, { action: 'confirm' })).baseline;
    check('confirm', base.skills.find((s) => s.id === a.id).user.confirmed === true);
    base = (await call('PATCH', `/baseline/skills/${a.id}`, { action: 'correct', name: 'Call script writing' })).baseline;
    const corrected = base.skills.find((s) => s.id === a.id);
    check('correct keeps the original name for audit', corrected.user.corrected.name === 'Call script writing' && corrected.name === a.name);
    base = (await call('PATCH', `/baseline/skills/${a.id}`, { action: 'remove' })).baseline;
    check('remove', base.skills.find((s) => s.id === a.id).user.removed === true);
    base = (await call('PATCH', `/baseline/skills/${a.id}`, { action: 'restore' })).baseline;
    check('restore', base.skills.find((s) => s.id === a.id).user.removed === false);
    base = (await call('POST', '/baseline/skills', { name: 'Social media posting', category: 'Digital', note: 'Ran the church Facebook page' })).baseline;
    const manual = base.skills.find((s) => s.name === 'Social media posting');
    check('manual skill is user-reported and NOT validated', manual?.attributionStatus === 'User reported' && manual.validationStatus === 'Not assessed');
    check('duplicate manual skill refused', (await call('POST', '/baseline/skills', { name: 'social media POSTING' })).status === 409);

    // 3. Unreadable upload must fail and leave the baseline alone
    const bad = await upload(Buffer.from('xq7#@ 99zz !!kk ~~ 0x0x ;;; ][ pq'.repeat(20)), 'cv.txt', 'text/plain');
    check('unreadable file -> clear error, no baseline', bad.state === 'failed' && !!bad.error, bad.error);
    check('baseline unchanged after failed upload', (await call('GET', '/baseline')).baseline.version === 1);

    // 4. Re-upload as text -> version 2, user decisions carried forward
    t0 = Date.now();
    const job2 = await upload(Buffer.from(CV_LINES.join('\n')), 'Thandi CV.txt', 'text/plain');
    check('text CV processed', job2.state === 'done', `${((Date.now() - t0) / 1000).toFixed(0)}s`);
    base = (await call('GET', '/baseline')).baseline;
    check('new baseline version 2', base.version === 2);
    check('user-added skill carried into version 2', base.skills.some((s) => s.name === 'Social media posting' && s.attributionStatus === 'User reported'));
    const doc2 = (await db.doc(`cvDocuments/${user.uid}`).get()).data();
    check('old original deleted, new one stored', !(await bucket.file(doc1.storagePath).exists())[0] && (await bucket.file(doc2.storagePath).exists())[0]);

    // 5. Delete everything
    check('delete CV', (await call('DELETE', '/cv')).cv === null);
    const [files] = await bucket.getFiles({ prefix: `cv-originals/${user.uid}/` });
    const left = await Promise.all(['cvDocuments', 'cvText', 'cvs', 'baselines', 'cvJobs'].map(async (c) => (await db.doc(`${c}/${user.uid}`).get()).exists));
    const versions = await db.collection(`baselines/${user.uid}/versions`).get();
    check('file, text, profile, baselines all wiped', files.length === 0 && !left.some(Boolean) && versions.empty);
    check('baseline tab back to "awaiting"', (await call('GET', '/baseline')).baseline === null);
  } finally {
    await require('../engine/store').wipeCv(user.uid).catch(() => {});
    await getAuth().deleteUser(user.uid);
  }
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})();
