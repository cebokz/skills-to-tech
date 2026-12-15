/**
 * Recruiter tokens (owner 2026-12-13): recruiters buy tokens; an AI deep search
 * is priced at our AI cost + 100% markup. Before it runs they see "this deep
 * search will use up to X tokens - do you agree?", click yes, and it runs.
 *
 * Feeling first - "I'm in control, no surprise bills":
 *   - 1 token = R1 (TOKEN_ZAR), so the number reads as money.
 *   - QUOTE -> HOLD -> SETTLE, like a card pre-authorisation: the quoted tokens
 *     are reserved when they say yes; they pay actual AI cost x MARKUP, never
 *     more than the quote; the rest is returned automatically. Failed checks
 *     cost nothing.
 *
 * Money maths (all here):
 *   AI cost (USD) from Claude's usage x MARKUP (2 = 100% markup) x USD_ZAR
 *   / TOKEN_ZAR -> tokens. Balances are whole tokens; a search's final charge
 *   is rounded UP to a whole token and capped at the quote.
 *
 * Data: recruiterWallets/{uid} { balance, updatedAt }
 *       recruiterLedger/{auto} { uid, type: purchase|hold|release|adjust, tokens (+/-),
 *                                balanceAfter, matchId?, note, at }
 * Dev mode (no sign-in, local testing) keeps a pretend wallet in memory.
 *
 * Buying: no payment provider yet - "Buy tokens" sends a purchase request;
 * the owner invoices and credits with:  node scripts/make-recruiter.js credit <email> <tokens> "<note>"
 */
const express = require('express');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { HttpError } = require('./http');

const db = () => getFirestore();
const MARKUP = Number(process.env.RECRUITER_MARKUP || 2); // 2 = cost + 100%
const USD_ZAR = Number(process.env.USD_ZAR || 18.5); // update when the rand moves
const TOKEN_ZAR = Number(process.env.TOKEN_ZAR || 1); // 1 token = R1
// Claude list prices, USD per million tokens (engine/claude.js MODEL / FAST_MODEL)
const PRICES = {
  'claude-opus-5-5': { in: 4, out: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125 }, // prompts up to 100K tokens
};
const PRICE = PRICES['claude-opus-5-5']; // unknown model -> charge as the dearest
const PACKS = [
  { tokens: 100, zar: 100, label: 'Starter' },
  { tokens: 500, zar: 500, label: 'Team' },
  { tokens: 2000, zar: 2000, label: 'Agency' },
];
const DEV_START = 150;

/** What one Claude call cost us, in USD. */
function usdOf(usage = {}, model) {
  const p = PRICES[String(model || '').replace(/-\d{8}$/, '')] || PRICE;
  return (
    ((usage.input_tokens || 0) * p.in +
      (usage.output_tokens || 0) * p.out +
      (usage.cache_read_input_tokens || 0) * p.cacheRead +
      (usage.cache_creation_input_tokens || 0) * p.cacheWrite) /
    1e6
  );
}
/** What the recruiter pays for that, in (fractional) tokens. */
const tokensOf = (usd) => (usd * MARKUP * USD_ZAR) / TOKEN_ZAR;

// ------------------------------------------------------------- wallet ------
const devWallets = new Map(); // uid -> { balance, ledger: [] }
const walletRef = (uid) => db().doc(`recruiterWallets/${uid}`);

async function balanceOf(req) {
  if (req.dev) return (devWallets.get(req.uid) || { balance: DEV_START }).balance;
  return (await walletRef(req.uid).get()).get('balance') || 0;
}

/**
 * Change a balance atomically and log it. delta < 0 fails (402) if the
 * balance would go below zero. Returns the new balance.
 */
async function move(req, delta, type, note, matchId = null) {
  const entry = { uid: req.uid, type, tokens: delta, note: String(note || '').slice(0, 300), matchId, at: Date.now() };
  if (req.dev) {
    const w = devWallets.get(req.uid) || { balance: DEV_START, ledger: [] };
    if (w.balance + delta < 0) throw new HttpError(402, `You need ${-delta} tokens but have ${w.balance}. Buy tokens to run this search.`);
    w.balance += delta;
    w.ledger.unshift({ ...entry, balanceAfter: w.balance });
    devWallets.set(req.uid, w);
    return w.balance;
  }
  return db().runTransaction(async (t) => {
    const snap = await t.get(walletRef(req.uid));
    const bal = snap.get('balance') || 0;
    if (bal + delta < 0) throw new HttpError(402, `You need ${-delta} tokens but have ${bal}. Buy tokens to run this search.`);
    t.set(walletRef(req.uid), { balance: bal + delta, updatedAt: Date.now() }, { merge: true });
    t.create(db().collection('recruiterLedger').doc(), { ...entry, balanceAfter: bal + delta });
    return bal + delta;
  });
}

