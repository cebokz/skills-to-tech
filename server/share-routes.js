/**
 * Public job link for sharing (owner 2026-12-06: "when the user who gets the
 * job sees it they click and it brings them to the app, if they don't have
 * it they are sent to download it").
 *
 *   GET /j/:id   small web page for one job (no sign-in)
 *
 * The page tries to open the app (skillstotech://opportunity/<id>).
 *  - Android: an intent:// link - Android opens the app, or the Play Store
 *    when the app is not installed (S.browser_fallback_url).
 *  - iPhone: tries the app, and after a moment shows the App Store button.
 * Only public advert details are shown (the same as on the job board).
 *
 * server/.env:  APP_STORE_URL   (App Store page, once the app is live)
 *               PLAY_STORE_URL  (defaults to the Play listing for the package)
 */
const express = require('express');
const { getFirestore } = require('firebase-admin/firestore');

const router = express.Router();
const PACKAGE = 'com.skillstotech.app';
const SCHEME = 'skillstotech';
const playUrl = () => process.env.PLAY_STORE_URL || `https://play.google.com/store/apps/details?id=${PACKAGE}`;
const iosUrl = () => process.env.APP_STORE_URL || '';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const when = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');

router.get('/:id', async (req, res) => {
  const id = String(req.params.id);
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return res.status(404).send('Not found');
  let v = null;
  try {
    v = (await getFirestore().doc(`vacancies/${id}`).get()).data() || null;
  } catch {
    // still show the open/download buttons
  }
  const appLink = `${SCHEME}://opportunity/${id}`;
  const android = `intent://opportunity/${id}#Intent;scheme=${SCHEME};package=${PACKAGE};S.browser_fallback_url=${encodeURIComponent(playUrl())};end`;
  const title = v ? `${v.title}${v.employer ? ` at ${v.employer}` : ''}` : 'A job on Skills to Tech';
  const place = v ? [v.location?.city, v.location?.province].filter(Boolean).join(', ') : '';
  const closes = v?.closingDate ? `Closes ${when(v.closingDate)}` : '';
  const ios = iosUrl();

  res.set('Cache-Control', 'public, max-age=300');
  res.type('html').send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc([place, closes, 'See how close you are to this job on Skills to Tech.'].filter(Boolean).join(' · '))}">
<meta name="robots" content="noindex">
<style>
body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#F6F7FB;color:#111827}
main{max-width:440px;margin:0 auto;padding:40px 22px}
.brand{font-weight:800;color:#4F46E5;font-size:15px;letter-spacing:.2px}
h1{font-size:24px;line-height:1.25;margin:18px 0 8px}
.meta{color:#4B5563;font-size:15px;line-height:1.5}
.card{background:#fff;border-radius:18px;padding:22px;margin-top:22px;box-shadow:0 4px 18px rgba(17,24,39,.06)}
.btn{display:block;text-align:center;text-decoration:none;font-weight:700;font-size:16px;padding:15px;border-radius:14px;margin-top:12px}
.go{background:#4F46E5;color:#fff}.store{background:#111827;color:#fff}.plain{color:#4F46E5}
.small{font-size:13px;color:#6B7280;line-height:1.5;margin-top:16px}
#get{display:none}
</style></head>
<body><main>
<div class="brand">Skills to Tech</div>
<h1>${esc(title)}</h1>
<div class="meta">${esc([place, closes].filter(Boolean).join(' · '))}</div>
<div class="card">
<div class="meta">Open this job in the app to see how close you are and what to learn.</div>
<a class="btn go" id="open" href="${esc(appLink)}">Open in the app</a>
<div id="get">
<div class="small">Don't have the app yet? Get it free, then tap the link again.</div>
${ios ? `<a class="btn store" id="ios" href="${esc(ios)}">Get it on the App Store</a>` : ''}
<a class="btn store" id="play" href="${esc(playUrl())}">Get it on Google Play</a>
</div>
${v?.advertUrl ? `<a class="btn plain" href="${esc(v.advertUrl)}" rel="nofollow noopener">See the full advert</a>` : ''}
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
  // try the app; if this page is still showing a moment later, offer the download
  var left = false;
  document.addEventListener('visibilitychange', function(){ if (document.hidden) left = true; });
  setTimeout(function(){ if (!left) get.style.display = 'block'; }, 1600);
  if (isAndroid || isIos) setTimeout(function(){ window.location.href = open.href; }, 300);
  else get.style.display = 'block';
})();
</script>
</body></html>`);
});

module.exports = router;
