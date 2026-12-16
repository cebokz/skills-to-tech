/**
 * CV routes. All need the Firebase ID token: Authorization: Bearer <token>
 *
 *   POST   /cv/upload-b64  JSON { fileName, mimeType, data: base64 } (the phone app)
 *   POST   /cv/upload-raw  body = file bytes, headers X-File-Name / X-File-Type
 *   POST   /cv/upload    multipart "file": PDF, DOCX, TXT or a photo/scan (max 10 MB)
 *                        -> 202 { job } and processing starts in the background
 *                           (engine/pipeline.js)
 *   GET    /cv/status    -> { job: { state: processing|done|failed, step, error } }
 *   GET    /cv           -> { cv: null | { profile, photo, fileName, uploadedAt } }
 *   POST   /cv/photo     { image: base64 } -> set profile photo
 *   DELETE /cv           -> deletes the original file, extracted text, profile
 *                           and every baseline version (engine/store.js wipeCv)
 */
const express = require('express');
const multer = require('multer');
const sharp = require('sharp');
const store = require('./engine/store');
const { processCv } = require('./engine/pipeline');
const { kindOf, sniff } = require('./engine/ingest');
const { authed, HttpError } = require('./http');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

async function publicCv(uid) {
  const [p, doc] = await Promise.all([store.getProfile(uid), store.getDocument(uid)]);
  if (!p || !doc) return null;
  return { profile: p.profile, photo: p.photo || null, fileName: doc.fileName, uploadedAt: doc.uploadedAt };
}

router.get('/', authed(async (req, res) => res.json({ cv: await publicCv(req.uid) })));

// A reading with no progress for STALE_MS stopped (e.g. the server restarted mid-read): say so,
// so the app stops waiting and the person can upload again (owner 2026-12-16: "taking far too long").
const MAX_UPLOADS_A_DAY = 10;
const STALE_MS = 5 * 60 * 1000; // a step (one AI call) can take 2-3 minutes; 5 with no progress = it stopped
const isStale = (job) => job?.state === 'processing' && Date.now() - (job.updatedAt || 0) > STALE_MS;
router.get(
  '/status',
  authed(async (req, res) => {
    const job = await store.getJob(req.uid);
    if (isStale(job)) {
      await store.setJob(req.uid, { state: 'failed', step: 'failed', finishedAt: Date.now(), error: "Reading your CV stopped part-way. Please upload it again - if it's a scan or photo, a PDF saved from Word reads fastest." });
      return res.json({ job: await store.getJob(req.uid) });
    }
    res.json({ job });
  }),
);

/** Shared by both upload routes: validate, then start background processing. */
async function startUpload(req, res, { buffer, fileName, mimeType }) {
  // Apple 5.1.2(i): the CV goes to a third-party AI only after the user agreed (account-routes.js)
  await require('./account-routes').requireAiConsent(req.uid);
  if (!buffer?.length) throw new HttpError(400, 'Please choose your CV file.');
  if (buffer.length > 10 * 1024 * 1024) throw new HttpError(400, 'That file is over 10 MB.');
  fileName = String(fileName || 'cv').slice(0, 200);
  mimeType = String(mimeType || '');
  // Trust the file's CONTENT over its name/type (phones often send neither properly).
  const real = sniff(buffer);
  console.log(`upload: name="${fileName}" type="${mimeType}" size=${buffer.length} detected=${real?.kind || 'unknown'}`);
  if (real?.kind === 'doc-legacy') throw new HttpError(400, 'Old Word .doc files are not supported - please save it as .docx or PDF and try again.');
  if (real) {
    if (kindOf(fileName, '') !== real.kind) fileName = fileName.replace(/\.[a-z0-9]{1,5}$/i, '') + real.ext; // give it the right extension
    mimeType = '';
  } else if (!kindOf(fileName, mimeType)) {
    throw new HttpError(400, 'Please upload your CV as a PDF, Word document, text file or photo.');
  }
  const job = await store.getJob(req.uid);
  if (job?.state === 'processing' && !isStale(job)) {
    throw new HttpError(409, 'Your CV is still being read. Please wait a moment.');
  }
  // At most MAX_UPLOADS_A_DAY CV uploads a person a day: each one is read by the AI and rebuilds the
  // job list, so uploading over and over burns credits (owner 2026-12-16).
  const day = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
  const today = job?.uploadsDay === day ? job.uploadsToday || 0 : 0;
  if (today >= MAX_UPLOADS_A_DAY) throw new HttpError(429, `You've uploaded your CV ${today} times today. Please try again tomorrow.`);
  await store.setJob(req.uid, { state: 'processing', step: 'uploaded', fileName, error: null, uploadsDay: day, uploadsToday: today + 1 });
  // Laptop: run in the background; the app polls /cv/status.
  // Cloud: finish before replying (background work is paused after a reply there).
  if (process.env.K_SERVICE) await processCv(req.uid, { buffer, fileName, mimeType });
  else processCv(req.uid, { buffer, fileName, mimeType });
  res.status(202).json({ job: await store.getJob(req.uid) });
}