async function ledgerOf(req, n = 25) {
  if (req.dev) return (devWallets.get(req.uid)?.ledger || []).slice(0, n);
  const snap = await db().collection('recruiterLedger').where('uid', '==', req.uid).get();
  return snap.docs.map((d) => d.data()).sort((a, b) => b.at - a.at).slice(0, n);
}

// ------------------------------------------------- hold / charge / settle ------
/** Reserve the quoted tokens for a search (the recruiter said yes). */
const hold = (req, matchId, tokens, title) => move(req, -tokens, 'hold', `Reserved for deep search: ${title}`, matchId);

/** Add the cost of one Claude call to a search's running total. */
async function addCost(req, m, usage, model) {
  const usd = usdOf(usage, model);
  m.spentUsd = (m.spentUsd || 0) + usd;
  if (!req.dev) await db().doc(`recruiterMatches/${m.id}`).update({ spentUsd: FieldValue.increment(usd) });
  return usd;
}

/**
 * Close a search: final charge = actual cost x markup, rounded up to a whole
 * token, never more than the quote; the rest of the hold goes back.
 * Idempotent (only the first call settles).
 */
async function settle(req, m) {
  if (m.settled || !m.heldTokens) return m.settlement || null;
  let spentUsd = m.spentUsd || 0;
  if (!req.dev) {
    // claim the settlement atomically so two calls can't both refund
    const claimed = await db().runTransaction(async (t) => {
      const ref = db().doc(`recruiterMatches/${m.id}`);
      const s = await t.get(ref);
      if (s.get('settled')) return null;
      spentUsd = s.get('spentUsd') || 0;
      t.update(ref, { settled: true });
      return true;
    });
    if (!claimed) return m.settlement || null;
  }
  const used = Math.min(m.heldTokens, Math.ceil(tokensOf(spentUsd) - 1e-9));
  const back = m.heldTokens - used;
  if (back > 0) await move(req, back, 'release', `Returned unused tokens: ${m.requirements?.title || 'deep search'}`, m.id);
  const settlement = { used, returned: back, quoted: m.heldTokens, costUsd: Math.round(spentUsd * 10000) / 10000, at: Date.now() };
  m.settled = true;
  m.settlement = settlement;
  if (!req.dev) await db().doc(`recruiterMatches/${m.id}`).update({ settlement });
  return settlement;
}

// --------------------------------------------------------------- routes ------
function makeRouter(rec, settleStale) {
  const router = express.Router();
  router.get(
    '/',
    rec.recruiterOnly(async (req, res) => {
      await settleStale(req); // close abandoned searches first, so the balance is right
      const [balance, ledger] = await Promise.all([balanceOf(req), ledgerOf(req)]);
      res.json({ balance, ledger, packs: PACKS, tokenZar: TOKEN_ZAR, dev: !!req.dev });
    }),
  );
  /** "Buy tokens": until a payment provider is connected, log a purchase request for the owner. */
  router.post(
    '/request',
    rec.recruiterOnly(async (req, res) => {
      const pack = PACKS.find((p) => p.tokens === Number(req.body?.tokens));
      if (!pack) throw new HttpError(400, 'Choose one of the token packs.');
      if (req.dev) {
        await move(req, pack.tokens, 'purchase', `${pack.label} pack (test mode: added instantly)`);
        return res.json({ ok: true, added: pack.tokens });
      }
      await db().collection('recruiterPurchaseRequests').add({ uid: req.uid, name: req.recruiter.name || '', company: req.recruiter.company || '', pack, at: Date.now(), status: 'requested' });
      res.json({ ok: true, requested: pack.tokens });
    }),
  );
  return router;
}

module.exports = { MARKUP, USD_ZAR, TOKEN_ZAR, PRICE, PRICES, PACKS, usdOf, tokensOf, balanceOf, move, hold, addCost, settle, makeRouter };
