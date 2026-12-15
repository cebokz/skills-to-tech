/**
 * Public job link for sharing (owner 2026-12-06: "when the user who gets the
 * job sees it they click and it brings them to the app, if they don't have
 * it they are sent to download it").
 *
 *   GET /j/:id         web page for one job (no sign-in) - also what LinkedIn,
 *                      WhatsApp (chats + Status), Facebook and X read to draw
 *                      the link preview (og: / twitter: tags)
 *   GET /j/:id/image   the preview picture: the brand poster with the job's words,
 *                      1200x630 JPEG (share-poster.js); ?size=tall = 1080x1920
 *   GET /j/:id/info    public job details as JSON - the app's public job
 *                      screen (src/app/job/[id].js) for people not signed in
 *
 * The page shows the job description FIRST and never leaves by itself
 * (owner 2026-12-10: "the share should take you to the job description and
 * then you can click and download the app if you want it"). A bar at the
 * bottom: "See how close you are - free app".
 *  - Android: an intent:// link - opens the app on this job, or Google Play
 *    when the app is not installed (S.browser_fallback_url).
 *  - iPhone: on tap, tries the app on this job; if it isn't installed, the
 *    App Store (APP_STORE_URL).
 *  - Computer (e.g. LinkedIn on a laptop): the store page.
 * Only public advert details are shown (the same as on the job board). The
 * advert link itself is NOT shown: to apply, people sign up in the app
 * (owner 2026-12-10).
 *
 * server/.env:  APP_STORE_URL   (App Store page, once the app is live)
 *               PLAY_STORE_URL  (defaults to the Play listing for the package)
 *               SHARE_BASE_URL  (optional: force the public share address;
 *                                normally taken from the address the link
 *                                was opened on - see baseUrl)
 */
const express = require('express');
const { getFirestore } = require('firebase-admin/firestore');
const { jobCard, cleanTitle } = require('./share-card');
const { posterCard } = require('./share-poster');

const router = express.Router();
const PACKAGE = 'za.co.umncube.skillstotech';
const SCHEME = 'skillstotech';
const playUrl = () => process.env.PLAY_STORE_URL || `https://play.google.com/store/apps/details?id=${PACKAGE}`;
const iosUrl = () => process.env.APP_STORE_URL || '';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const when = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');
const today = () => new Date().toISOString().slice(0, 10);
const validId = (id) => /^[A-Za-z0-9_-]{1,100}$/.test(id);
/**
 * Absolute address the link was opened on (link previews need full URLs).
 * Through the share site (https://skillstotech.web.app/j/... - Firebase
 * Hosting, firebase.json) Hosting passes its own address in
 * X-Forwarded-Host, so the preview picture uses the same short address and
 * the Google server address never shows. Old links on the API address keep
 * working on it.
 */
function baseUrl(req) {
  if (process.env.SHARE_BASE_URL) return process.env.SHARE_BASE_URL.replace(/\/$/, '');
  const fwd = String(req.get('x-forwarded-host') || '').split(',')[0].trim();
  if (fwd && !/cloudfunctions\.net|run\.app|localhost|127\.0\.0\.1/.test(fwd)) return `https://${fwd}`;
  return process.env.K_SERVICE ? 'https://us-central1-eduapp-5aa3d.cloudfunctions.net/s2tApi' : `${req.protocol}://${req.get('host')}`;
}

async function loadVacancy(id) {
  try {
    return (await getFirestore().doc(`vacancies/${id}`).get()).data() || null;
  } catch {
    return null;
  }
}

/** The public part of a vacancy (what any job board shows). */
function publicJob(v) {
  const reqs = (v.requirements || []).filter((r) => r.text);
  return {
    vacancyId: v.vacancyId,
    title: v.title,
    employer: v.employer || '',
    location: v.location || null,
    workMode: v.workMode || '',
    salaryText: /undisclosed|negotiable|^r\s*$/i.test(v.salaryText || '') ? '' : v.salaryText || '',
    closingDate: v.closingDate || '',
    open: v.status === 'active' && (!v.closingDate || v.closingDate >= today()),
    responsibilities: (v.responsibilities || []).slice(0, 6),
    mustHave: reqs.filter((r) => r.necessity === 'mandatory').map((r) => r.text).slice(0, 8),
    niceToHave: reqs.filter((r) => r.necessity !== 'mandatory').map((r) => r.text).slice(0, 5),
  };
}