// Multipart upload (field "file") - used by tests and any web client.
router.post(
  '/upload',
  (req, res, next) =>
    upload.single('file')(req, res, (err) => {
      if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'That file is over 10 MB.' : 'Upload failed. Please try again.' });
      next();
    }),
  authed(async (req, res) => {
    const f = req.file;
    if (!f) throw new HttpError(400, 'Please choose your CV file.');
    await startUpload(req, res, {
      buffer: f.buffer,
      fileName: req.body?.fileName || f.originalname,
      mimeType: req.body?.mimeType || f.mimetype,
    });
  })
);

// Raw upload - what the phone app uses: the body is the file's bytes, the
// name/type come in headers. (Expo SDK 58's fetch can't send React Native-style
// FormData files, so the app sends raw bytes instead.)
router.post(
  '/upload-raw',
  express.raw({ type: () => true, limit: '11mb' }),
  authed(async (req, res) => {
    let fileName = 'cv';
    try {
      fileName = decodeURIComponent(req.get('x-file-name') || 'cv');
    } catch {}
    await startUpload(req, res, { buffer: Buffer.isBuffer(req.body) ? req.body : null, fileName, mimeType: req.get('x-file-type') });
  })
);

// Base64 upload - what the phone app uses: JSON { fileName, mimeType, data }.
// Reading the file as base64 on the phone is the most reliable path across
// Android/iOS file URIs in Expo Go.
router.post(
  '/upload-b64',
  authed(async (req, res) => {
    const data = String(req.body?.data || '').replace(/^data:[^;]+;base64,/, '');
    await startUpload(req, res, {
      buffer: data ? Buffer.from(data, 'base64') : null,
      fileName: req.body?.fileName,
      mimeType: req.body?.mimeType,
    });
  })
);

router.post('/photo', authed(async (req, res) => {
  const b64 = String(req.body?.image || '').replace(/^data:image\/\w+;base64,/, '');
  if (!b64) throw new HttpError(400, 'Please choose a photo.');
  if (!(await store.getProfile(req.uid))) throw new HttpError(404, 'Please upload your CV first.');
  let out;
  try {
    out = await sharp(Buffer.from(b64, 'base64')).rotate().resize(320, 320, { fit: 'cover', position: 'attention' }).jpeg({ quality: 82 }).toBuffer();
  } catch {
    throw new HttpError(400, "We couldn't use that photo. Please try another.");
  }
  await store.setPhoto(req.uid, `data:image/jpeg;base64,${out.toString('base64')}`);
  res.json({ cv: await publicCv(req.uid) });
}));

router.delete('/', authed(async (req, res) => {
  await store.wipeCv(req.uid);
  res.json({ cv: null });
}));

module.exports = router;
