/**
 * Invite-only recruiter accounts for the recruiter dashboard
 * (hosting/recruiters/, API server/recruiter-routes.js).
 *
 *   node scripts/make-recruiter.js invite <email> "<Full name>" "<Company>" [--manager]
 *        recruiters with the same Company are one TEAM; --manager sees the whole
 *        team's searches (read-only) - "the manager sees who is running the search"
 *   node scripts/make-recruiter.js role <email> manager|member
 *   node scripts/make-recruiter.js teams              stamp team + owner on existing recruiters and searches
 *        creates (or re-activates) the account and prints a one-time link
 *        where the recruiter sets their own password. Send it to them yourself.
 *   node scripts/make-recruiter.js revoke <email>     access stops on their next request
 *   node scripts/make-recruiter.js list               every recruiter + CVs opened + token balance
 *   node scripts/make-recruiter.js credit <email> <tokens> "<note>"
 *        add tokens after they've paid (negative to correct a mistake); logged
 *   node scripts/make-recruiter.js requests           "Buy tokens" requests waiting to be invoiced
 *
 * Refuses an email that already has a Skills to Tech app account: candidates
 * and recruiters stay separate people.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const crypto = require('crypto');
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

initializeApp({ credential: cert(require('../secrets/firebase-admin.json')) });
const auth = getAuth();
const db = getFirestore();
const DASHBOARD = process.env.RECRUITER_DASHBOARD_URL || 'https://skillstotech.web.app/recruiters/';

const teamSlug = (company) => String(company || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

async function invite(email, name, company, manager) {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || '')) throw new Error('Usage: invite <email> "<Full name>" "<Company>"');
  if (!name || !company) throw new Error('Give the recruiter\'s full name and company too.');
  let user = await auth.getUserByEmail(email).catch(() => null);
  if (user && (await db.doc(`users/${user.uid}`).get()).exists) {
    throw new Error(`${email} is a candidate's app account. Ask the recruiter for a work email instead.`);
  }
  if (!user) user = await auth.createUser({ email, displayName: name, password: crypto.randomBytes(24).toString('base64url') });
  await auth.setCustomUserClaims(user.uid, { ...(user.customClaims || {}), recruiter: true });
  await db.doc(`recruiters/${user.uid}`).set({ email, name, company, teamId: teamSlug(company), ...(manager ? { role: 'manager' } : {}), active: true, invitedAt: Date.now(), revokedAt: null }, { merge: true });
  // the "continue" link needs the site in Firebase Auth > Settings > Authorized domains; without it, a plain link
  const link = await auth.generatePasswordResetLink(email, { url: DASHBOARD }).catch(() => auth.generatePasswordResetLink(email));
  console.log(`\nRecruiter ready: ${name} (${company}) <${email}>${manager ? ' - MANAGER (sees the whole team)' : ''}`);
  console.log(`\nSend them this link to set their password (it expires; run invite again for a new one):\n${link}`);
  console.log(`\nThen they sign in at: ${DASHBOARD}\n`);
}

async function role(email, r) {
  if (!['manager', 'member'].includes(r)) throw new Error('Usage: role <email> manager|member');
  const user = await auth.getUserByEmail(email);
  await db.doc(`recruiters/${user.uid}`).set({ role: r }, { merge: true });
  console.log(`${email} is now a ${r}.`);
}

/** One-off: give every recruiter a team (from company) and stamp team + owner on their existing searches. */
async function teams() {
  const recs = await db.collection('recruiters').get();
  for (const d of recs.docs) {
    const r = d.data();
    const teamId = r.teamId || teamSlug(r.company) || d.id;
    if (!r.teamId) await d.ref.set({ teamId }, { merge: true });
    for (const col of ['recruiterMatches', 'recruiterSavedSearches']) {
      const snap = await db.collection(col).where('recruiterUid', '==', d.id).get();
      await Promise.all(snap.docs.filter((x) => !x.get('teamId')).map((x) => x.ref.set({ teamId, ownerName: r.name || '' }, { merge: true })));
      if (snap.size) console.log(`  ${r.email}: ${snap.size} ${col}`);
    }
    console.log(`${r.active === false ? 'REVOKED' : 'active '} ${r.name} <${r.email}> team=${teamId} role=${r.role || 'member'}`);
  }
}

