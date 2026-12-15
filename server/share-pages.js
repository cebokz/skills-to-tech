/**
 * Share links for things that aren't jobs (owner 2026-12-15: "a job, an invite to compete with me in
 * the competition, a free certification - shared as an image... the same background for virality and
 * brand recognisability, only the words change... and clickable, like WhatsApp lets us share a direct
 * link"). Each link is a small page whose og:image is the brand poster with its words
 * (share-poster.js), so WhatsApp / LinkedIn / Facebook / X show the poster, and tapping it opens here.
 * Job links are /j/:id (share-routes.js), on the same poster.
 *
 *   GET /p/certs              all free certificates today          image: /p/certs/image
 *   GET /p/cert/:id           one free certificate (vouchers id)  image: /p/cert/:id/image
 *   GET /p/compete?n=Thandi   "Thandi challenged you to win R1000" image: /p/compete/image?n=Thandi
 *   ?size=tall on any image = 1080x1920 (a whole phone screen, e.g. WhatsApp Status)
 *
 * The page: the tall poster, then one button - open the app there, or get it (Android intent with a
 * Play Store fallback; iPhone tries the app, then the App Store). No sign-in, nothing personal: only a
 * first name the sharer chose to show (letters only, 24 at most) and public offer details.
 */
const express = require('express');
const { getFirestore } = require('firebase-admin/firestore');
const { posterCard } = require('./share-poster');
const { baseUrl, playUrl, iosUrl } = require('./share-routes');

