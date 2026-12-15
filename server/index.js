/**
 * Auth server for the Expo app.
 *
 * Why a server? The Firebase admin key and the SMTP password must never ship
 * inside a phone app, so the steps that need them happen here:
 *
 *   Sign-up         POST /auth/signup/start   {firstName,lastName,username,email}
 *                     -> emails a 6-digit code
 *                   POST /auth/signup/verify  {email,code,password,agreeTerms:true,shareWithEmployers?}
 *                     -> code ok: creates the Firebase user + profile + username
 *   Forgot password POST /auth/reset/start    {email}        -> emails a code
 *                   POST /auth/reset/check    {email,code}   -> is the code right?
 *                   POST /auth/reset/verify   {email,code,newPassword} -> sets it
 *   Username check  GET  /auth/username-available?username=...
 *   Delete account  POST /auth/delete-account (Authorization: Bearer <idToken>)
 *                     (also deletes their CV, profile and every baseline)
 *   CV              /cv/*       - see cv.js (upload, status, profile, delete)
 *   Baseline        /baseline/* - see baseline-routes.js ("What do you already know?")
 *   Goal            /goal       - see goal-routes.js (tech roles vs. tech skills, skills in progress)
 *   Opportunities   /opportunities/* - opportunity-routes.js ("Your next move", Agent 2)
 *   Admin           /admin/*    - admin-routes.js (vacancy engine stats, run scraper; ADMIN_KEY)
 *                     -> required by Apple/Google for apps with sign-up
 *
 * Logging in is NOT done here: the app signs in directly with Firebase Auth
 * (email + password) once the account exists.
 *
 * Firestore layout
 *   users/{uid}              {firstName,lastName,username,email,createdAt}
 *   usernames/{username}     {uid}                 (makes usernames unique)
 *   otps/{purpose}:{email}   {hash,expiresAt,attempts,lastSentAt,data}
 *
 * Codes are stored only as an HMAC hash, expire after 10 minutes, allow 5
 * wrong tries, and can be re-sent at most once every 45 seconds.
 */
// .env = shared settings (also deployed to the cloud); .env.local = laptop-only
// (PORT, path to the admin key file). In the cloud, Firebase injects .env itself.
require('./netfix'); // slow-connection fix - must be first
require('dotenv').config({ path: require('path').join(__dirname, '.env'), quiet: true });
require('dotenv').config({ path: require('path').join(__dirname, '.env.local'), quiet: true });

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

// ---------------------------------------------------------------- setup ----
const env = process.env;
const APP_NAME = env.APP_NAME || 'Skills to Tech';
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_MS = 45 * 1000;

// Laptop: admin key file (ADMIN_KEY_FILE in .env.local). Cloud: built-in service account.
const keyFile = env.ADMIN_KEY_FILE && path.resolve(__dirname, env.ADMIN_KEY_FILE);
const KEY = keyFile && fs.existsSync(keyFile) ? require(keyFile) : null;
const PROJECT_ID = KEY?.project_id || env.GCLOUD_PROJECT || JSON.parse(env.FIREBASE_CONFIG || '{}').projectId || 'eduapp-5aa3d';
process.env.FIREBASE_BUCKET = process.env.FIREBASE_BUCKET || `${PROJECT_ID}.firebasestorage.app`;
initializeApp({ ...(KEY ? { credential: cert(KEY) } : {}), storageBucket: process.env.FIREBASE_BUCKET });
const auth = getAuth();
const db = getFirestore();

// email goes through mail.js (two ports, short timeouts - see there)
const { sendMail } = require('./mail');

// ------------------------------------------------------------ helpers ------
/** A user-facing error: message is safe to show in the app. */
class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const cleanEmail = (e) =>
  String(e || '')
    .trim()
    .toLowerCase();
const cleanUsername = (u) =>
  String(u || '')
    .trim()
    .toLowerCase();
const cleanName = (n) =>
  String(n || '')
    .trim()
    .replace(/\s+/g, ' ');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-z0-9_.]{3,20}$/;

function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) {
    throw new AppError(400, 'Password must be at least 8 characters.');
  }
}

function checkEmail(email) {
  if (!EMAIL_RE.test(email)) throw new AppError(400, 'Please enter a valid email address.');
}

