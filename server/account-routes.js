/**
 * Account settings + the public legal pages the app stores need
 * (owner 2026-12-05: "ready for the Apple App Store and Play Store").
 *
 * Signed in (Bearer token):
 *   GET  /account            -> { emailAlerts, aiConsentAt, shareWithEmployers, shareConsentAt }
 *   PUT  /account            { emailAlerts?: bool, shareWithEmployers?: bool } -> same
 *        shareWithEmployers (owner 2026-12-05): OPT-IN, off by default. When on,
 *        we may share the user's CV with employers/recruiters for opportunities.
 *        POPIA s11: consent must be voluntary, specific and informed, so each
 *        yes/no is logged in users/{uid}/consents with the wording version.
 *        Find opted-in users: users where shareWithEmployers == true.
 *   POST /account/ai-consent { agree: true }              -> same
 *        Apple 5.1.2(i): the user must agree BEFORE personal data (the CV,
 *        certificates) is sent to a third-party AI service. CV uploads are
 *        refused until this is recorded (cv.js requireAiConsent).
 *
 * Public web pages (for the store listings and the Settings screen):
 *   GET  /legal/privacy   Privacy Policy
 *   GET  /legal/terms     Terms of Use
 *   GET  /legal/support   Support / contact
 *   GET  /legal/delete    How to delete your account (Google Play Delete account URL)
 * Plain words, POPIA-minded. Contact: SUPPORT_EMAIL (else MAIL_FROM's
 * address) and OPERATOR_NAME in server/.env. NOT legal advice - have the
 * texts reviewed before a public launch.
 */
const express = require('express');
const { getFirestore } = require('firebase-admin/firestore');
const { authed, HttpError } = require('./http');
const { esc, APP_NAME } = require('./mail');

const router = express.Router();
const db = () => getFirestore();
const userRef = (uid) => db().doc(`users/${uid}`);

async function settings(uid) {
  const s = await userRef(uid).get();
  return {
    emailAlerts: s.get('emailAlerts') !== false,
    aiConsentAt: s.get('aiConsentAt') || null,
    shareWithEmployers: s.get('shareWithEmployers') === true,
    shareConsentAt: s.get('shareConsentAt') || null,
    termsAcceptedAt: s.get('termsAcceptedAt') || null,
    termsVersion: s.get('termsVersion') || null,
  };
}

/**
 * The Terms + Privacy agreement and the optional employer-sharing choice, as
 * Firestore fields for users/{uid}, and a dated record of each in
 * users/{uid}/consents (proof of consent). Used at sign-up (index.js) and by
 * POST /account/terms for accounts made before the agreement step existed.
 */
async function recordAgreement(uid, { shareWithEmployers = false } = {}) {
  const at = Date.now();
  const log = userRef(uid).collection('consents');
  await Promise.all([
    log.add({ kind: 'terms', agree: true, wording: TERMS_VERSION, at }),
    log.add({ kind: 'shareWithEmployers', agree: !!shareWithEmployers, wording: SHARE_WORDING_VERSION, at }),
  ]);
  return { termsAcceptedAt: at, termsVersion: TERMS_VERSION, shareWithEmployers: !!shareWithEmployers, shareConsentAt: shareWithEmployers ? at : null };
}

/** Throws 403 unless the user agreed to AI processing (used by cv.js). */
async function requireAiConsent(uid) {
  if (!(await userRef(uid).get()).get('aiConsentAt')) throw new HttpError(403, 'Please agree to how we use AI to read your CV first.');
}

/** Does this user want job emails? (daily alerts, closing reminders, closed jobs) */
async function wantsEmail(uid) {
  return (await userRef(uid).get()).get('emailAlerts') !== false;
}

router.get(
  '/',
  authed(async (req, res) => res.json(await settings(req.uid))),
);

