/**
 * Recruiter-posted jobs (owner 2026-12-13): "the recruiter uploads a job in a Jobs tab on the web
 * app and the users see the jobs in the app". TEST FIRST: the app only asks for them in
 * development (Expo Go sends x-s2t-preview: 1), so the store builds are not affected.
 *
 *   - Candidates see ONLY THE JOB SPEC: title, location, closing date, the spec text.
 *     Never the recruiter, agency, team or client ("hide the competition").
 *   - "I'm interested" = the candidate's consent to share their CV with THIS job's
 *     recruiter team (even if "Share my CV with recruiters" is off). Withdrawable.
 *   - The recruiter sees interested candidates with their CV HISTORY - first upload vs now,
 *     every version, skills added by later CVs, skills the candidate added themselves
 *     (self-reported), removed or renamed, tailored CVs - "this keeps the CV honest".
 *
 * Data: recruiterJobs/{id} { recruiterUid, teamId, title, location, closingDate, spec, status:
 *         draft|published|closed, createdAt, updatedAt }
 *       recruiterJobInterest/{jobId}_{uid} { jobId, candidateUid, teamId, recruiterUid, at, consent,
 *                                            rejectedAt?, rejectedBy?, rejectionSeenAt? }
 *       Reject (owner 2026-12-13): the app tells the candidate "unfortunately..." once; after they
 *       read it the job goes away for them. A rejected interest is no longer consent for that team.
 *
 * Recruiter (mounted at /recruiters/api/jobs):  GET /  POST /  PUT /:id  GET /:id/interested
 *   GET /candidates/:cid/history     GET /candidates/:cid/original?which=first|current
 * App (mounted at /recruiter-jobs, signed-in user, preview only):  GET /  POST /:id/interest  DELETE /:id/interest
 */
const crypto = require('crypto');
const express = require('express');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { authed, HttpError } = require('./http');
const { analyzeVacancy } = require('./vacancy/analyze');

const db = () => getFirestore();
const str = (v, n = 300) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const today = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
// the recruiter also sees how the CV changed (first upload vs now) - the consent must say so (POPIA)
const CONSENT = 'I am interested in this job and agree that my CV (including earlier versions of it), name and email are shared with the recruiter who posted it.';
const jobRef = (id) => db().doc(`recruiterJobs/${id}`);

/** Has this person said "I'm interested" in one of this recruiter team's jobs? (= consent for that team) */
async function interestedInTeam(team, uid) {
  if (!team) return false;
  const q = await db().collection('recruiterJobInterest').where('candidateUid', '==', uid).where('teamId', '==', team).get();
  return q.docs.some((d) => !d.get('rejectedAt'));
}

