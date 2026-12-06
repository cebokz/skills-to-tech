/**
 * processCv(uid, file) - the whole CV journey, run in the background after
 * upload. Progress is written to cvJobs/{uid} so the app can show real steps:
 *
 *   reading     -> text extracted (ingest.js); unreadable = stop with a message
 *   extracting  -> profile (profile.js) + Baseline pass 1 (baseline.js), in parallel
 *   validating  -> Baseline pass 2 + guards
 *   saving      -> profile, text and a new baseline version stored (store.js)
 *   done | failed
 *
 * Privacy: the AI only ever sees redacted text (redact.js). The photo pulled
 * from a .docx is used for the profile picture only - never for skills.
 */
const crypto = require('crypto');
const path = require('path');
const JSZip = require('jszip');
const sharp = require('sharp');
const store = require('./store');
const { extractText, UnreadableError } = require('./ingest');
const { redactSensitive, redactContact } = require('./redact');
const { buildProfile } = require('./profile');
const { runBaseline, NotACvError } = require('./baseline');
const { AiUnavailableError } = require('./ai');

/** First reasonably portrait/square image in a .docx = the profile photo. */
async function extractPhoto(buffer) {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const rels = (await zip.file('word/_rels/document.xml.rels')?.async('string')) || '';
    const doc = (await zip.file('word/document.xml')?.async('string')) || '';
    const relTarget = Object.fromEntries([...rels.matchAll(/Id="([^"]+)"[^>]*Target="(media\/[^"]+)"/g)].map((m) => [m[1], m[2]]));
    const ordered = [...doc.matchAll(/r:embed="([^"]+)"/g)].map((m) => relTarget[m[1]]).filter(Boolean);
    const all = Object.keys(zip.files).filter((f) => /^word\/media\/.+\.(jpe?g|png)$/i.test(f)).map((f) => f.slice(5));
    for (const target of [...new Set([...ordered, ...all])]) {
      const file = zip.file(`word/${target}`);
      if (!file) continue;
      const img = await file.async('nodebuffer');
      const meta = await sharp(img).metadata();
      const ratio = meta.width / meta.height;
      if (meta.width < 80 || meta.height < 80 || ratio < 0.55 || ratio > 1.45) continue; // skip logos/lines
      const out = await sharp(img).resize(320, 320, { fit: 'cover', position: 'attention' }).jpeg({ quality: 80 }).toBuffer();
      return `data:image/jpeg;base64,${out.toString('base64')}`;
    }
  } catch (e) {
    console.warn('photo extract failed:', e.message);
  }
  return null;
}

async function processCv(uid, { buffer, fileName, mimeType }) {
  const docId = crypto.randomUUID();
  const step = (s) => store.setJob(uid, { state: 'processing', step: s });
  try {
    await store.setJob(uid, { state: 'processing', step: 'reading', fileName, error: null, startedAt: Date.now() });

    const { text, method } = await extractText(buffer, fileName, mimeType);

    const ext = path.extname(fileName || '').toLowerCase() || '.bin';
    const storagePath = await store.saveOriginal(uid, docId, buffer, ext, mimeType || 'application/octet-stream');

    await step('extracting');
    const [profile, baseline, photo] = await Promise.all([
      buildProfile(redactSensitive(text)),
      runBaseline(redactContact(text), { onStep: (s) => s === 'validating' && step('validating') }),
      ext === '.docx' ? extractPhoto(buffer) : null,
    ]);

    await step('saving');
    const document = { docId, fileName, mimeType: mimeType || '', size: buffer.length, method, uploadedAt: Date.now() };
    await store.setDocument(uid, { ...document, storagePath });
    await store.saveText(uid, { docId, text, method });
    await store.saveProfile(uid, profile, photo);
    const version = await store.createVersion(uid, { ...baseline, document });

    await store.setJob(uid, { state: 'done', step: 'done', version, finishedAt: Date.now() });

    // Straight after the CV: rank live tech jobs for this person (Goal tab),
    // so they are ready - least effort first - when the user gets there.
    // Lazy require avoids a load-order cycle; never fails the CV itself.
    try {
      await require('../opportunity/generate').startRefresh(uid);
    } catch (e) {
      console.warn('[pipeline] could not start job ranking:', e.message);
    }
  } catch (e) {
    let msg = 'Something went wrong while reading your CV. Please try again.';
    if (e instanceof UnreadableError) msg = e.message;
    else if (e instanceof NotACvError) msg = "That document doesn't look like a CV. Please upload your CV.";
    else if (e instanceof AiUnavailableError) msg = 'Our CV reader is busy right now. Please try again in a minute.';
    console.error('processCv failed:', e);
    await store.setJob(uid, { state: 'failed', step: 'failed', error: msg, finishedAt: Date.now() }).catch(() => {});
  }
}

module.exports = { processCv, extractPhoto };
