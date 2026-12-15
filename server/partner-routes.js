/**
 * Accountability partners (owner 2026-12-10: "when I share the app with
 * someone who doesn't have it, they get a link, download the app, and it
 * remembers - 'xyz has invited you to be their accountability partner'.
 * Swipe left from the CV page to My friends: your partner sees which jobs
 * you are going for, the courses you added and the days to closing date").
 *
 * Partners are MUTUAL: accepting an invite links both people, and each sees
 * the other's jobs. Only this is shared - never the CV, contact details or
 * certificates:
 *   first name + surname initial, shortlisted jobs (title, employer, closing
 *   date), the courses added for each job (name + done or not), the
 *   application stage, and other courses being chased (name + due date).
 *
 * PUBLIC (no sign-in) - mounted at /i, also on the share site (firebase.json):
 *   GET  /i/:code         invite web page: opens the app, or sends people to
 *                         the store. On Android the Play link carries the code
 *                         as the install referrer (referrer=s2t_invite%3D<code>),
 *                         so the app finds the invite on its first open
 *                         (src/lib/invite.js) - no need to tap the link again.
 *   GET  /i/:code/info    { name } - who sent the invite (first name only)
 *
 * SIGNED IN - mounted at /partners:
 *   POST   /partners/invite   -> { code, link, name } your own invite (one per person, reusable)
 *   POST   /partners/accept   { code } -> { partner: { id, name } }
 *   GET    /partners          -> { partners: [...] } what each partner is working on
 *   DELETE /partners/:id      stop being partners (both sides)
 *
 * Data: invites/{code} { uid, createdAt }; users/{uid}.inviteCode,
 *       users/{uid}.partners [{ uid, since }].
 * Account deletion calls forgetPartners(uid) (server/index.js).
 */
const crypto = require('crypto');
const express = require('express');
const { getFirestore } = require('firebase-admin/firestore');
const { authed, HttpError } = require('./http');
const store = require('./engine/store');
const { slug } = require('./engine/baseline');

const db = () => getFirestore();
const PACKAGE = 'za.co.umncube.skillstotech';
const SCHEME = 'skillstotech';
const MAX_PARTNERS = 10;
const DAY = 86400000;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I - easy to read out
const validCode = (c) => /^[A-Z0-9]{6,16}$/.test(c);
const today = () => new Date().toISOString().slice(0, 10);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const daysTo = (d) => (d ? Math.max(0, Math.ceil((new Date(`${d}T23:59:59`) - Date.now()) / DAY)) : null);
const userRef = (uid) => db().doc(`users/${uid}`);

/** Play listing that hands the invite code to the app on its first open. */
const playUrl = (code) => {
  const base = process.env.PLAY_STORE_URL || `https://play.google.com/store/apps/details?id=${PACKAGE}`;
  return `${base}${base.includes('?') ? '&' : '?'}referrer=${encodeURIComponent(`s2t_invite=${code}`)}`;
};
const iosUrl = () => process.env.APP_STORE_URL || '';

/** Public address links are built on (same rule as share-routes.js). */
function baseUrl(req) {
  if (process.env.SHARE_BASE_URL) return process.env.SHARE_BASE_URL.replace(/\/$/, '');
  const fwd = String(req.get('x-forwarded-host') || '').split(',')[0].trim();
  if (fwd && !/cloudfunctions\.net|run\.app|localhost|127\.0\.0\.1/.test(fwd)) return `https://${fwd}`;
  return process.env.K_SERVICE ? 'https://skillstotech.web.app' : `${req.protocol}://${req.get('host')}`;
}

const shortName = (u) => [u?.firstName, u?.lastName ? `${u.lastName[0]}.` : ''].filter(Boolean).join(' ') || 'A friend';

/** Who sent invite `code`, or null (unknown code / deleted account). */
async function inviter(code) {
  if (!validCode(code)) return null;
  const inv = (await db().doc(`invites/${code}`).get()).data();
  if (!inv) return null;
  const u = (await userRef(inv.uid).get()).data();
  return u ? { uid: inv.uid, user: u } : null;
}

// ------------------------------------------------------------------ public --
const publicRouter = express.Router();

publicRouter.get('/:code/info', async (req, res) => {
  const found = await inviter(String(req.params.code).toUpperCase()).catch(() => null);
  if (!found) return res.status(404).json({ error: 'This invite link has expired. Ask your friend to send a new one.' });
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ name: found.user.firstName || 'Your friend' });
});