// ------------------------------------------------------------- CV history ------
const keyOf = (s) => s.key || String(s.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
/** "This keeps the CV honest": what the CV was at first, what it is now, and who changed what. */
async function cvHistory(uid) {
  const baseRef = db().doc(`baselines/${uid}`);
  const [base, docSnap, cv, plans, versions] = await Promise.all([
    baseRef.get(),
    db().doc(`cvDocuments/${uid}`).get(),
    db().doc(`cvs/${uid}`).get(),
    db().collection('jobPlans').where('uid', '==', uid).get(),
    baseRef.collection('versions').get(),
  ]);
  const vs = versions.docs.map((d) => d.data()).sort((a, b) => a.version - b.version);
  const skillsOf = async (v) => (v ? (await baseRef.collection('versions').doc(String(v)).collection('skills').get()).docs.map((d) => d.data()) : []);
  const firstV = vs[0]?.version;
  const curV = base.get('currentVersion');
  const [firstSkills, curSkills] = await Promise.all([skillsOf(firstV), skillsOf(curV)]);
  const firstKeys = new Set(firstSkills.map(keyOf));
  const curKeys = new Set(curSkills.map(keyOf));
  const doc = docSnap.data() || {};
  const fileInfo = (d) => (d ? { fileName: d.fileName || 'CV', uploadedAt: d.uploadedAt || null, method: d.method || null, available: !!d.storagePath } : null);
  const lastVersionAt = vs[vs.length - 1]?.createdAt || 0;
  return {
    files: { first: fileInfo(doc.first), current: fileInfo(doc), firstKnown: !!doc.first, sameFile: !!doc.first && doc.first.storagePath === doc.storagePath },
    versions: vs.map((v) => ({ version: v.version, at: v.createdAt, fileName: v.document?.fileName || '', method: v.document?.method || '', current: v.version === curV })),
    skills: { first: firstSkills.length, now: curSkills.filter((s) => !s.user?.removed).length },
    changes: {
      // skills the platform read from a LATER CV upload
      addedByNewerCv: curSkills.filter((s) => s.origin !== 'user' && !firstKeys.has(keyOf(s)) && !s.user?.removed).map((s) => s.name).slice(0, 30),
      // skills from the first CV that a later CV no longer shows
      droppedSinceFirst: firstSkills.filter((s) => !curKeys.has(keyOf(s))).map((s) => s.name).slice(0, 30),
      // the candidate added these themselves (e.g. "Completed course") - not verified
      selfReported: curSkills.filter((s) => s.origin === 'user').map((s) => s.name).slice(0, 30),
      removedByCandidate: curSkills.filter((s) => s.user?.removed).map((s) => s.name).slice(0, 30),
      renamedByCandidate: curSkills.filter((s) => s.user?.corrected?.name && s.user.corrected.name !== s.name).map((s) => ({ from: s.name, to: s.user.corrected.name })).slice(0, 20),
      confirmedByCandidate: curSkills.filter((s) => s.user?.confirmed && !s.user?.removed).length,
    },
    profileEditedAfterUpload: !!cv.get('updatedAt') && lastVersionAt && cv.get('updatedAt') > lastVersionAt + 60e3 ? cv.get('updatedAt') : null,
    tailoredCvs: plans.docs.filter((d) => d.get('tailoredCv')?.at).map((d) => ({ job: d.get('job')?.title || 'a job', at: d.get('tailoredCv').at })),
  };
}

// ------------------------------------------------- the job, for the matcher ------
// Owner 2026-12-13: recruiter jobs must develop candidates exactly like "Jobs for you" - what they
// have, what they're missing, which free courses close the gap before the closing date, nice-to-haves,
// Shortlist -> In progress. So a published job becomes a job record the SAME engine reads
// (vacancies/rj..., analysed by the same reader as scraped adverts), marked previewOnly so it is
// never in anyone's normal list (bucket.activeVacancies) - only on the preview page.
const CONFIDENTIAL = 'Confidential (via a recruiter)';
async function syncVacancy(job) {
  const vacancyId = job.vacancyId || `rj${job.id.replace(/-/g, '').slice(0, 18)}`;
  const ref = db().doc(`vacancies/${vacancyId}`);
  if (job.status !== 'published') {
    if (job.vacancyId) await ref.set({ status: 'withdrawn', statusReasons: ['the recruiter closed or unpublished it'], lastVerifiedAt: Date.now() }, { merge: true });
    return job.vacancyId || null;
  }
  const fp = crypto.createHash('sha1').update([job.title, job.location, job.closingDate, job.spec].join('|')).digest('hex');
  const old = (await ref.get()).data();
  const now = Date.now();
  if (old && old.fingerprint === fp) {
    await ref.set({ status: 'active', lastVerifiedAt: now }, { merge: true });
    return vacancyId;
  }
  // the same reader as scraped adverts: requirements, occupation, location (DeepSeek, a fraction of a cent)
  const analysis = await analyzeVacancy({ title: job.title, employer: CONFIDENTIAL, city: job.location, province: '', country: 'South Africa', description: job.spec });
  await ref.set({
    vacancyId,
    title: job.title,
    normalizedTitle: job.title.toLowerCase(),
    employer: CONFIDENTIAL, // never the recruiter, agency or client
    employerId: 'recruiter',
    industry: analysis.industry,
    occupation: analysis.occupation,
    techReason: analysis.techReason,
    location: { country: 'South Africa', province: analysis.province || '', city: analysis.city || job.location },
    workMode: analysis.workMode,
    responsibilities: analysis.responsibilities,
    requirements: analysis.requirements,
    salaryText: analysis.salaryText,
    closingDate: job.closingDate,
    closingDateSource: 'recruiter',
    datePosted: new Date(job.createdAt).toISOString().slice(0, 10),
    advertUrl: null,
    applyUrl: null,
    status: 'active',
    statusReasons: [],
    fingerprint: fp,
    version: (old?.version || 0) + 1,
    previewOnly: true,
    recruiterJobId: job.id,
    sourceIds: ['recruiter'],
    sources: [],
    firstDiscoveredAt: old?.firstDiscoveredAt || now,
    lastVerifiedAt: now,
    lastModifiedAt: now,
  });
  return vacancyId;
}

// ---------------------------------------------------------------- recruiter ------
function recruiterRouter(rec) {
  const r = express.Router();
  const own = async (req, id) => {
    const j = (await jobRef(id).get()).data();
    if (!j || (j.recruiterUid !== req.uid && !(req.isManager && j.teamId === req.team))) throw new HttpError(404, 'That job was not found.');
    return j;
  };
  const clean = (b) => ({
    title: str(b.title, 120),
    location: str(b.location, 120),
    closingDate: /^\d{4}-\d{2}-\d{2}$/.test(String(b.closingDate || '')) ? b.closingDate : null,
    spec: str(b.spec, 15000),
  });

  r.get(
    '/',
    rec.recruiterOnly(async (req, res) => {
      const q = db().collection('recruiterJobs');
      const jobs = (await (req.isManager ? q.where('teamId', '==', req.team) : q.where('recruiterUid', '==', req.uid)).get()).docs.map((d) => d.data());
      const counts = {};
      if (jobs.length) {
        const ints = await db().collection('recruiterJobInterest').where('teamId', '==', req.team).get();
        ints.docs.filter((d) => !d.get('rejectedAt')).forEach((d) => (counts[d.get('jobId')] = (counts[d.get('jobId')] || 0) + 1));
      }
      res.json({ jobs: jobs.sort((a, b) => b.createdAt - a.createdAt).map((j) => ({ ...j, interested: counts[j.id] || 0, mine: j.recruiterUid === req.uid })) });
    }),
  );

  r.post(
    '/',
    rec.recruiterOnly(async (req, res) => {
      const j = clean(req.body || {});
      if (!j.title) throw new HttpError(400, 'Give the job a title.');
      if (j.spec.length < 80) throw new HttpError(400, 'Add the job spec (duties and requirements).');
      if (req.body?.publish && (!j.closingDate || j.closingDate < today())) throw new HttpError(400, 'Add a closing date in the future: candidates plan their courses to finish before it.');
      const job = { id: crypto.randomUUID(), recruiterUid: req.uid, teamId: req.team, ...j, status: req.body?.publish ? 'published' : 'draft', createdAt: Date.now(), updatedAt: Date.now() };
      job.vacancyId = await syncVacancy(job);
      await jobRef(job.id).set(job);
      res.json({ job });
    }),
  );

  r.put(
    '/:id',
    rec.recruiterOnly(async (req, res) => {
      const j = await own(req, String(req.params.id));
      if (j.recruiterUid !== req.uid) throw new HttpError(403, 'Only the recruiter who posted this job can change it.');
      const patch = { updatedAt: Date.now() };
      if (['draft', 'published', 'closed'].includes(req.body?.status)) patch.status = req.body.status;
      if (req.body?.title !== undefined || req.body?.spec !== undefined) Object.assign(patch, clean({ ...j, ...req.body }));
      const next = { ...j, ...patch };
      if (next.status === 'published' && (!next.closingDate || next.closingDate < today())) throw new HttpError(400, 'Add a closing date in the future before publishing.');
      patch.vacancyId = await syncVacancy(next);
      await jobRef(j.id).set(patch, { merge: true });
      res.json({ ok: true });
    }),
  );

  /** Who said "I'm interested" - with the honest CV history. */
  r.get(
    '/:id/interested',
    rec.recruiterOnly(async (req, res) => {
      const j = await own(req, String(req.params.id));
      const ints = (await db().collection('recruiterJobInterest').where('jobId', '==', j.id).get()).docs.map((d) => d.data());
      const notes = await rec.shortlistNotes(req);
      const people = [];
      // still in the running first, newest first; rejected ones last, with their name only (consent ended)
      for (const it of ints.sort((a, b) => !!a.rejectedAt - !!b.rejectedAt || b.at - a.at)) {
        const userDoc = await db().doc(`users/${it.candidateUid}`).get();
        if (!userDoc.exists) continue;
        const c = await rec.enrich(userDoc);
        if (!c) continue;
        const person = rec.preview(c, null, notes, true);
        if (it.rejectedAt) {
          people.push({ at: it.at, rejected: true, rejectedAt: it.rejectedAt, seenAt: it.rejectionSeenAt || null, person: { id: person.id, name: person.name } });
          continue;
        }
        people.push({ at: it.at, person, history: await cvHistory(it.candidateUid) });
      }
      res.json({ job: j, people });
    }),
  );

  /** "Not a fit": the candidate is told kindly in the app; their CV is no longer shared with this team via this job. */
  r.post(
    '/:id/interested/:cid/reject',
    rec.recruiterOnly(async (req, res) => {
      const j = await own(req, String(req.params.id));
      const ref = db().doc(`recruiterJobInterest/${j.id}_${String(req.params.cid)}`);
      const it = (await ref.get()).data();
      if (!it) throw new HttpError(404, 'This person is not interested in this job.');
      if (!it.rejectedAt) await ref.set({ rejectedAt: Date.now(), rejectedBy: req.uid }, { merge: true });
      res.json({ ok: true });
    }),
  );

  r.get(
    '/candidates/:cid/history',
    rec.recruiterOnly(async (req, res) => {
      const cid = String(req.params.cid);
      const u = await db().doc(`users/${cid}`).get();
      if (!u.exists || (u.get('shareWithEmployers') !== true && !(await interestedInTeam(req.team, cid)))) throw new HttpError(404, 'This candidate is not sharing their CV with you.');
      res.json({ history: await cvHistory(cid) });
    }),
  );

  /** The uploaded file itself (first or current) - only after this recruiter opened the CV (logged). */
  r.get(
    '/candidates/:cid/original',
    rec.recruiterOnly(async (req, res) => {
      const cid = String(req.params.cid);
      const u = await db().doc(`users/${cid}`).get();
      if (!u.exists || (u.get('shareWithEmployers') !== true && !(await interestedInTeam(req.team, cid)))) throw new HttpError(404, 'This candidate is not sharing their CV with you.');
      if (!req.dev) {
        const seen = await db().collection('recruiterViews').where('recruiterUid', '==', req.uid).where('candidateUid', '==', cid).limit(1).get();
        if (seen.empty) throw new HttpError(403, 'Open the CV first (View CV & contact).');
      }
      const doc = (await db().doc(`cvDocuments/${cid}`).get()).data() || {};
      const d = req.query.which === 'first' ? doc.first : doc;
      if (!d?.storagePath) throw new HttpError(404, req.query.which === 'first' ? 'The first uploaded file was not kept (uploaded before we started keeping it).' : 'The uploaded file is not available.');
      const [buf] = await getStorage().bucket(process.env.FIREBASE_BUCKET).file(d.storagePath).download();
      res.json({ fileName: d.fileName || 'CV', mimeType: d.mimeType || 'application/octet-stream', data: buf.toString('base64') });
    }),
  );
  return r;
}

// ---------------------------------------------------------------------- app ------
const appRouter = express.Router();
// preview only: development builds (Expo Go) send this header; store builds don't
const preview = (req) => req.get('x-s2t-preview') === '1';

appRouter.get(
  '/',
  authed(async (req, res) => {
    if (!preview(req)) return res.json({ preview: false, jobs: [] });
    const [jobs, mine] = await Promise.all([
      db().collection('recruiterJobs').where('status', '==', 'published').get(),
      db().collection('recruiterJobInterest').where('candidateUid', '==', req.uid).get(),
    ]);
    const mineBy = new Map(mine.docs.map((d) => [d.get('jobId'), d.data()]));
    const liked = new Set(mineBy.keys());
    // rejected and already read -> the job is gone for them
    const gone = (j) => mineBy.get(j.id)?.rejectedAt && mineBy.get(j.id)?.rejectionSeenAt;
    const { card, knownKeys, findOpportunity } = require('./opportunity-routes').helpers;
    const { edgeFor } = require('./opportunity/edge');
    const known = await knownKeys(req.uid);
    const open = jobs.docs.map((d) => d.data()).filter((j) => (!j.closingDate || j.closingDate >= today()) && !gone(j)).sort((a, b) => b.createdAt - a.createdAt);
    const list = await Promise.all(
      open.map(async (j) => {
        // the same match as "Jobs for you": what they have, what's missing, free courses, hours, nice-to-haves
        let opportunity = null;
        if (j.vacancyId) {
          try {
            const { o } = await findOpportunity(req.uid, j.vacancyId, { allowBasic: true });
            opportunity = {
              ...card(o),
              edge: edgeFor(o, known).map((e) => e.name),
              recruiter: true,
              // not matched (no CV, or a hard requirement like a qualification isn't on the CV): say why, honestly
              basic: !!o.basic,
              unlock: o.unlock || undefined,
              summary: o.basic ? String(o.summary || '').replace(/eligibility not met: /i, 'it requires ').replace(/:\s*$/, '') : undefined,
            };
          } catch {
            opportunity = null; // still shown as the plain spec
          }
        }
        // ONLY the job spec - never the recruiter, agency, team or client
        return { id: j.id, vacancyId: j.vacancyId || null, title: j.title, location: j.location, closingDate: j.closingDate, spec: j.spec, postedAt: j.createdAt, interested: liked.has(j.id), rejected: !!mineBy.get(j.id)?.rejectedAt, opportunity };
      }),
    );
    res.json({ preview: true, jobs: list, consent: CONSENT });
  }),
);

appRouter.post(
  '/:id/interest',
  authed(async (req, res) => {
    if (!preview(req)) throw new HttpError(404, 'Not available.');
    const j = (await jobRef(String(req.params.id)).get()).data();
    if (!j || j.status !== 'published') throw new HttpError(404, 'This job is no longer open.');
    const cv = await db().doc(`cvs/${req.uid}`).get();
    if (!cv.exists) throw new HttpError(400, 'Upload your CV first, so the recruiter can see it.');
    const before = (await db().doc(`recruiterJobInterest/${j.id}_${req.uid}`).get()).data();
    if (before?.rejectedAt) throw new HttpError(409, 'The recruiter has already decided on this job.');
    if (before) return res.json({ ok: true, interested: true });
    await db().doc(`recruiterJobInterest/${j.id}_${req.uid}`).set({ jobId: j.id, candidateUid: req.uid, teamId: j.teamId, recruiterUid: j.recruiterUid, at: Date.now(), consent: CONSENT });
    res.json({ ok: true, interested: true });
  }),
);

/** "Unfortunately..." was read: the job goes away for them. */
appRouter.post(
  '/:id/seen',
  authed(async (req, res) => {
    const ref = db().doc(`recruiterJobInterest/${String(req.params.id)}_${req.uid}`);
    const it = (await ref.get()).data();
    if (it?.rejectedAt && !it.rejectionSeenAt) await ref.set({ rejectionSeenAt: Date.now() }, { merge: true });
    res.json({ ok: true });
  }),
);

appRouter.delete(
  '/:id/interest',
  authed(async (req, res) => {
    await db().doc(`recruiterJobInterest/${String(req.params.id)}_${req.uid}`).delete();
    res.json({ ok: true, interested: false });
  }),
);

/** Account deletion: drop their interest records. */
async function forgetInterest(uid) {
  const q = await db().collection('recruiterJobInterest').where('candidateUid', '==', uid).get();
  await Promise.all(q.docs.map((d) => d.ref.delete()));
}

module.exports = { recruiterRouter, appRouter, interestedInTeam, cvHistory, forgetInterest };
