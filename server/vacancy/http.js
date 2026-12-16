/**
 * Polite, honest fetching for the vacancy scraper (spec Part A, §4/§6/§10).
 *
 *   - Identifies itself truthfully (BOT_UA) - no disguised browsers, no proxy
 *     rotation. If a site blocks us, we stop and log it; we never work around it.
 *   - Obeys robots.txt for our user-agent (checked before every request).
 *   - One request per host every `rateMs` (default 3s) - spread out, low load.
 *   - Controlled retries with back-off on network errors / 5xx / 429.
 *   - Never sends cookies, logins or anything that bypasses access controls.
 */
const robotsParser = require('robots-parser');

const BOT_UA = 'SkillsToTechBot/1.0 (+https://www.umncube.co.za/skillstotech/bot)';
const robotsCache = new Map(); // origin -> parser
const lastHit = new Map(); // host -> timestamp

class BlockedError extends Error {}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function robotsFor(origin) {
  if (robotsCache.has(origin)) return robotsCache.get(origin);
  let txt = '';
  try {
    const r = await fetch(`${origin}/robots.txt`, { headers: { 'User-Agent': BOT_UA }, signal: AbortSignal.timeout(15000) });
    if (r.ok) txt = await r.text();
  } catch {
    /* no robots.txt reachable -> treat as allowed */
  }
  const parser = robotsParser(`${origin}/robots.txt`, txt);
  robotsCache.set(origin, parser);
  return parser;
}

async function isAllowed(url) {
  const u = new URL(url);
  const robots = await robotsFor(u.origin);
  return robots.isAllowed(url, BOT_UA) !== false;
}

/**
 * Fetch a page politely. Returns { status, url, text }.
 * Throws BlockedError when robots.txt disallows us or the site refuses us (401/403).
 */
async function politeFetch(url, { rateMs = 3000, retries = 2, timeoutMs = 30000 } = {}) {
  if (!(await isAllowed(url))) throw new BlockedError(`robots.txt disallows ${url}`);
  const host = new URL(url).host;
  for (let attempt = 0; ; attempt++) {
    // book the next free slot for this host BEFORE waiting, so two scrapers on the same website
    // (myjobmag + myjobmag-wide run at the same time) still take turns, one request every rateMs
    const slot = Math.max(Date.now(), (lastHit.get(host) || 0) + rateMs);
    lastHit.set(host, slot);
    if (slot > Date.now()) await wait(slot - Date.now());
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': BOT_UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-ZA,en;q=0.9' },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 401 || res.status === 403) throw new BlockedError(`${host} refused access (${res.status})`);
      if ((res.status >= 500 || res.status === 429) && attempt < retries) {
        await wait(5000 * (attempt + 1));
        continue;
      }
      return { status: res.status, url: res.url, text: res.status < 400 ? await res.text() : '' };
    } catch (e) {
      if (e instanceof BlockedError) throw e;
      if (attempt >= retries) throw e;
      await wait(5000 * (attempt + 1));
    }
  }
}

module.exports = { politeFetch, isAllowed, BlockedError, BOT_UA };