function checkUsername(username) {
  if (!USERNAME_RE.test(username)) {
    throw new AppError(400, 'Username: 3-20 characters, letters, numbers, _ or . only.');
  }
}

async function emailTaken(email) {
  try {
    await auth.getUserByEmail(email);
    return true;
  } catch (e) {
    if (e.code === 'auth/user-not-found') return false;
    throw e;
  }
}

async function usernameTaken(username) {
  return (await db.doc(`usernames/${username}`).get()).exists;
}

const hashCode = (purpose, email, code) => crypto.createHmac('sha256', env.OTP_SECRET).update(`${purpose}:${email}:${code}`).digest('hex');

const otpRef = (purpose, email) => db.doc(`otps/${purpose}:${email}`);

/** Create a fresh code, store its hash, and email it. */
async function sendOtp(purpose, email, data = {}) {
  const ref = otpRef(purpose, email);
  const existing = await ref.get();
  if (existing.exists && Date.now() - existing.get('lastSentAt') < OTP_RESEND_MS) {
    throw new AppError(429, 'Please wait a few seconds before asking for another code.');
  }

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  await ref.set({
    hash: hashCode(purpose, email, code),
    expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0,
    lastSentAt: Date.now(),
    data,
  });

  const what = purpose === 'signup' ? 'finish creating your account' : 'reset your password';
  try {
    await sendMail({
      to: email,
      subject: `${code} is your ${APP_NAME} code`,
      text: `Your ${APP_NAME} code is ${code}\n\nEnter it in the app to ${what}. It expires in 10 minutes.\n\nIf you did not ask for this, you can ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;text-align:center">
      <h2 style="margin:0 0 8px">${APP_NAME}</h2>
      <p style="color:#555">Enter this code in the app to ${what}.</p>
      <div style="font-size:36px;letter-spacing:8px;font-weight:bold;margin:24px 0">${code}</div>
      <p style="color:#999;font-size:13px">It expires in 10 minutes. If you did not ask for this, ignore this email.</p>
    </div>`,
    });
  } catch (e) {
    console.error('[otp] email failed', e.code || '', e.message);
    await ref.delete().catch(() => {}); // so "send again" isn't blocked
    throw new AppError(503, "We couldn't send the email right now. Please try again in a minute.");
  }
}

/**
 * Check a code. Wrong codes count towards the attempt limit.
 * consume=true deletes the code on success so it can't be used twice.
 * Returns the `data` saved with the code.
 */
async function checkOtp(purpose, email, code, consume) {
  const ref = otpRef(purpose, email);
  const snap = await ref.get();
  const bad = new AppError(400, 'That code is not right. Please check and try again.');
  if (!snap.exists) throw new AppError(400, 'Code expired. Please ask for a new one.');

  const otp = snap.data();
  if (Date.now() > otp.expiresAt) {
    await ref.delete();
    throw new AppError(400, 'Code expired. Please ask for a new one.');
  }
  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    await ref.delete();
    throw new AppError(400, 'Too many wrong tries. Please ask for a new code.');
  }

  const given = Buffer.from(hashCode(purpose, email, String(code || '').trim()), 'hex');
  const stored = Buffer.from(otp.hash, 'hex');
  if (!crypto.timingSafeEqual(given, stored)) {
    await ref.update({ attempts: FieldValue.increment(1) });
    throw bad;
  }
  if (consume) await ref.delete();
  return otp.data || {};
}

