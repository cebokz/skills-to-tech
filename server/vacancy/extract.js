/**
 * Turns a vacancy detail page into a base record (no AI): the schema.org
 * JobPosting JSON-LD most SA boards publish + the full description text.
 *
 *   extractPosting(html, url, { descriptionSelector }) -> {
 *     title, employer, employerId?, datePosted, validThrough (YYYY-MM-DD|null),
 *     employmentType, country, province, city, remoteType?, salaryText,
 *     identifier, description (plain text, trimmed), url
 *   } | null
 *
 * Dates are only taken as written by the source - never estimated.
 */
const cheerio = require('cheerio');

function parseDate(v) {
  if (!v) return null;
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/); // 2026-12-01 or 2026/12/01 ...
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/); // 01/12/2026 (SA day-first)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function findJobPosting(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findJobPosting(n);
      if (hit) return hit;
    }
    return null;
  }
  const type = node['@type'];
  if (type === 'JobPosting' || (Array.isArray(type) && type.includes('JobPosting'))) return node;
  if (node['@graph']) return findJobPosting(node['@graph']);
  return null;
}

/** Decode HTML entities (repeatedly - some sources double-encode: &amp;amp;). */
function decode(s) {
  let out = String(s || '');
  for (let i = 0; i < 3 && /&[a-z#0-9]+;/i.test(out); i++) out = cheerio.load(`<p>${out}</p>`)('p').text();
  return out.trim();
}

const text = (html) =>
  cheerio
    .load(`<div>${html || ''}</div>`)('div')
    .first()
    .text()
    .replace(/ /g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();

function extractPosting(html, url, { descriptionSelector } = {}) {
  const $ = cheerio.load(html);
  let posting = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    if (posting) return;
    const raw = $(el).contents().text();
    try {
      posting = findJobPosting(JSON.parse(raw));
    } catch {
      // Some sites (e.g. CareerJunction) put raw line breaks/tabs inside JSON
      // strings, which strict JSON rejects. Control characters are only ever
      // whitespace here, so replacing them with spaces is safe.
      try {
        posting = findJobPosting(JSON.parse(raw.replace(/[\u0000-\u001F]+/g, ' ')));
      } catch {
        /* genuinely invalid - skip it */
      }
    }
  });
  if (!posting) return null;

  // Full description: the page's description block (JSON-LD is often truncated).
  let description = '';
  if (descriptionSelector && $(descriptionSelector).length) {
    const el = $(descriptionSelector).first();
    el.find('script,style,button,form').remove();
    el.find('br').replaceWith('\n');
    el.find('p,li,h1,h2,h3,h4,div').each((_, n) => $(n).append('\n'));
    description = el.text().replace(/ /g, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  }
  if (description.length < 200) description = text(posting.description);

  const addr = [].concat(posting.jobLocation || [])[0]?.address || {};
  const org = posting.hiringOrganization || {};
  const salary = posting.baseSalary?.value;
  return {
    url,
    title: decode(posting.title),
    employer: decode(org.name || posting.identifier?.name),
    identifier: posting.identifier?.value ? String(posting.identifier.value) : null,
    datePosted: parseDate(posting.datePosted),
    validThrough: parseDate(posting.validThrough),
    employmentType: [].concat(posting.employmentType || []).join(', '),
    country: String(addr.addressCountry?.name || addr.addressCountry || '').trim(),
    province: String(addr.addressRegion || '').trim(),
    city: String(addr.addressLocality || '').trim(),
    remoteType: posting.jobLocationType === 'TELECOMMUTE' ? 'remote' : null,
    salaryText: salary ? [salary.minValue, salary.maxValue, salary.value].filter(Boolean).join(' - ') + (posting.baseSalary?.currency ? ` ${posting.baseSalary.currency}` : '') : '',
    industry: String(posting.industry || '').trim(),
    description: description.slice(0, 12000),
  };
}

module.exports = { extractPosting, parseDate, decode };