publicRouter.get('/:code', async (req, res) => {
  const code = String(req.params.code).toUpperCase();
  if (!validCode(code)) return res.status(404).send('Not found');
  const found = await inviter(code).catch(() => null);
  const name = found?.user.firstName || 'Your friend';
  const base = baseUrl(req);
  const appLink = `${SCHEME}://invite/${code}`;
  const play = playUrl(code);
  const android = `intent://invite/${code}#Intent;scheme=${SCHEME};package=${PACKAGE};S.browser_fallback_url=${encodeURIComponent(play)};end`;
  const ios = iosUrl();
  const title = `${name} has invited you to be their accountability partner`;
  const desc = 'Keep each other on track to a tech job: see the jobs you are each going for, the courses left and the days to closing. Free on Skills to Tech.';
  const icon = `${base}/j/brand/icon.png`;

  res.set('Cache-Control', 'public, max-age=300');
  res.type('html').send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Skills to Tech">
<meta property="og:url" content="${esc(`${base}/i/${code}`)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(icon)}">
<meta name="twitter:card" content="summary">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#061648">
<link rel="icon" type="image/png" href="${esc(icon)}">
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;font-family:"Plus Jakarta Sans",system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#fff;background:linear-gradient(135deg,#0A2A8F,#061648 55%,#020617)}
main{max-width:460px;margin:0 auto;padding:40px 22px 48px;text-align:center}
.icon{width:84px;height:84px;border-radius:20px;box-shadow:0 0 40px rgba(47,139,255,.55)}
.eyebrow{margin-top:26px;font-weight:700;font-size:12px;letter-spacing:1.6px;color:#4DB2FF}
h1{font-size:30px;line-height:1.18;margin:10px 0 14px;letter-spacing:-.6px}
h1 span{color:#FFC629}
p{color:rgba(255,255,255,.78);font-size:16px;line-height:1.5;margin:0 0 8px}
ul{text-align:left;color:rgba(255,255,255,.85);font-size:15px;line-height:1.5;padding-left:22px;margin:18px 0 22px}
.btn{display:block;text-decoration:none;font-weight:800;font-size:16px;padding:16px;border-radius:14px;margin-top:12px}
.go{background:#FFC629;color:#081333}
.store{background:rgba(255,255,255,.12);color:#fff}
.small{font-size:13px;color:rgba(255,255,255,.6);line-height:1.5;margin-top:16px}
#get{display:none}
</style></head>
<body><main>
<img class="icon" src="${esc(icon)}" alt="Skills to Tech" width="84" height="84">
<div class="eyebrow">ACCOUNTABILITY PARTNER</div>
<h1>${esc(name)} has invited you to be their <span>accountability partner.</span></h1>
<p>Keep each other going on the way to a tech job.</p>
<ul>
<li>See the jobs ${esc(name)} is going for</li>
<li>See the courses they still need to finish</li>
<li>Count down the days to each closing date - together</li>
</ul>
<a class="btn go" id="open" href="${esc(appLink)}">Accept in the app</a>
<div id="get">
<div class="small">Don't have the app yet? Get it free${ios ? '' : ' on Google Play'} - your invite will be waiting when you open it.</div>
${ios ? `<a class="btn store" id="ios" href="${esc(ios)}">Get it on the App Store</a>` : ''}
<a class="btn store" id="play" href="${esc(play)}">Get it on Google Play</a>
</div>
</main>
<script>
(function(){
  var ua = navigator.userAgent || '';
  var isAndroid = /Android/i.test(ua), isIos = /iPhone|iPad|iPod/i.test(ua);
  var open = document.getElementById('open'), get = document.getElementById('get');
  var ios = document.getElementById('ios'), play = document.getElementById('play');
  if (isAndroid) { open.href = ${JSON.stringify(android)}; if (ios) ios.style.display = 'none'; }
  if (isIos && play) play.style.display = 'none';
  var left = false;
  document.addEventListener('visibilitychange', function(){ if (document.hidden) left = true; });
  setTimeout(function(){ if (!left) get.style.display = 'block'; }, 1600);
  if (isAndroid || isIos) setTimeout(function(){ window.location.href = open.href; }, 300);
  else get.style.display = 'block';
})();
</script>
</body></html>`);
});

// --------------------------------------------------------------- signed in --
const router = express.Router();

/** The person's own invite code (made once, then reused). */
async function ensureCode(uid) {
  const ref = userRef(uid);
  const existing = (await ref.get()).get('inviteCode');
  if (existing) return existing;
  for (let i = 0; i < 5; i++) {
    const code = Array.from(crypto.randomBytes(8), (b) => ALPHABET[b % ALPHABET.length]).join('');
    const inv = db().doc(`invites/${code}`);
    try {
      await inv.create({ uid, createdAt: Date.now() }); // fails if the code is taken
      await ref.set({ inviteCode: code }, { merge: true });
      return code;
    } catch {
      // taken - try another
    }
  }
  throw new HttpError(500, 'Could not make your invite link. Please try again.');
}

router.post(
  '/invite',
  authed(async (req, res) => {
    const code = await ensureCode(req.uid);
    const me = (await userRef(req.uid).get()).data();
    res.json({ code, link: `${baseUrl(req)}/i/${code}`, name: me?.firstName || '' });
  }),
);

router.post(
  '/accept',
  authed(async (req, res) => {
    const code = String(req.body?.code || '').toUpperCase();
    const found = await inviter(code);
    if (!found) throw new HttpError(404, 'This invite link has expired. Ask your friend to send a new one.');
    if (found.uid === req.uid) throw new HttpError(400, "That's your own invite link - send it to a friend instead.");
    const mine = userRef(req.uid);
    const theirs = userRef(found.uid);
    await db().runTransaction(async (t) => {
      const [a, b] = await Promise.all([t.get(mine), t.get(theirs)]);
      const pa = a.get('partners') || [];
      const pb = b.get('partners') || [];
      if (pa.some((p) => p.uid === found.uid)) return; // already partners
      if (pa.length >= MAX_PARTNERS) throw new HttpError(400, `You can have up to ${MAX_PARTNERS} accountability partners. Remove one first.`);
      if (pb.length >= MAX_PARTNERS) throw new HttpError(400, `${found.user.firstName || 'Your friend'} already has ${MAX_PARTNERS} accountability partners.`);
      const since = Date.now();
      t.set(mine, { partners: [...pa, { uid: found.uid, since }] }, { merge: true });
      t.set(theirs, { partners: [...pb.filter((p) => p.uid !== req.uid), { uid: req.uid, since }] }, { merge: true });
    });
    res.json({ partner: { id: found.uid, name: shortName(found.user) } });
  }),
);

/** What a partner sees about one person (nothing from the CV). */
async function progressOf(uid, u) {
  const now = today();
  const jobs = (u.shortlist || []).filter((j) => j.closingDate >= now);
  const [plans, base] = await Promise.all([
    jobs.length ? db().getAll(...jobs.map((j) => db().doc(`jobPlans/${uid}_${j.vacancyId}`))) : [],
    store.getBaseline(uid).catch(() => null),
  ]);
  const known = new Set((base?.skills || []).filter((s) => !s.user?.removed).map((s) => slug(s.user?.corrected?.name || s.name)));
  const onJobs = new Set(jobs.map((j) => j.vacancyId));
  return {
    jobs: jobs
      .map((j, i) => {
        const plan = plans[i]?.data() || null;
        const courses = (plan?.need || []).map((n) => ({
          name: n.name,
          done: plan.certificates?.[n.key]?.status === 'accepted' || known.has(n.key),
          extra: !!n.edge,
        }));
        return {
          vacancyId: j.vacancyId,
          title: j.title,
          employer: j.employer || '',
          closingDate: j.closingDate,
          daysToClose: daysTo(j.closingDate),
          courses,
          cvReady: !!plan?.tailoredCv?.at,
          outcome: plan?.feedback?.outcome || null,
        };
      })
      .sort((a, b) => a.closingDate.localeCompare(b.closingDate)),
    // courses chased on their own (not for one of the jobs above)
    courses: (u.chasing || [])
      .filter((c) => c.dueDate >= now && !onJobs.has(c.vacancyId))
      .map((c) => ({ name: c.name, dueDate: c.dueDate, daysLeft: daysTo(c.dueDate) })),
  };
}

router.get(
  '/',
  authed(async (req, res) => {
    const me = (await userRef(req.uid).get()).data() || {};
    const list = me.partners || [];
    if (!list.length) return res.json({ partners: [] });
    const snaps = await db().getAll(...list.map((p) => userRef(p.uid)));
    const partners = await Promise.all(
      snaps.map(async (s, i) => {
        if (!s.exists) return null; // deleted account
        const u = s.data();
        return { id: s.id, name: shortName(u), firstName: u.firstName || '', since: list[i].since, ...(await progressOf(s.id, u)) };
      }),
    );
    res.json({ partners: partners.filter(Boolean) });
  }),
);

/** Unlink a and b (both sides). */
async function unlink(a, b) {
  await Promise.all(
    [
      [a, b],
      [b, a],
    ].map(async ([x, y]) => {
      const ref = userRef(x);
      const snap = await ref.get();
      if (!snap.exists) return;
      const left = (snap.get('partners') || []).filter((p) => p.uid !== y);
      await ref.set({ partners: left }, { merge: true });
    }),
  );
}

router.delete(
  '/:id',
  authed(async (req, res) => {
    await unlink(req.uid, String(req.params.id));
    res.json({ ok: true });
  }),
);

/** Account deletion: drop this person from every partner's list and remove the invite. */
async function forgetPartners(uid) {
  const u = (await userRef(uid).get()).data() || {};
  await Promise.all((u.partners || []).map((p) => unlink(uid, p.uid).catch(() => {})));
  if (u.inviteCode) await db().doc(`invites/${u.inviteCode}`).delete().catch(() => {});
}

module.exports = router;
module.exports.publicRouter = publicRouter;
module.exports.forgetPartners = forgetPartners;