// brand pictures for the web page (app icon, wordmark) - long cache
const BRAND = { 'icon.png': 'app-icon.png', 'wordmark.png': 'wordmark-light.png' };
router.get('/brand/:file', (req, res) => {
  const f = BRAND[req.params.file];
  if (!f) return res.status(404).send('');
  res.set('Cache-Control', 'public, max-age=604800');
  res.sendFile(require('path').join(__dirname, 'assets', f));
});

router.get('/:id/info', async (req, res) => {
  const id = String(req.params.id);
  const v = validId(id) ? await loadVacancy(id) : null;
  if (!v) return res.status(404).json({ error: 'We could not find this job. It may have been taken down.' });
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ job: publicJob(v) });
});

router.get('/:id/image', async (req, res) => {
  const id = String(req.params.id);
  const v = validId(id) ? await loadVacancy(id) : null;
  try {
    // the brand poster with this job's words (share-poster.js); ?size=tall = a whole phone screen
    const place = [v?.location?.city, v?.location?.province].filter((x, i, a) => x && a.indexOf(x) === i)[0] || '';
    const jpg = await posterCard(
      {
        tag: ['Tech job', place].filter(Boolean).join(' · '),
        title: (v && cleanTitle(v)) || 'A tech job on Skills to Tech',
        sub: [v?.employer, v?.closingDate ? `Apply by ${when(v.closingDate).replace(/ \d{4}$/, '')}` : ''].filter(Boolean).join('  ·  '),
        cta: 'See how close you are',
        host: baseUrl(req).replace(/^https?:\/\//, ''),
      },
      req.query.size === 'tall' ? 'tall' : 'wide',
    ).catch(() => jobCard(v)); // the older card if the poster can't be drawn
    // previews are fetched by LinkedIn/WhatsApp servers - let them cache it
    res.set('Cache-Control', 'public, max-age=86400');
    res.type('image/jpeg').send(jpg);
  } catch (e) {
    console.warn('[share] card failed:', e.message);
    res.status(500).send('');
  }
});

router.get('/:id', async (req, res) => {
  const id = String(req.params.id);
  if (!validId(id)) return res.status(404).send('Not found');
  const v = await loadVacancy(id); // missing -> still show the open/download buttons
  const appLink = `${SCHEME}://opportunity/${id}`;
  const android = `intent://opportunity/${id}#Intent;scheme=${SCHEME};package=${PACKAGE};S.browser_fallback_url=${encodeURIComponent(playUrl())};end`;
  const job = v ? publicJob(v) : null;
  const name = v ? cleanTitle(v) || v.title : '';
  const title = v ? `${name}${v.employer ? ` at ${v.employer}` : ''}` : 'A tech job on Skills to Tech';
  const place = v ? [v.location?.city, v.location?.province].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') : '';
  const closes = v?.closingDate ? `Closes ${when(v.closingDate)}` : '';
  const ios = iosUrl();
  const base = baseUrl(req);
  const pageUrl = `${base}/j/${id}`;
  const image = `${base}/j/${id}/image`;
  const desc = [place, closes, 'See how close you are to this job - free on Skills to Tech.'].filter(Boolean).join(' · ');

  const pills = job
    ? [job.workMode && job.workMode[0].toUpperCase() + job.workMode.slice(1), job.salaryText].filter(Boolean).map((t) => `<span class="pill">${esc(t)}</span>`).join('')
    : '';
  const list = (title, items, mark) =>
    items?.length ? `<section class="card"><h2>${esc(title)}</h2><ul class="${mark}">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></section>` : '';
  const [, mm, dd] = (v?.closingDate || '').split('-').map(Number);
  const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  res.set('Cache-Control', 'public, max-age=300');
  res.type('html').send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Skills to Tech">
<meta property="og:url" content="${esc(pageUrl)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:secure_url" content="${esc(image)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(image)}">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#061648">
<link rel="icon" type="image/png" href="${esc(base)}/j/brand/icon.png">
<link rel="apple-touch-icon" href="${esc(base)}/j/brand/icon.png">
<style>
*{box-sizing:border-box}
body{margin:0;font-family:"Plus Jakarta Sans",system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#F3F7FF;color:#081333;padding-bottom:calc(150px + env(safe-area-inset-bottom))}
.hero{background:radial-gradient(circle at 85% 20%,rgba(47,139,255,.45),transparent 55%),linear-gradient(135deg,#0B2C94,#061648 55%,#01040F);color:#fff;padding:18px 20px 34px;border-radius:0 0 28px 28px}
.wrap{max-width:600px;margin:0 auto}
.brand{display:flex;align-items:center;justify-content:space-between;gap:12px}
.brand a{display:flex;align-items:center;gap:10px;text-decoration:none}
.brand .icon{width:36px;height:36px;border-radius:9px;box-shadow:0 0 18px rgba(47,139,255,.5)}
.brand .word{height:18px;width:auto}
.hiring{font-size:11px;font-weight:800;letter-spacing:1.6px;color:#FFD866;border:1px solid rgba(255,198,41,.6);background:rgba(255,198,41,.1);padding:6px 10px;border-radius:999px;white-space:nowrap}
.top{display:flex;gap:16px;align-items:flex-start;margin-top:28px}
.eyebrow{font-size:12px;font-weight:700;letter-spacing:1.6px;color:#7CC7FF;text-transform:uppercase}
h1{font-size:28px;line-height:1.16;margin:8px 0 10px;letter-spacing:-.6px;font-weight:800}
.emp{font-size:16px;font-weight:600;color:rgba(255,255,255,.88);border-left:4px solid #FFC629;padding-left:10px}
.date{flex:none;width:84px;height:84px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#16348F,#040B2A);border:4px solid #FFC629;display:flex;flex-direction:column;align-items:center;justify-content:center;box-shadow:0 0 26px rgba(255,198,41,.3)}
.date small{font-size:9px;font-weight:700;letter-spacing:1.2px;color:#7CC7FF}
.date b{font-size:30px;line-height:1;color:#FFD866;font-weight:800}
.date span{font-size:10px;font-weight:800;letter-spacing:1.5px}
.pill{display:inline-block;background:rgba(255,255,255,.12);color:#fff;font-weight:600;font-size:13px;padding:6px 12px;border-radius:999px;margin:16px 6px 0 0}
main{padding:0 16px}
.card{background:#fff;border-radius:20px;padding:20px;margin-top:14px;box-shadow:0 6px 22px rgba(10,47,134,.08)}
.card:first-child{margin-top:18px}
h2{font-size:17px;margin:0 0 12px}
ul{margin:0;padding:0;list-style:none}
li{position:relative;padding-left:28px;margin:10px 0;font-size:15px;line-height:1.5;color:#2B3654}
li:before{content:"";position:absolute;left:0;top:3px;width:18px;height:18px;border-radius:50%;background:#EAF2FF}
ul.must li:after{content:"";position:absolute;left:6px;top:7px;width:5px;height:8px;border:solid #005BEB;border-width:0 2px 2px 0;transform:rotate(45deg)}
ul.nice li:after{content:"+";position:absolute;left:5px;top:-1px;font-weight:800;color:#005BEB}
ul.do li:after{content:"";position:absolute;left:6px;top:9px;width:6px;height:6px;border-radius:50%;background:#005BEB}
.closed{background:#FEF3F2;color:#B42318;font-weight:700;padding:14px 16px;border-radius:14px;font-size:14px;margin-top:18px}
.promo{background:linear-gradient(135deg,#0B2C94,#061648);color:#fff}
.promo h2{color:#fff}
.promo p{margin:0;color:rgba(255,255,255,.8);font-size:15px;line-height:1.5}
.bar{position:fixed;left:0;right:0;bottom:0;background:rgba(255,255,255,.96);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-top:1px solid #DCE6F6;padding:12px 16px calc(12px + env(safe-area-inset-bottom))}
.btn{display:block;text-align:center;text-decoration:none;font-weight:800;font-size:16px;padding:15px;border-radius:999px;background:linear-gradient(90deg,#FFD54F,#FFC629);color:#081333;box-shadow:0 8px 20px rgba(255,198,41,.35)}
.sub{display:block;text-align:center;font-size:13px;color:#566383;margin-top:8px;text-decoration:none}
.sub b{color:#005BEB}
</style></head>
<body>
<header class="hero"><div class="wrap">
<div class="brand"><a href="${esc(base)}/"><img class="icon" src="${esc(base)}/j/brand/icon.png" alt="" width="36" height="36"><img class="word" src="${esc(base)}/j/brand/wordmark.png" alt="Skills to Tech" width="120" height="18"></a>${job?.open !== false ? '<span class="hiring">NOW HIRING</span>' : ''}</div>
<div class="top"><div style="flex:1;min-width:0">
<div class="eyebrow">${esc(['Tech job', place].filter(Boolean).join(' · '))}</div>
<h1>${esc(v ? name : title)}</h1>
${v?.employer ? `<div class="emp">${esc(v.employer)}</div>` : ''}
</div>
${mm && dd ? `<div class="date"><small>APPLY BY</small><b>${dd}</b><span>${MON[mm - 1]}</span></div>` : ''}
</div>
${pills}
</div></header>
<main class="wrap">
${job && !job.open ? '<div class="closed">This job has closed. Get the app to see live tech jobs that match you.</div>' : ''}
${list('What you\'ll do', job?.responsibilities, 'do')}
${list('What they\'re looking for', job?.mustHave, 'must')}
${list('Nice to have', job?.niceToHave, 'nice')}
${v ? '' : '<section class="card"><h2>We could not find this job</h2><p style="margin:0;color:#566383">It may have been taken down. Get the app to see live tech jobs that match you.</p></section>'}
<section class="card promo"><h2>How close are you to this job?</h2><p>Upload your CV to Skills to Tech and see what you already have, what to learn (free courses), and apply with a CV tailored to this job.</p></section>
</main>
<div class="bar"><div class="wrap">
<a class="btn" id="open" href="${esc(appLink)}">See how close you are - free app</a>
<a class="sub" id="store" href="${esc(playUrl())}">Already have the app? <b>Open this job in it</b></a>
</div></div>
<script>
(function(){
  // Nothing happens by itself: people read the job first, then choose.
  var ua = navigator.userAgent || '';
  var isAndroid = /Android/i.test(ua), isIos = /iPhone|iPad|iPod/i.test(ua);
  var open = document.getElementById('open'), store = document.getElementById('store');
  var ios = ${JSON.stringify(ios)}, play = ${JSON.stringify(playUrl())}, app = ${JSON.stringify(appLink)};
  if (isAndroid) {
    // opens the app on this job if installed, else Google Play
    open.href = ${JSON.stringify(android)};
    store.href = open.href;
  } else if (isIos) {
    // on tap: try the app on this job; if it isn't installed (we're still
    // on this page a moment later), go to the App Store
    open.href = app;
    store.href = app;
    open.addEventListener('click', function(e){
      e.preventDefault();
      var left = false;
      var gone = function(){ if (document.hidden) left = true; };
      document.addEventListener('visibilitychange', gone);
      window.location.href = app;
      setTimeout(function(){
        document.removeEventListener('visibilitychange', gone);
        if (!left) window.location.href = ios || play;
      }, 1500);
    });
  } else {
    // computer: the store page
    open.href = play;
    open.target = '_blank';
    store.style.display = 'none';
  }
})();
</script>
</body></html>`);
});

module.exports = router;
module.exports.baseUrl = baseUrl;
module.exports.playUrl = playUrl;
module.exports.iosUrl = iosUrl;
