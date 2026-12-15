/**
 * One official page -> the offers on it, in plain words (vouchers/run.js).
 *
 * Trust rules (an offer that breaks one is dropped, never "fixed up"):
 *   - `evidence` must be words copied from the page itself; we check they are really there.
 *   - kind is one of KINDS; a sweepstake is a chance to win, never "free".
 *   - dates must be real YYYY-MM-DD dates printed on the page (no guessing).
 */
const cheerio = require('cheerio');
const { chatJson } = require('../engine/ai');
const { OFFER_WORDS } = require('./sources');

const KINDS = ['free_exam', 'free_if_eligible', 'discount', 'prize_draw', 'free_training'];
const AUDIENCES = ['anyone', 'students', 'attendees', 'holders', 'buyers'];
const MAX_TEXT = 12000;

/** Readable text of a page; long pages keep only the parts around offer words. */
function pageText(html) {
  const $ = cheerio.load(html || '');
  $('script,style,noscript,svg,nav,footer,header,form,iframe').remove();
  const text = $('main').text() || $('body').text();
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= MAX_TEXT) return clean;
  const parts = clean.match(/.{1,500}(\s|$)/g) || [];
  const keep = new Set();
  parts.forEach((p, i) => OFFER_WORDS.test(p) && [i - 1, i, i + 1].forEach((k) => k >= 0 && k < parts.length && keep.add(k)));
  return [...keep].sort((a, b) => a - b).map((i) => parts[i]).join(' … ').slice(0, MAX_TEXT);
}

const norm = (s) => String(s || '').toLowerCase().replace(/[“”"'‘’]/g, '').replace(/\s+/g, ' ').trim();
const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));

const SYSTEM = `You read ONE official web page from a tech company and list the certification exam offers on it, for South African career-switchers with no tech background. Respond with JSON only:
{"offers":[{
 "title": "short name of the offer, e.g. 'AfroTech 2026: free Microsoft exam'",
 "certification": "the exam(s) it pays for, with code if shown, e.g. 'Azure Fundamentals (AZ-900)'. If any exam from a list, say 'Any Microsoft Fundamentals exam'",
 "kind": "free_exam (anyone can get a 100% free exam) | free_if_eligible (100% free but only for a group: event attendees, students, educators, challenge finishers) | discount (part off) | prize_draw (a chance to win a voucher) | free_training (free course/practice, the exam itself is NOT free)",
 "percent": number off the exam price, 100 if free, null if unknown,
 "who": "who can get it, one plain sentence",
 "audience": "anyone (any adult can sign up online and get it) | students (anyone enrolled at a school, college or university) | attendees (only people at a specific event or programme) | holders (only people who were already given a code earlier; new people can no longer get one) | buyers (only people who pay for something first, e.g. a free retake after buying an exam)",
 "southAfrica": "yes | no | unknown - can someone in South Africa get it (look for country lists or exclusions)",
 "steps": ["2-5 short steps to get it, in plain words, only from the page"],
 "getBy": "YYYY-MM-DD last day to claim/enter/register, or null if not printed",
 "examBy": "YYYY-MM-DD last day to take the exam with it, or null if not printed",
 "meaning": "1-2 plain sentences: what this certificate proves and which entry-level jobs it helps with. No jargon",
 "evidence": "copy 8-30 words EXACTLY from the page that show the exam is free/discounted (or the prize)"
}]}
Rules: only offers that pay for a certification EXAM (fully or partly), or free_training when the page is clearly about preparing for one. Do not invent anything not on the page. Dates must be printed on the page. If the page has no such offer, return {"offers":[]}.`;

async function extractOffers({ url, text, provider, today }) {
  const out = await chatJson(SYSTEM, `Today is ${today}. Company: ${provider}. Page: ${url}\n\nPAGE TEXT:\n${text}`, { maxTokens: 3000, timeoutMs: 90000 });
  const page = norm(text);
  return (out.offers || [])
    .filter((o) => o && KINDS.includes(o.kind) && o.title && o.certification)
    .filter((o) => {
      const ev = norm(o.evidence);
      return ev.length >= 20 && (page.includes(ev) || page.includes(ev.slice(0, 60)));
    })
    .filter((o) => o.southAfrica !== 'no')
    .map((o) => ({
      provider,
      title: String(o.title).slice(0, 120),
      certification: String(o.certification).slice(0, 160),
      kind: o.kind,
      percent: Number.isFinite(o.percent) ? Math.max(0, Math.min(100, o.percent)) : null,
      who: String(o.who || '').slice(0, 300),
      audience: AUDIENCES.includes(o.audience) ? o.audience : 'attendees', // unsure = not for everyone
      southAfrica: o.southAfrica === 'yes' ? 'yes' : 'unknown',
      steps: (Array.isArray(o.steps) ? o.steps : []).map(String).filter(Boolean).slice(0, 5),
      getBy: isDate(o.getBy) ? o.getBy : null,
      examBy: isDate(o.examBy) ? o.examBy : null,
      meaning: String(o.meaning || '').slice(0, 400),
      evidence: String(o.evidence).slice(0, 300),
      url,
    }));
}

module.exports = { extractOffers, pageText, KINDS, AUDIENCES };
