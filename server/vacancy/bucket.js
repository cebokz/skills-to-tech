/**
 * The Vacancy Bucket - central Vacancy Intelligence Database (spec §10-§12).
 *
 * Firestore (server-only):
 *   vacancies/{vacancyId}      one CANONICAL record per real vacancy
 *   vacancyUrls/{urlHash}      every advert URL seen: fingerprint, last seen,
 *                              which vacancy it maps to (incremental processing)
 *   vacancySources/{sourceId}  source health (last run, success, errors)
 *   scrapeRuns/{runId}         one log per daily run
 *   vacancyMeta/state          { dbVersion } - bumps when the active set changes
 *
 * Status values (separate on purpose - spec §7):
 *   active | expired | withdrawn | uncertain | quarantined | rejected |
 *   no_closing_date | insufficient_detail | not_tech
 * A failed scrape never closes vacancies; only a passed closing date
 * (expired) or a removed advert (withdrawn) does.
 *
 * We store standardised facts + short evidence quotes + the link to the
 * original advert - not copies of whole adverts, and no recruiter personal data.
 */
const crypto = require('crypto');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const db = () => getFirestore();
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex');
const norm = (s) => String(s || '').toLowerCase().replace(/\(pty\)|\bltd\b|\bpty\b|[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
const today = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10); // Africa/Johannesburg (UTC+2, no DST)
const addDaysToToday = (n) => new Date(Date.now() + 2 * 3600e3 + n * 864e5).toISOString().slice(0, 10);

const urlRef = (url) => db().doc(`vacancyUrls/${sha(url)}`);

/** Content fingerprint: unchanged adverts are not re-analysed. */
// Boards put countdowns in the ad block ("Expires in 28 days"); left in, the
// fingerprint changes daily and every known advert is re-analysed by the AI.
const VOLATILE_LINE = /^\s*(expires? (in \d+ \w+|today|tomorrow)|closes? (in \d+ \w+|today|tomorrow)|posted \d+ \w+ ago|\d+ (views?|applicants?|applications?)|read (more|less))\s*$/gim;
const fingerprint = (base) =>
  sha([base.title, base.employer, base.validThrough, String(base.description || '').replace(VOLATILE_LINE, '').replace(/\n+/g, '\n').trim()].join('|'));

/** Canonical identity used for de-duplication across sources (spec §11). */
function canonicalKey(base, analysis, closingDate) {
  if (analysis.requisitionNumber) return `req|${norm(base.employer)}|${norm(analysis.requisitionNumber)}`;
  return [norm(base.employer), norm(base.title), norm(analysis.city || base.city), closingDate || ''].join('|');
}

/** Quality assurance (spec §10). Returns { status, reasons[], closingDate, closingDateSource }. */
function qualityCheck(base, analysis) {
  const reasons = [];
  const closingDate = analysis.explicitClosingDate || base.validThrough || null;
  const closingDateSource = analysis.explicitClosingDate ? 'advert text' : base.validThrough ? 'source listing (validThrough)' : null;
  const country = norm(base.country);
  let status = 'active';

  if (!analysis.isTech) status = 'not_tech';
  else if (analysis.fraudFlags.length) {
    status = 'quarantined';
    reasons.push(...analysis.fraudFlags);
  } else if (!base.employer || /^confidential$/i.test(base.employer)) {
    status = 'quarantined';
    reasons.push('employer not identifiable');
  } else if (analysis.saEligible === false || (country && !country.includes('south africa') && country !== 'za')) {
    status = 'rejected';
    reasons.push('not open to applicants in South Africa');
  } else if (!closingDate) {
    status = 'no_closing_date';
    reasons.push('no verifiable closing date');
  } else if (closingDate < today()) {
    status = 'expired';
  } else if (analysis.requirements.filter((r) => r.necessity === 'mandatory').length < 2) {
    status = 'insufficient_detail';
    reasons.push('too few stated requirements for reliable matching');
  }
  return { status, reasons, closingDate, closingDateSource };
}

/** Save/merge one analysed advert into the bucket. Returns { vacancyId, created, changed }. */
async function upsertVacancy({ source, base, analysis, fp }) {
  const qa = qualityCheck(base, analysis);
  const key = canonicalKey(base, analysis, qa.closingDate);
  const vacancyId = sha(key).slice(0, 20);
  const ref = db().doc(`vacancies/${vacancyId}`);
  const snap = await ref.get();
  const now = Date.now();

  const sourceRef = { sourceId: source.id, url: base.url, seenAt: now };
  const record = {
    vacancyId,
    canonicalKey: key,
    title: base.title,
    normalizedTitle: norm(base.title),
    employer: base.employer,
    employerId: norm(base.employer).replace(/\s+/g, '-').slice(0, 60),
    industry: analysis.industry,
    occupation: analysis.occupation,
    techReason: analysis.techReason,
    techEdge: !!analysis.techEdge, // a non-tech job that names a tech skill (accountant + SQL)
    edgeSkills: analysis.edgeSkills || [],
    location: { country: 'South Africa', province: analysis.province || base.province, city: analysis.city || base.city },
    workMode: base.remoteType || analysis.workMode,
    employmentType: base.employmentType,
    responsibilities: analysis.responsibilities,
    requirements: analysis.requirements,
    salaryText: analysis.salaryText,
    requisitionNumber: analysis.requisitionNumber || null,
    closingDate: qa.closingDate,
    closingDateSource: qa.closingDateSource,
    datePosted: base.datePosted,
    advertUrl: base.url,
    // the full advert text, for the app's job page (app/(app)/job-spec) - owner 2026-12-15
    description: String(base.description || '').slice(0, 12000),
    applyUrl: base.url, // applications go through the original advert
    status: qa.status,
    statusReasons: qa.reasons,
    fingerprint: fp,
    lastVerifiedAt: now,
    lastModifiedAt: now,
  };

  if (!snap.exists) {
    await ref.set({ ...record, version: 1, firstDiscoveredAt: now, sources: [sourceRef], sourceIds: [source.id], history: [] });
    return { vacancyId, created: true, changed: true, status: qa.status };
  }
  const old = snap.data();
  const changed = old.fingerprint !== fp || old.status !== qa.status;
  const sources = (old.sources || []).filter((s) => s.url !== base.url).concat(sourceRef).slice(-6);
  const update = {
    ...record,
    sources,
    sourceIds: [...new Set(sources.map((s) => s.sourceId))],
    version: changed ? (old.version || 1) + 1 : old.version || 1,
    lastModifiedAt: changed ? now : old.lastModifiedAt,
  };
  if (changed) {
    // keep a small history of material changes (deadline / requirements)
    update.history = [...(old.history || []), { version: old.version || 1, closingDate: old.closingDate, status: old.status, requirementCount: (old.requirements || []).length, at: now }].slice(-10);
  }
  await ref.set(update, { merge: true });
  return { vacancyId, created: false, changed, status: qa.status };
}

async function markWithdrawn(vacancyId) {
  await db().doc(`vacancies/${vacancyId}`).set({ status: 'withdrawn', statusReasons: ['advert removed by the source'], lastVerifiedAt: Date.now() }, { merge: true });
}

/** Daily sweep: anything past its closing date becomes expired. Returns count. */
async function expireOld() {
  // (single-field query + filter in code: avoids needing a composite index)
  const snap = await db().collection('vacancies').where('status', '==', 'active').get();
  const old = snap.docs.filter((d) => (d.get('closingDate') || '') < today());
  const batch = db().batch();
  old.forEach((d) => batch.update(d.ref, { status: 'expired', lastVerifiedAt: Date.now() }));
  if (old.length) await batch.commit();
  return old.length;
}

async function bumpVersion() {
  await db().doc('vacancyMeta/state').set({ dbVersion: FieldValue.increment(1), updatedAt: Date.now() }, { merge: true });
}
const dbVersion = async () => (await db().doc('vacancyMeta/state').get()).get('dbVersion') || 0;

/** Active vacancies (optionally only those closing on/after a date). */
async function activeVacancies(minClosingDate) {
  // recruiter jobs are preview-only for now (recruiter-jobs.js): never in anyone's normal list
  const all = (await db().collection('vacancies').where('status', '==', 'active').get()).docs.map((d) => d.data()).filter((v) => !v.previewOnly);
  return minClosingDate ? all.filter((v) => (v.closingDate || '') >= minClosingDate) : all;
}

module.exports = { db, sha, norm, today, addDaysToToday, urlRef, fingerprint, qualityCheck, canonicalKey, upsertVacancy, markWithdrawn, expireOld, bumpVersion, dbVersion, activeVacancies };
