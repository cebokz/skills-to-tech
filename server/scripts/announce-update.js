/**
 * One email to every user: "update the app - here's what's new in 1.1.0" (owner 2026-12-16:
 * "send an email to everyone telling them to update their app... there has to be a reason why they
 * would update"). THIS COMPUTER ONLY (server/scripts is never deployed).
 *
 *   node server/scripts/announce-update.js            preview: who would get it + the email, sends NOTHING
 *   node server/scripts/announce-update.js --test me@example.com   send ONE copy to that address
 *   node server/scripts/announce-update.js --send     send to everyone (asks nothing - run only after the owner's OK)
 *
 * Who: every account with an email, EXCEPT people who turned off Settings -> Job emails (emailAlerts
 * false), the App Store review account, and anyone already sent this one (users/{uid}.announced has
 * ID) - so running --send twice never emails anyone twice. Same mail server and footer ("to stop
 * these emails...") as the job alerts (mail.js). One email every 1.5 s.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const KEY = require('../secrets/firebase-admin.json');
initializeApp({ credential: cert(KEY) });
const db = getFirestore();
const { sendMail, esc, APP_NAME } = require('../mail');

const ID = 'update-1.1.0';
const SKIP_EMAILS = new Set(['appreview@umncube.co.za']);
const PLAY = 'https://play.google.com/store/apps/details?id=za.co.umncube.skillstotech';
const APPLE = 'https://apps.apple.com/app/id6844166847';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function email(first) {
  const subject = 'Your CV just got a future - update Skills to Tech';
  const hi = first ? `Hi ${first},` : 'Hi,';
  const points = [
    ['See your future CV', 'Add a course and see exactly how your CV will read when you finish it - and the deadline to get there.'],
    ['Free tech certificates', 'Official exams and badges from big tech companies like Oracle and Cisco, that usually cost thousands - free right now, with the steps to get them.'],
    ['Win cash', 'Our competitions are coming: earn points for every certificate, badge and course you finish. One winner takes the prize.'],
    ['Every job in one list', 'All the tech jobs that match you, how close you are to each one, and the free courses that close the gap.'],
    ['Share with one tap', 'Send a job, a free certificate or a challenge to a friend as a ready-made poster.'],
  ];
  const text = [
    hi,
    'A new version of Skills to Tech is out, and it does a lot more for you.',
    ...points.map(([h, t]) => `- ${h}: ${t}`),
    `Update now - open the Play Store or App Store, search "Skills to Tech" and tap Update.\nAndroid: ${PLAY}\niPhone: ${APPLE}`,
    'Already updated? Open the app and add a course - your future CV is waiting.',
    `- The ${APP_NAME} team`,
  ].join('\n\n');
  const btn = (href, label) =>
    `<a href="${href}" style="display:inline-block;background:#005BEB;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:24px;margin:4px 6px 4px 0">${label}</a>`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#101014;line-height:1.5">
      <h2 style="margin:0 0 16px">${esc(APP_NAME)}</h2>
      <p>${esc(hi)}</p>
      <p>A new version of ${esc(APP_NAME)} is out, and it does a lot more for you.</p>
      ${points.map(([h, t]) => `<p style="margin:0 0 12px"><b>${esc(h)}</b><br>${esc(t)}</p>`).join('\n      ')}
      <p style="margin-top:20px"><b>Update now</b> - it takes a minute:</p>
      <p>${btn(PLAY, 'Update on Android')}${btn(APPLE, 'Update on iPhone')}</p>
      <p>Already updated? Open the app and add a course - your future CV is waiting.</p>
      <p>- The ${esc(APP_NAME)} team</p>
    </div>`;
  return { subject, text, html };
}

async function recipients() {
  const out = [];
  let page;
  do {
    const r = await getAuth().listUsers(1000, page);
    for (const u of r.users) {
      if (!u.email || u.disabled || SKIP_EMAILS.has(u.email.toLowerCase())) continue;
      const doc = await db.doc(`users/${u.uid}`).get();
      if (doc.get('emailAlerts') === false) continue; // turned off Settings -> Job emails
      if ((doc.get('announced') || []).includes(ID)) continue; // already sent
      out.push({ uid: u.uid, email: u.email, first: (u.displayName || '').split(' ')[0] });
    }
    page = r.pageToken;
  } while (page);
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const test = args.includes('--test') ? args[args.indexOf('--test') + 1] : null;
  if (test) {
    await sendMail({ to: test, footer: true, ...email('') });
    console.log(`Sent ONE test copy to ${test}.`);
    return;
  }
  const list = await recipients();
  console.log(`${list.length} people would get it (excluded: no email, Job emails off, review account, already sent).`);
  if (!args.includes('--send')) {
    const e = email('Thandi');
    console.log(`\nSUBJECT: ${e.subject}\n\n${e.text}\n\n(Nothing sent. --test <address> for one copy, --send for everyone.)`);
    return;
  }
  let sent = 0;
  let failed = 0;
  for (const p of list) {
    try {
      await sendMail({ to: p.email, footer: true, ...email(p.first) });
      await db.doc(`users/${p.uid}`).set({ announced: FieldValue.arrayUnion(ID) }, { merge: true });
      sent++;
    } catch (e) {
      failed++;
      console.warn(`failed for one address: ${e.message}`);
    }
    await wait(1500);
  }
  console.log(`Done: ${sent} sent, ${failed} failed.`);
}

main().then(() => process.exit(0), (e) => (console.error(e.message), process.exit(1)));