/** Wrap async route handlers so thrown errors become JSON responses. */
const route = (fn) => (req, res) =>
  fn(req, res).catch((e) => {
    if (e instanceof AppError) return res.status(e.status).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

// ------------------------------------------------------------- routes ------
const app = express();
// Live, per-user data: never let anything answer "304 not modified" or cache it.
// (Phones got empty 304 replies and the app waited forever.)
app.set('etag', false);
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
// One log line per request (method, path, status, time, caller) - for debugging the phone connection.
app.use((req, res, next) => {
  const t0 = Date.now();
  res.on('finish', () =>
    console.log(
      `${new Date().toISOString().slice(11, 19)} ${req.method} ${req.originalUrl.split('?')[0]} -> ${res.statusCode} (${Date.now() - t0}ms) from ${req.ip}`,
    ),
  );
  next();
});
// CV routes (server/cv.js). Mounted first with a bigger body limit because
// profile photos are sent as base64.
app.use('/cv', express.json({ limit: '15mb' }), require('./cv'));
app.use('/baseline', express.json({ limit: '50kb' }), require('./baseline-routes'));
app.use('/goal', express.json({ limit: '5kb' }), require('./goal-routes'));
app.use('/opportunities', express.json({ limit: '5kb' }), require('./opportunity-routes'));
app.use('/plan', express.json({ limit: '15mb' }), require('./plan-routes')); // ATS checklist + certificate upload
app.use('/export', express.json({ limit: '300kb' }), require('./export-routes')); // CV as Word (.docx)
app.use('/account', express.json({ limit: '5kb' }), require('./account-routes')); // settings, AI consent, /account/legal/* pages
app.use('/admin', require('./admin-routes'));
app.use('/j', require('./share-routes')); // public job link: open the app or get it (shared on WhatsApp)
app.use('/i', require('./partner-routes').publicRouter); // accountability-partner invite link
app.use('/p', require('./share-pages')); // share links on the brand poster: free certs, compete with me
app.use('/partners', express.json({ limit: '5kb' }), require('./partner-routes')); // My friends (accountability partners)
app.use('/leaderboard', express.json({ limit: '2kb' }), require('./leaderboard-routes')); // monthly leaderboard - win R1000
app.use('/cert-goals', express.json({ limit: '15mb' }), require('./cert-goal-routes')); // free certs/badges someone is going for + AI-checked proof (points)
app.use('/vouchers', require('./vouchers/routes')); // free exam vouchers from official websites (public)
// AI job matching takes whole adverts and dropped files (PDF/Word/photo, base64) - bigger limit for that path only
app.use('/recruiters/api/match', express.json({ limit: '12mb' }));
app.use('/recruiters/api/jobs', express.json({ limit: '100kb' })); // job specs
app.use('/recruiter-jobs', express.json({ limit: '5kb' }), require('./recruiter-jobs').appRouter); // jobs posted by recruiters, in the app (preview builds only)
app.use('/recruiters/api', express.json({ limit: '5kb' }), require('./recruiter-routes')); // invite-only recruiter search (hosting/recruiters/)
app.use(express.json({ limit: '20kb' }));

app.get('/health', (req, res) => res.json({ ok: true }));

app.get(
  '/auth/username-available',
  route(async (req, res) => {
    const username = cleanUsername(req.query.username);
    if (!USERNAME_RE.test(username)) return res.json({ available: false, valid: false });
    res.json({ available: !(await usernameTaken(username)), valid: true });
  }),
);

app.post(
  '/auth/signup/start',
  route(async (req, res) => {
    const firstName = cleanName(req.body.firstName);
    const lastName = cleanName(req.body.lastName);
    const username = cleanUsername(req.body.username);
    const email = cleanEmail(req.body.email);

    if (!firstName || !lastName) throw new AppError(400, 'Please enter your name and surname.');
    checkUsername(username);
    checkEmail(email);
    if (await emailTaken(email)) throw new AppError(409, 'This email already has an account. Please log in.');
    if (await usernameTaken(username)) throw new AppError(409, 'That username is taken. Try another one.');

    await sendOtp('signup', email, { firstName, lastName, username });
    res.json({ ok: true });
  }),
);

app.post(
  '/auth/signup/verify',
  route(async (req, res) => {
    const email = cleanEmail(req.body.email);
    checkPassword(req.body.password);
    // the Terms and Conditions step (app: (auth)/terms.js) is required; employer sharing is optional
    if (req.body.agreeTerms !== true) throw new AppError(400, 'Please go back and accept the Terms and Conditions.');
    const { firstName, lastName, username } = await checkOtp('signup', email, req.body.code, false);

    // Claim the username first (atomic), then create the login.
    const nameRef = db.doc(`usernames/${username}`);
    await db.runTransaction(async (tx) => {
      if ((await tx.get(nameRef)).exists) {
        throw new AppError(409, 'That username was just taken. Please go back and pick another.');
      }
      tx.set(nameRef, { uid: null, email });
    });

    let user;
    try {
      user = await auth.createUser({
        email,
        password: req.body.password,
        displayName: `${firstName} ${lastName}`,
        emailVerified: true, // they proved it with the code
      });
    } catch (e) {
      await nameRef.delete(); // give the username back
      if (e.code === 'auth/email-already-exists') {
        throw new AppError(409, 'This email already has an account. Please log in.');
      }
      if (e.code === 'auth/invalid-password') checkPassword('');
      throw e;
    }

    await db
      .batch()
      .set(nameRef, { uid: user.uid })
      .set(db.doc(`users/${user.uid}`), {
        firstName,
        lastName,
        username,
        email,
        createdAt: FieldValue.serverTimestamp(),
        ...(await require('./account-routes').recordAgreement(user.uid, { shareWithEmployers: req.body.shareWithEmployers === true })),
      })
      .commit();
    await otpRef('signup', email).delete();
    res.json({ ok: true });
  }),
);

app.post(
  '/auth/reset/start',
  route(async (req, res) => {
    const email = cleanEmail(req.body.email);
    checkEmail(email);
    // Only email a code if the account exists, but always answer the same way
    // so nobody can use this to find out who has an account.
    if (await emailTaken(email)) await sendOtp('reset', email);
    res.json({ ok: true });
  }),
);

app.post(
  '/auth/reset/check',
  route(async (req, res) => {
    await checkOtp('reset', cleanEmail(req.body.email), req.body.code, false);
    res.json({ ok: true });
  }),
);

app.post(
  '/auth/reset/verify',
  route(async (req, res) => {
    const email = cleanEmail(req.body.email);
    checkPassword(req.body.newPassword);
    await checkOtp('reset', email, req.body.code, true);
    const user = await auth.getUserByEmail(email);
    await auth.updateUser(user.uid, { password: req.body.newPassword });
    await auth.revokeRefreshTokens(user.uid); // log out other devices
    res.json({ ok: true });
  }),
);

app.post(
  '/auth/delete-account',
  route(async (req, res) => {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    let uid;
    try {
      ({ uid } = await auth.verifyIdToken(token));
    } catch {
      throw new AppError(401, 'Please log in again.');
    }
    const profile = await db.doc(`users/${uid}`).get();
    await require('./partner-routes').forgetPartners(uid); // unlink accountability partners, drop the invite link
    await require('./leaderboard-routes').forgetEntries(uid); // off every monthly leaderboard
    await require('./recruiter-routes').forgetViews(uid); // record of recruiters who opened their CV
    await require('./recruiter-jobs').forgetInterest(uid); // "I'm interested" on recruiters' jobs
    await require('./engine/store').wipeCv(uid); // CV file, text, profile, all baselines
    // their opportunities (incl. cached matches) and learning plans
    const matches = await db.collection(`opportunities/${uid}/matches`).get();
    await Promise.all(matches.docs.map((d) => d.ref.delete()));
    const plans = await db.collection('learningPlans').where('userId', '==', uid).get();
    await Promise.all(plans.docs.map((d) => d.ref.delete()));
    const batch = db
      .batch()
      .delete(db.doc(`users/${uid}`))
      .delete(db.doc(`opportunities/${uid}`))
      .delete(db.doc(`opportunityJobs/${uid}`));
    if (profile.exists) batch.delete(db.doc(`usernames/${profile.get('username')}`));
    await batch.commit();
    // certificates of completion (Storage files + small Firestore copies) and ratings
    await require('firebase-admin/storage')
      .getStorage()
      .bucket()
      .deleteFiles({ prefix: `certificates/${uid}/` })
      .catch(() => {});
    const extra = await Promise.all([
      db.collection('certificateFiles').where('uid', '==', uid).get(),
      db.collection('applicationFeedback').where('uid', '==', uid).get(),
      db.collection('jobPlans').where('uid', '==', uid).get(),
    ]);
    await Promise.all(extra.flatMap((q) => q.docs.map((d) => d.ref.delete())));
    await auth.deleteUser(uid);
    res.json({ ok: true });
  }),
);

module.exports = { app };

// Laptop: `node index.js` serves on the local network. (In the cloud,
// functions.js wraps the same app.)
if (require.main === module) {
  // recruiter funnel: load the free meaning model and the search index at start, not on a recruiter's first search
  require('./engine/embed').warm().catch(() => {});
  require('./candidate-index').pull().catch(() => {});
  const PORT = Number(env.PORT || 4000);
  app.listen(PORT, '0.0.0.0', () => console.log(`Server on http://0.0.0.0:${PORT}`));
}