async function revoke(email) {
  const user = await auth.getUserByEmail(email);
  await db.doc(`recruiters/${user.uid}`).set({ active: false, revokedAt: Date.now() }, { merge: true });
  const { recruiter: _r, ...rest } = user.customClaims || {};
  await auth.setCustomUserClaims(user.uid, rest);
  await auth.revokeRefreshTokens(user.uid);
  console.log(`Revoked ${email}.`);
}

async function list() {
  const [recs, views, wallets] = await Promise.all([db.collection('recruiters').get(), db.collection('recruiterViews').get(), db.collection('recruiterWallets').get()]);
  const opened = views.docs.reduce((m, d) => ((m[d.get('recruiterUid')] = (m[d.get('recruiterUid')] || 0) + 1), m), {});
  const bal = Object.fromEntries(wallets.docs.map((d) => [d.id, d.get('balance') || 0]));
  if (recs.empty) return console.log('No recruiters yet.');
  recs.docs.forEach((d) => {
    const r = d.data();
    console.log(`${r.active === false ? 'REVOKED' : 'active '}  ${r.name} (${r.company}) <${r.email}>  team: ${r.teamId || '-'}  role: ${r.role || 'member'}  CVs opened: ${opened[d.id] || 0}  tokens: ${bal[d.id] || 0}`);
  });
}

async function credit(email, tokens, note) {
  const n = Math.trunc(Number(tokens));
  if (!email || !Number.isFinite(n) || n === 0) throw new Error('Usage: credit <email> <tokens> "<note, e.g. invoice number>"');
  const user = await auth.getUserByEmail(email);
  if (!(await db.doc(`recruiters/${user.uid}`).get()).exists) throw new Error(`${email} is not a recruiter.`);
  const after = await db.runTransaction(async (t) => {
    const ref = db.doc(`recruiterWallets/${user.uid}`);
    const bal = (await t.get(ref)).get('balance') || 0;
    if (bal + n < 0) throw new Error(`That would make the balance negative (${bal} + ${n}).`);
    t.set(ref, { balance: bal + n, updatedAt: Date.now() }, { merge: true });
    t.create(db.collection('recruiterLedger').doc(), { uid: user.uid, type: n > 0 ? 'purchase' : 'adjust', tokens: n, balanceAfter: bal + n, note: note || 'Added by Skills to Tech', matchId: null, at: Date.now() });
    return bal + n;
  });
  console.log(`${n > 0 ? 'Added' : 'Removed'} ${Math.abs(n)} tokens for ${email}. New balance: ${after}.`);
}

async function requests() {
  const snap = await db.collection('recruiterPurchaseRequests').where('status', '==', 'requested').get();
  if (snap.empty) return console.log('No token requests waiting.');
  for (const d of snap.docs) {
    const r = d.data();
    const email = (await auth.getUser(r.uid).catch(() => null))?.email || r.uid;
    console.log(`${new Date(r.at).toISOString().slice(0, 16)}  ${r.name} (${r.company}) <${email}>  ${r.pack.label}: ${r.pack.tokens} tokens = R${r.pack.zar}`);
  }
  console.log('\nAfter payment:  node scripts/make-recruiter.js credit <email> <tokens> "<invoice no>"');
}

const [cmd, ...args] = process.argv.slice(2);
const commands = {
  invite: () => invite(args[0]?.trim().toLowerCase(), args[1], args[2], args.includes('--manager')),
  role: () => role(args[0]?.trim().toLowerCase(), args[1]),
  teams,
  revoke: () => revoke(args[0]?.trim().toLowerCase()),
  list,
  credit: () => credit(args[0]?.trim().toLowerCase(), args[1], args[2]),
  requests,
};
(commands[cmd] ? commands[cmd]() : Promise.reject(new Error('Commands: invite | revoke | list | credit | requests | role | teams')))
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
