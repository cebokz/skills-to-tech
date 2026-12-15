/**
 * Candidate index for the recruiter shortlist funnel (owner 2026-12-13:
 * "drag and drop and search through 10,000 users at 1 cent, without
 * compromising quality").
 *
 * The trade secret: do the expensive thinking ONCE PER CV, not once per search.
 *   - Each person who shares their CV gets a FINGERPRINT: a short,
 *     DE-IDENTIFIED profile (no name, contact details or identifiers) built from
 *     what the CV engine already worked out at upload (standardised skills,
 *     roles, years, education, courses, direction) - no new AI cost - plus a
 *     free MEANING CODE (local embedding, engine/embed.js).
 *   - Stored in candidateIndex/{uid}; rebuilt only when the fingerprint text
 *     changes (signature), by Firestore triggers (functions.js) and the backfill
 *     script (scripts/build-candidate-index.js).
 *   - Each server keeps the index in memory and pulls only what changed since
 *     its last look, so a search over 10,000 people costs ~nothing in reads.
 *
 *   retrieve(jobText, requirements, k) -> top k { uid, text, sim, coverage, fit }
 *     fit = 0.55 x meaning similarity + 0.45 x share of must-haves visibly covered.
 *
 * Consent: an entry carries `share` (users.shareWithEmployers); turning sharing
 * off rewrites the entry at once, and anything shown is re-checked live anyway.
 */
const crypto = require('crypto');
const { getFirestore } = require('firebase-admin/firestore');
const { embed, dot } = require('./engine/embed');

const db = () => getFirestore();
const ref = (uid) => db().doc(`candidateIndex/${uid}`);

// ------------------------------------------------------------ fingerprint ------
/** The compact, de-identified profile: what both the meaning code and the ranking AI see. */
function fingerprintText(c) {
  const L = c.learning;
  const city = String(c.location || '').split(',').slice(0, 2).join(',').trim();
  const skills = [...c.skills.filter((s) => s.confirmed), ...c.skills.filter((s) => !s.confirmed)].map((s) => s.name);
  const lines = [
    `Headline: ${c.headline || '-'}`,
    `Location: ${city || '-'}`,
    `Years of experience: ${c.yearsExperience ?? 'unknown'}`,
    `Job titles: ${c.roles.join('; ') || '-'}`,
    `Education: ${c.education.map((e) => e.split(',')[0]).join('; ') || '-'}`,
    `Skills: ${skills.slice(0, 35).join('; ') || '-'}`,
    c.certifications.length && `Certifications: ${c.certifications.slice(0, 8).join('; ')}`,
    L.completed.some((x) => !x.test) && `Courses finished: ${L.completed.filter((x) => !x.test).map((x) => x.name).join('; ')}`,
    L.inProgress.length && `Courses in progress: ${L.inProgress.map((x) => `${x.name} (due ${x.dueDate})`).join('; ')}`,
    L.direction.targetRoles.length && `Working towards: ${L.direction.targetRoles.join('; ')}`,
  ].filter(Boolean);
  return lines.join('\n').slice(0, 2400);
}
const sigOf = (text, share) => crypto.createHash('sha1').update(`${share ? 1 : 0}|${text}`).digest('hex');
const words = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').split(' ').filter((w) => w.length > 2 && !STOP.has(w));
const STOP = new Set(['and', 'the', 'for', 'with', 'experience', 'knowledge', 'skills', 'ability', 'working', 'strong', 'understanding', 'relevant', 'related', 'years', 'year', 'good', 'basic']);

// --------------------------------------------------------------- memory ------
const mem = new Map(); // uid -> { uid, share, sig, text, vec: Float32Array, bag: Set, updatedAt }
let lastPull = 0;
let pulling = null;

function toMem(d) {
  return { uid: d.uid, share: !!d.share, sig: d.sig, text: d.text || '', vec: d.vec ? Float32Array.from(d.vec) : null, bag: new Set(words(d.text)), updatedAt: d.updatedAt || 0 };
}

/** Pull new/changed entries since our last look (first call loads everything once). */
async function pull() {
  if (pulling) return pulling;
  pulling = (async () => {
    const since = lastPull;
    const now = Date.now();
    const q = since ? db().collection('candidateIndex').where('updatedAt', '>', since - 60e3) : db().collection('candidateIndex');
    const snap = await q.get();
    snap.docs.forEach((d) => mem.set(d.id, toMem({ uid: d.id, ...d.data() })));
    lastPull = now;
    return snap.size;
  })().finally(() => (pulling = null));
  return pulling;
}

// -------------------------------------------------------------- refresh ------
/**
 * Bring one person's entry up to date (called by triggers and the backfill).
 * rec: recruiter-routes exports (enrich). Embeds only when the text changed.
 */
async function refreshUser(uid, rec, { userDoc } = {}) {
  const doc = userDoc || (await db().doc(`users/${uid}`).get());
  if (!doc.exists) {
    await ref(uid).delete().catch(() => {});
    mem.delete(uid);
    return 'removed';
  }
  const share = doc.get('shareWithEmployers') === true;
  const c = share ? await rec.enrich(doc, { fresh: true }) : null;
  const text = c ? fingerprintText(c) : '';
  const sig = sigOf(text, share && !!c);
  const old = mem.get(uid) || (await ref(uid).get()).data();
  if (old?.sig === sig) return 'unchanged';
  const entry = { share: share && !!c, sig, text, updatedAt: Date.now() };
  if (entry.share) entry.vec = Array.from((await embed([text]))[0], (x) => Math.round(x * 1e4) / 1e4);
  await ref(uid).set(entry);
  mem.set(uid, toMem({ uid, ...entry }));
  return entry.share ? 'indexed' : 'hidden';
}

/** Refresh everyone (backfill / local dev, where no triggers run). */
async function refreshAll(rec, log = () => {}) {
  const users = await db().collection('users').get();
  const tally = {};
  for (const d of users.docs) {
    const r = await refreshUser(d.id, rec, { userDoc: d });
    tally[r] = (tally[r] || 0) + 1;
  }
  log(tally);
  return tally;
}

// ------------------------------------------------------------- retrieve ------
/**
 * The free part of the funnel: score every sharing person against the job and
 * keep the top k. jobText = the checklist (title, must-haves, nice-to-haves, keywords).
 */
async function retrieve(jobText, requirements, k = 40) {
  await pull();
  const pool = [...mem.values()].filter((e) => e.share && e.vec);
  if (!pool.length) return { pool: 0, top: [] };
  const [jv] = await embed([jobText]);
  const musts = (requirements.mustHave || []).map((r) => words(`${r.name} ${r.detail}`).slice(0, 6)).filter((w) => w.length);
  const scored = pool.map((e) => {
    const sim = dot(jv, e.vec);
    // a must-have counts as visibly covered when most of its key words appear in the fingerprint
    const covered = musts.filter((ws) => ws.filter((w) => e.bag.has(w)).length / ws.length >= 0.5).length;
    const coverage = musts.length ? covered / musts.length : 0;
    return { uid: e.uid, text: e.text, sim, coverage, fit: 0.55 * sim + 0.45 * coverage };
  });
  scored.sort((a, b) => b.fit - a.fit);
  return { pool: pool.length, top: scored.slice(0, k) };
}

/** For the scale test only: load synthetic entries straight into memory. */
function _injectForTest(entries) {
  entries.forEach((e) => mem.set(e.uid, toMem(e)));
  lastPull = Date.now();
}

module.exports = { fingerprintText, refreshUser, refreshAll, retrieve, pull, _injectForTest, _mem: mem };
