/**
 * The free exam voucher scan (vouchers/sources.js says where, extract.js how).
 *   Cloud: s2tVoucherScan (functions.js), Monday and Thursday 04:30 South African time.
 *   Laptop: node server/scripts/scan-vouchers.js [--file out.json]
 *
 * Saved as ONE document, vouchers/latest:
 *   { scannedAt, offers[], pages{url: {hash, offers[]}}, sources[{id, ok, pages, error}] }
 * A page whose text has not changed since the last scan reuses its offers (no AI call).
 * Status is worked out when the app asks (routes.js statusOf), so an offer ends on its date
 * even between scans.
 */
const crypto = require('crypto');
const { politeFetch } = require('../vacancy/http');
const { SOURCES, OFFICIAL } = require('./sources');
const { extractOffers, pageText } = require('./extract');

const sha = (s) => crypto.createHash('sha1').update(s).digest('hex');
const today = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10); // South African date
const idOf = (o) => sha(`${o.provider}|${o.certification}|${o.title}`.toLowerCase()).slice(0, 16);

async function get(url) {
  const r = await politeFetch(url, { rateMs: 2500, retries: 1, timeoutMs: 30000 });
  if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
  return r.text;
}

async function runVoucherScan({ previous = null, log = console.log } = {}) {
  const pages = {};
  const offers = [];
  const sources = [];
  for (const src of SOURCES) {
    const s = { id: src.id, ok: true, pages: 0, error: null };
    let urls = [];
    try {
      urls = await src.pages(get);
    } catch (e) {
      Object.assign(s, { ok: false, error: e.message });
    }
    for (const url of urls) {
      try {
        if (!OFFICIAL.includes(new URL(url).host)) continue; // official websites only
        const text = pageText(await get(url));
        if (text.length < 200) continue; // nothing readable (built by JavaScript)
        const hash = sha(text);
        const old = previous?.pages?.[url];
        const found = old?.hash === hash ? old.offers : await extractOffers({ url, text, provider: src.name, today: today() });
        pages[url] = { hash, offers: found };
        offers.push(...found);
        s.pages++;
      } catch (e) {
        s.error = `${url}: ${e.message}`.slice(0, 200);
        if (previous?.pages?.[url]) {
          pages[url] = previous.pages[url]; // keep what we knew if a page fails once
          offers.push(...previous.pages[url].offers);
        }
      }
    }
    sources.push(s);
    log(`[vouchers] ${src.id}: ${s.pages} pages read${s.error ? ` (last problem: ${s.error})` : ''}`);
  }
  // the same offer can be on two pages (terms + FAQ): keep one
  const seen = new Map();
  offers.forEach((o) => seen.set(idOf(o), { id: idOf(o), ...o, source: 'scan' }));
  const result = { scannedAt: Date.now(), offers: [...seen.values()], pages, sources };
  log(`[vouchers] ${result.offers.length} offers found`);
  return result;
}

module.exports = { runVoucherScan, today };