const router = express.Router();
const PACKAGE = 'za.co.umncube.skillstotech';
const SCHEME = 'skillstotech';
const DEFAULT_PRIZE = 'R1000';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const day = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', timeZone: 'UTC' }) : '');
/** A first name for the poster: letters (any language), space, ' or -, at most 24. Anything else: none. */
const firstName = (n) => {
  const s = String(n || '').trim().split(/\s+/)[0] || '';
  return /^[\p{L}][\p{L}'-]{0,23}$/u.test(s) ? s : '';
};

async function offers() {
  try {
    return (await require('./vouchers/routes').currentOffers()).offers || [];
  } catch {
    return [];
  }
}
const isFree = (o) => o.status === 'open' && o.kind !== 'discount' && o.kind !== 'prize_draw';
const kindLine = (o) =>
  o.kind === 'free_training' ? `Free badge from ${o.provider}` : o.kind === 'free_if_eligible' ? `Free from ${o.provider} if you qualify` : `Free exam from ${o.provider}`;

async function prize() {
  try {
    const d = (await getFirestore().doc('config/competition').get()).data() || {};
    return String(d.prize || DEFAULT_PRIZE);
  } catch {
    return DEFAULT_PRIZE;
  }
}

/** The words for each kind of link: { title (page), desc, words (poster), app (in-app path) }. */
const KINDS = {
  async certs() {
    const n = (await offers()).filter(isFree).length;
    const title = n ? `${n} free tech certificates you can get today` : 'Free tech certificates';
    return {
      title,
      desc: 'Official free exams and badges from Microsoft, AWS, Google, Cisco and more - with the steps to get them.',
      words: { tag: 'Free certificates', title, sub: 'Official, from the companies themselves. Usually they cost thousands.', cta: 'Show me how to get them' },
      app: 'certs',
    };
  },
  async cert(id) {
    const o = (await offers()).find((x) => x.id === id);
    if (!o) return null;
    const by = o.getBy || o.examBy;
    return {
      title: `${o.certification} - free`,
      desc: [kindLine(o), by ? `Get it by ${day(by)}` : ''].filter(Boolean).join(' · '),
      words: { tag: 'Free certificate', title: o.certification, sub: [kindLine(o), by ? `Get it by ${day(by)}` : ''].filter(Boolean).join('  ·  '), cta: 'Show me how to get it' },
      app: 'certs',
    };
  },
  async compete(_, q) {
    const n = firstName(q.n);
    const p = await prize();
    const title = n ? `${n} challenged you to win ${p}` : `Win ${p} this month`;
    return {
      title,
      desc: 'Finish free courses and certificates, earn points. The top of the board this month wins.',
      words: { tag: 'Compete with me', title, sub: 'Finish free courses, earn points, top the board.', cta: 'Join the competition' },
      app: 'leaderboard',
    };
  },
};

function page(req, res, kind, id, info) {
  const base = baseUrl(req);
  const query = kind === 'compete' && firstName(req.query.n) ? `?n=${encodeURIComponent(firstName(req.query.n))}` : '';
  const path = `/p/${kind}${id ? `/${encodeURIComponent(id)}` : ''}`;
  const image = `${base}${path}/image${query}`;
  const tall = `${base}${path}/image${query}${query ? '&' : '?'}size=tall`;
  const appLink = `${SCHEME}://${info.app}`;
  const android = `intent://${info.app}#Intent;scheme=${SCHEME};package=${PACKAGE};S.browser_fallback_url=${encodeURIComponent(playUrl())};end`;
  res.set('Cache-Control', 'public, max-age=300');
  res.type('html').send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(info.title)}</title>
<meta name="description" content="${esc(info.desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Skills to Tech">
<meta property="og:url" content="${esc(`${base}${path}${query}`)}">
<meta property="og:title" content="${esc(info.title)}">
<meta property="og:description" content="${esc(info.desc)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:secure_url" content="${esc(image)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(info.title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(info.title)}">
<meta name="twitter:description" content="${esc(info.desc)}">
<meta name="twitter:image" content="${esc(image)}">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#030A24">
<link rel="icon" type="image/png" href="${esc(base)}/j/brand/icon.png">
<style>
*{box-sizing:border-box}
body{margin:0;background:#030A24;color:#fff;font-family:"Plus Jakarta Sans",system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding-bottom:calc(130px + env(safe-area-inset-bottom))}
.wrap{max-width:480px;margin:0 auto}
img.poster{display:block;width:100%;height:auto}
.bar{position:fixed;left:0;right:0;bottom:0;background:rgba(3,10,36,.92);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-top:1px solid rgba(255,255,255,.08);padding:14px 16px calc(14px + env(safe-area-inset-bottom))}
.btn{display:block;text-align:center;text-decoration:none;font-weight:800;font-size:17px;padding:16px;border-radius:999px;background:linear-gradient(90deg,#00C6FF,#0084FC 50%,#005BEB);color:#fff;box-shadow:0 8px 24px rgba(0,132,252,.45)}
.sub{display:block;text-align:center;font-size:13px;color:rgba(255,255,255,.7);margin-top:8px}
</style></head>
<body>
<div class="wrap"><img class="poster" src="${esc(tall)}" alt="${esc(info.title)}" width="1080" height="1920"></div>
<div class="bar"><div class="wrap">
<a class="btn" id="open" href="${esc(appLink)}">${esc(info.words.cta)} - free app</a>
<span class="sub">Skills to Tech: build on what you know</span>
</div></div>
<script>
(function(){
  var ua = navigator.userAgent || '';
  var open = document.getElementById('open');
  var ios = ${JSON.stringify(iosUrl())}, play = ${JSON.stringify(playUrl())}, app = ${JSON.stringify(appLink)};
  if (/Android/i.test(ua)) open.href = ${JSON.stringify(android)};
  else if (/iPhone|iPad|iPod/i.test(ua)) {
    open.addEventListener('click', function(e){
      e.preventDefault();
      var left = false, gone = function(){ if (document.hidden) left = true; };
      document.addEventListener('visibilitychange', gone);
      window.location.href = app;
      setTimeout(function(){ document.removeEventListener('visibilitychange', gone); if (!left) window.location.href = ios || play; }, 1500);
    });
  } else { open.href = play; open.target = '_blank'; }
})();
</script>
</body></html>`);
}

async function image(req, res, info) {
  try {
    const jpg = await posterCard({ ...info.words, host: baseUrl(req).replace(/^https?:\/\//, '') }, req.query.size === 'tall' ? 'tall' : 'wide');
    res.set('Cache-Control', 'public, max-age=3600'); // preview fetchers cache it; offers change twice a week
    res.type('image/jpeg').send(jpg);
  } catch (e) {
    console.warn('[share] poster failed:', e.message);
    res.status(500).send('');
  }
}

const validId = (id) => /^[A-Za-z0-9_.-]{1,100}$/.test(id);

router.get('/certs', async (req, res) => page(req, res, 'certs', '', await KINDS.certs()));
router.get('/certs/image', async (req, res) => image(req, res, await KINDS.certs()));
router.get('/compete', async (req, res) => page(req, res, 'compete', '', await KINDS.compete(null, req.query)));
router.get('/compete/image', async (req, res) => image(req, res, await KINDS.compete(null, req.query)));
router.get('/cert/:id', async (req, res) => {
  const id = String(req.params.id);
  // an offer that has ended (or a bad id) falls back to the list of free certificates
  const info = (validId(id) && (await KINDS.cert(id))) || null;
  return info ? page(req, res, 'cert', id, info) : page(req, res, 'certs', '', await KINDS.certs());
});
router.get('/cert/:id/image', async (req, res) => {
  const id = String(req.params.id);
  const info = (validId(id) && (await KINDS.cert(id))) || (await KINDS.certs());
  return image(req, res, info);
});

module.exports = router;