router.put(
  '/',
  authed(async (req, res) => {
    const { emailAlerts, shareWithEmployers } = req.body || {};
    const patch = {};
    if (typeof emailAlerts === 'boolean') patch.emailAlerts = emailAlerts;
    if (typeof shareWithEmployers === 'boolean') {
      patch.shareWithEmployers = shareWithEmployers;
      patch.shareConsentAt = shareWithEmployers ? Date.now() : null;
      // keep a record of every yes / no (proof of consent)
      await userRef(req.uid)
        .collection('consents')
        .add({ kind: 'shareWithEmployers', agree: shareWithEmployers, wording: SHARE_WORDING_VERSION, at: Date.now() });
    }
    if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing to change.');
    await userRef(req.uid).set(patch, { merge: true });
    res.json(await settings(req.uid));
  }),
);

// accounts made before sign-up asked for the agreement: asked once in the app
router.post(
  '/terms',
  authed(async (req, res) => {
    if (req.body?.agree !== true) throw new HttpError(400, 'Please tick "I agree" to continue.');
    await userRef(req.uid).set(await recordAgreement(req.uid, { shareWithEmployers: req.body.shareWithEmployers === true }), { merge: true });
    res.json(await settings(req.uid));
  }),
);

router.post(
  '/ai-consent',
  authed(async (req, res) => {
    if (req.body?.agree !== true) throw new HttpError(400, 'Please tap "I agree" to continue.');
    await userRef(req.uid).set({ aiConsentAt: Date.now() }, { merge: true });
    res.json(await settings(req.uid));
  }),
);

// ---- public pages -----------------------------------------------------------

