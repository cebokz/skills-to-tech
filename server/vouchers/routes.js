/**
 * GET /vouchers -> { scannedAt, offers[] }   free exam vouchers for the app's Competitions page
 * (components/vouchers/FreeExams.js). Public: it is the same for everyone and holds nothing personal.
 *
 * Each offer gets `status` now, from its dates (South African date):
 *   open          can still be claimed
 *   holders_only  claiming has closed, but people who already have a code can still use it
 *   ended         (left out)
 * Only offers a person in South Africa can actually get are listed: audience anyone or students,
 * plus holders (a reminder to USE a code they already have). Event-only and buy-first offers are
 * left out - showing them would only disappoint.
 * Sorted: free first, then free if you qualify, discounts, prize draws, free training; soonest
 * deadline first within each. Hand-checked offers (sources.CHECKED) older than CHECK_DAYS are hidden.
 * Data: Firestore vouchers/latest (vouchers/run.js), or the file in VOUCHERS_FILE on a laptop.
 */
const fs = require('fs');
const express = require('express');
const { getFirestore } = require('firebase-admin/firestore');
const { CHECKED, CHECK_DAYS } = require('./sources');
const { today } = require('./run');

const router = express.Router();
const ORDER = ['free_exam', 'free_if_eligible', 'discount', 'prize_draw', 'free_training'];
let cache = { at: 0, data: null };

async function latest() {
  if (process.env.VOUCHERS_FILE) return fs.existsSync(process.env.VOUCHERS_FILE) ? JSON.parse(fs.readFileSync(process.env.VOUCHERS_FILE, 'utf8')) : null;
  if (Date.now() - cache.at < 10 * 60e3) return cache.data;
  const d = (await getFirestore().doc('vouchers/latest').get()).data() || null;
  cache = { at: Date.now(), data: d };
  return d;
}

function statusOf(o, day) {
  if (o.audience === 'holders') return o.examBy && o.examBy < day ? 'ended' : 'holders_only';
  const claim = o.getBy && o.getBy < day;
  if (!claim) return o.examBy && o.examBy < day ? 'ended' : 'open';
  return o.examBy && o.examBy >= day ? 'holders_only' : 'ended';
}

/** The offers people can see today (also used by cert-goal-routes.js). */
async function currentOffers() {
  const data = await latest();
  const day = today();
  const fresh = (c) => Date.now() - Date.parse(c.checkedAt) < CHECK_DAYS * 864e5;
  // stable ids (a picked goal and its points must never point at another offer when the list changes)
  const idOf = (c) => `checked-${String(c.certification).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)}`;
  const checked = CHECKED.filter(fresh).map((c) => ({ id: idOf(c), ...c, source: 'checked' }));
  const offers = [...(data?.offers || []).map(({ evidence, ...o }) => o), ...checked]
    .map((o) => ({ ...o, status: statusOf(o, day) }))
    .filter((o) => o.status !== 'ended' && ['anyone', 'students', 'holders'].includes(o.audience))
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.status === 'holders_only') - (b.status === 'holders_only') || String(a.getBy || a.examBy || '9').localeCompare(String(b.getBy || b.examBy || '9')));
  return { scannedAt: data?.scannedAt || null, offers };
}

router.get('/', async (req, res, next) => {
  try {
    const r = await currentOffers();
    res.set('Cache-Control', 'public, max-age=600');
    res.json(r);
  } catch (e) {
    next(e);
  }
});

module.exports = router;
module.exports.statusOf = statusOf;
module.exports.currentOffers = currentOffers;