const contact = () => process.env.SUPPORT_EMAIL || (String(process.env.MAIL_FROM || '').match(/[^\s<>"]+@[^\s<>"]+/) || [''])[0];
const operator = () => process.env.OPERATOR_NAME || APP_NAME;
const UPDATED = '13 December 2026';
const TERMS_VERSION = '2026-12-13'; // = UPDATED; bump both when the Terms or Privacy Policy change
const SHARE_WORDING_VERSION = '2026-12-13'; // 2026-12-13: recruiter dashboard (search, learning progress, AI matching) // bump when the app's share-consent text changes

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} - ${esc(APP_NAME)}</title>
<style>
  body { font-family: -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color: #101014; line-height: 1.6; max-width: 720px; margin: 0 auto; padding: 24px 20px 64px; }
  h1 { font-size: 28px; margin: 8px 0 4px; } h2 { font-size: 19px; margin-top: 28px; }
  .muted { color: #667085; font-size: 14px; } a { color: #005BEB; } li { margin-bottom: 6px; }
  .brand { font-weight: 700; color: #005BEB; letter-spacing: .5px; }
</style></head><body><div class="brand">${esc(APP_NAME)}</div><h1>${esc(title)}</h1><p class="muted">Last updated: ${UPDATED}</p>${body}</body></html>`;
}

const mail = () => (contact() ? `<a href="mailto:${esc(contact())}">${esc(contact())}</a>` : 'the contact details in the app');

router.get('/legal/privacy', (req, res) =>
  res.type('html').send(
    page(
      'Privacy Policy',
      `<p>${esc(APP_NAME)} ("we") helps you find tech jobs that match your skills and the courses that get you there. This policy explains, in plain words, what we collect, why, who helps us, and your rights. ${esc(operator())} is responsible for your information.</p>
<h2>What we collect</h2><ul>
<li><b>Account:</b> your name, username and email address, and a secure password (we never see your password itself).</li>
<li><b>Your CV:</b> the file you upload, the text in it, your photo if you add one, and the skills we find in it.</li>
<li><b>Your job plans:</b> jobs you shortlist, the courses you add, certificates of completion you upload, links you add (e.g. GitHub), the tailored CVs we make, and your ratings and application results.</li>
<li><b>Competitions (only if you join):</b> your points, and your first name, surname initial and town, which other users see on the leaderboard. Joining is optional and you can leave at any time.</li>
<li><b>Basic technical data:</b> server logs (time, request, IP address) used to keep the service working and safe.</li></ul>
<p>We do not collect your location, contacts, or advertising IDs, and we do not show ads.</p>
<h2>Why we use it</h2><ul>
<li>To read your CV and show your skills.</li><li>To match you with tech jobs and recommend courses.</li>
<li>To check your certificates and make CVs tailored to a job.</li>
<li>If you join a competition: to show your points and place on the leaderboard and to pick the winner.</li>
<li>If you agree: to let recruiters and employers we invite find you, see your profile and learning progress, and view your CV about opportunities.</li>
<li>To email you about new matching jobs, jobs closing soon, and jobs that close (you can turn these off in Settings).</li>
<li>To keep your account safe and fix problems.</li></ul>
<p>We never share your CV with employers unless you turn that on.</p>
<h2>Who helps us (service providers)</h2><ul>
<li><b>AI processing - DeepSeek.</b> With your permission (asked in the app before your first CV upload), the text of your CV and certificates, and job details, are sent to DeepSeek's AI service to read your skills, check certificates and tailor your CV. DeepSeek may process this outside South Africa. You can withdraw permission by deleting your CV or your account.</li>
<li><b>AI processing - Anthropic (only if you share your CV with recruiters).</b> When a recruiter looks for people for a job, a summary of your profile and CV, with your name, email, phone number, ID number and links removed, is sent to Anthropic's Claude AI to rank and assess candidates against that job. Anthropic may process this outside South Africa. Turning off <b>Share my CV with recruiters</b> stops this.</li>
<li><b>Google Firebase / Google Cloud</b> stores your account and data and runs our servers (United States).</li>
<li><b>Our email provider</b> sends the emails we send you.</li>
<li><b>Employers and recruiters - only if you say yes.</b> When you sign up (or later in Settings) you can choose <b>Share my CV with recruiters</b>. It is off unless you say yes. If it is on, recruiters and employers we invite can find you in searches and see your profile <b>without your contact details</b>: your first name and surname initial, headline, town, experience, skills, job titles, qualifications, courses you have finished or are doing on ${esc(APP_NAME)}, the kinds of jobs you are working towards, and when you last used the app. If they open your full CV, they also see your full name, email and phone number, and we keep a record each time this happens. They may contact you directly. Once they have your CV, their own privacy policy applies to it. You can turn this off at any time; we then stop sharing from that moment (we cannot take back a CV already opened or downloaded).</li>
<li><b>Job adverts</b> come from public job websites. When you tap Apply, you go to the employer's own website, which has its own privacy policy.</li></ul>
<p>Some of these providers are outside South Africa. We only share what they need to do their job.</p>
<h2>How long we keep it</h2>
<p>We keep your information while you have an account. When you delete your CV, we delete the CV file, its text, your skills and your job plans. When you delete your account (Settings &rarr; Delete my account), we delete everything linked to it, including certificates. Backups and logs are removed within 30 days.</p>
<h2>Your rights</h2>
<p>Under the Protection of Personal Information Act (POPIA) and similar laws you may ask to see, correct or delete your information, object to how we use it, and complain to the Information Regulator of South Africa (<a href="https://inforegulator.org.za">inforegulator.org.za</a>). Most of this you can do in the app: edit your skills, replace or delete your CV, and delete your account. For anything else, email ${mail()}.</p>
<h2>Children</h2><p>${esc(APP_NAME)} is for people aged 16 and older.</p>
<h2>Security</h2><p>Your data is sent over encrypted connections (HTTPS) and stored with access controls. No system is perfectly safe, so tell us straight away if you think your account was misused.</p>
<h2>Changes</h2><p>If we change this policy, we will update the date above and tell you in the app if the change is important.</p>
<h2>Contact</h2><p>${mail()}</p>`,
    ),
  ),
);

router.get('/legal/terms', (req, res) =>
  res.type('html').send(
    page(
      'Terms and Conditions',
      `<p>These terms are an agreement between you and ${esc(operator())} ("we", "us") about using ${esc(APP_NAME)} (the app and its website pages). By creating an account or using the app, you agree to them. Please read them. If you do not agree, do not use the app.</p>
<h2>1. What ${esc(APP_NAME)} does</h2>
<p>We read your CV, show your skills, list tech jobs from public job websites that may match you, recommend courses, check certificates you upload, and make CVs tailored to a job. If you choose, we may also share your CV with employers (section 6).</p>
<p>We are not an employer or a recruitment agency that places you in a job. We cannot promise you an interview, an offer, or a job.</p>
<h2>2. Who can use it</h2><ul>
<li>You must be 16 or older.</li>
<li>Give true details when you sign up, and keep them up to date.</li>
<li>One account per person. Keep your password safe; you are responsible for what happens in your account. Tell us straight away if you think someone else used it.</li></ul>
<h2>3. Your content</h2><ul>
<li>Your content is your CV, photo, certificates, links and anything else you add. You keep ownership of it.</li>
<li>You give us permission to store and use it to run the app for you and, if you say yes, to share it with recruiters (section 6), as our <a href="privacy">Privacy Policy</a> explains. This includes sending it to our AI provider after you agree in the app.</li>
<li>Only add content that is true and that you have the right to use. Never upload someone else's CV or certificates, fake certificates, or anything illegal, harmful or offensive.</li>
<li>Links you add (for example GitHub) must be your own work and safe to open.</li></ul>
<h2>4. AI results</h2>
<p>Skills, job matches, course advice and tailored CVs are made with the help of AI and can be wrong or incomplete. We do not add facts you did not give us, but you must check your CV before you send it. You are responsible for what you send to employers.</p>
<h2>5. Jobs, courses and other websites</h2>
<p>Job adverts, courses and Apply links belong to other websites. We do not control them and we are not responsible for their content, costs, or decisions. Always check the details on the employer's or course provider's own website. Never pay anyone to get a job; tell us if an advert asks you to.</p>
<h2>6. Sharing your CV with recruiters (optional - you can take it back)</h2><ul>
<li>This is your choice. It is off unless you tick <b>Yes, share my CV with recruiters</b> when you sign up, or turn on <b>Share my CV with recruiters</b> in Settings.</li>
<li>If it is on, recruiters and employers we invite can find you, see your profile and learning progress (courses finished or in progress, and the kinds of jobs you are working towards), and open your CV with your name, email and phone number. They may contact you. Our <a href="privacy">Privacy Policy</a> lists exactly what they see and that an AI (Anthropic's Claude) helps them rank candidates, without your contact details.</li>
<li>Employers make their own decisions. We are not responsible for what they do with your CV or how they treat you, and their own privacy policy applies once they have it.</li>
<li><b>You can withdraw your consent at any time</b>: Settings &rarr; turn off <b>Share my CV with recruiters</b>. We stop sharing from that moment, but we cannot take back a CV already opened or downloaded. Saying no or withdrawing never affects anything else in the app.</li></ul>
<h2>7. Fair use</h2>
<p>Do not misuse the app. For example: do not try to break, overload or hack it; do not copy our job data or content in bulk or with automated tools; do not pretend to be someone else; do not use it to send spam. We may limit, suspend or close an account that breaks these terms, and we will tell you why where we can.</p>
<h2>8. Cost</h2>
<p>${esc(APP_NAME)} is free to use right now. If we ever add paid features, we will tell you the price clearly first and you will choose whether to pay. Courses on other websites may have their own costs.</p>
<h2>9. Our content</h2>
<p>The app, its design, name and logo belong to us. You may use the app for your own job search only.</p>
<h2>10. Changes to the app and these terms</h2>
<p>We may improve, change, pause or stop parts of the app. We may update these terms; the date at the top shows the latest version, and we will tell you in the app if a change is important. If you keep using the app after a change, you accept the new terms.</p>
<h2>11. Ending your account</h2>
<p>You can delete your account at any time: Settings &rarr; Delete my account. This deletes your data as our Privacy Policy explains. If we close the app, we will tell you first where we can.</p>
<h2>12. Liability</h2>
<p>We work hard to keep the app correct and working, but it is provided "as is" and "as available". To the extent the law allows, we are not liable for indirect or consequential loss, such as a missed job, lost income, or an employer's decision. Nothing in these terms limits your rights under the Consumer Protection Act 68 of 2008 or other law that cannot be excluded.</p>
<h2>13. Law and disputes</h2>
<p>These terms are governed by the laws of the Republic of South Africa. If you have a complaint, please email us first and we will try to solve it within 14 days.</p>
<h2>14. Apple and Google</h2>
<p>If you got the app from the Apple App Store or Google Play, these terms are between you and us, not Apple or Google. Apple and Google are not responsible for the app or its support. Their store rules also apply to you.</p>
<h2>15. Contact</h2><p>${mail()}</p>`,
    ),
  ),
);

// Google Play "Delete account URL": steps first, then what is deleted / kept.
router.get('/legal/delete', (req, res) =>
  res.type('html').send(
    page(
      'Delete your account',
      `<p>This page explains how to delete your ${esc(APP_NAME)} account and the data linked to it. ${esc(APP_NAME)} is made by ${esc(operator())}.</p>
<h2>Delete it in the app (fastest)</h2><ol>
<li>Open ${esc(APP_NAME)} and sign in.</li>
<li>Go to <b>My CV</b> and tap the <b>gear icon</b> (Settings).</li>
<li>Tap <b>Delete my account</b> and confirm.</li></ol>
<p>Your account is deleted straight away.</p>
<h2>Can't use the app?</h2>
<p>Email ${mail()} from the email address on your account, with the subject <b>Delete my account</b>. We will delete it within 7 days and email you when it is done.</p>
<h2>What is deleted</h2><ul>
<li>Your account: name, username, email address and password.</li>
<li>Your CV file, its text, your photo and your skills.</li>
<li>Your job plans: shortlisted jobs, courses, uploaded certificates, links, tailored CVs, ratings and application results.</li>
<li>Your settings and consent choices.</li></ul>
<h2>What is kept, and for how long</h2><ul>
<li>Backups and server logs are removed within <b>30 days</b>.</li>
<li>If you turned on <b>Share my CV with recruiters</b>, a CV already sent to an employer or recruiter is held by them under their own privacy policy. We cannot take it back.</li></ul>
<h2 id="some-data">Delete only some data</h2>
<p>You can delete just your CV (and the skills and job plans made from it) without deleting your account: in the app, open <b>My CV</b> and delete or replace it.</p>
<p><a href="privacy">Privacy Policy</a> &middot; <a href="terms">Terms and Conditions</a> &middot; <a href="support">Support</a></p>`,
    ),
  ),
);

router.get('/legal/support', (req, res) =>
  res.type('html').send(
    page(
      'Support',
      `<p>Need help with ${esc(APP_NAME)}? Email us at ${mail()} and we will reply within 2 working days.</p>
<h2>Common questions</h2>
<p><b>How do I delete my account?</b><br>Open the app, tap the gear icon on My CV, then <b>Delete my account</b>. Everything linked to your account is deleted.</p>
<p><b>How do I stop recruiters getting my CV?</b><br>Settings &rarr; turn off <b>Share my CV with recruiters</b>.</p>
<p><b>How do I stop the emails?</b><br>Settings &rarr; turn off <b>Job emails</b>.</p>
<p><b>My CV was read wrongly.</b><br>Upload a clearer copy (PDF or Word works best), or edit your skills on the Baseline page.</p>
<p><b>My certificate was not accepted.</b><br>Make sure it is a certificate of completion with your name on it, for the course you chose.</p>
<p><a href="privacy">Privacy Policy</a> &middot; <a href="terms">Terms and Conditions</a></p>`,
    ),
  ),
);

module.exports = router;
module.exports.requireAiConsent = requireAiConsent;
module.exports.wantsEmail = wantsEmail;
module.exports.recordAgreement = recordAgreement;
