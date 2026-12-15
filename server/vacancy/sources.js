/**
 * Vacancy source registry + adapters (spec §4, §6).
 *
 * Every adapter has the same shape, so sources can be added, disabled or
 * swapped (e.g. for an official feed/API) without touching the matching engine:
 *   {
 *     id, name, kind, enabled, status note,
 *     listingUrls(keyword, page) -> URL       (search results page)
 *     parseListing(html) -> [detail URLs]
 *     descriptionSelector                      (CSS selector of the full ad text)
 *   }
 * Detail pages are parsed generically from their schema.org JobPosting data
 * (extract.js). Robots.txt is enforced in http.js for every request.
 *
 * Source review (2026-12-01): robots.txt checked; all crawled as
 * "SkillsToTechBot" (honest identity). Sites that refuse the bot are disabled,
 * never worked around.
 */
const cheerio = require('cheerio');

const abs = (base, href) => new URL(href, base).toString().split('#')[0];

const SOURCES = [
  {
    id: 'careers24',
    name: 'Careers24',
    kind: 'job board',
    enabled: false,
    note: 'Disabled: refuses SkillsToTechBot with HTTP 403 since 2026-12-01. Not worked around. Revisit with a partner feed.',
    listingUrl: (kw, page) =>
      `https://www.careers24.com/jobs/kw-${encodeURIComponent(kw.toLowerCase().replace(/\s+/g, '-'))}/${page > 1 ? `?page=${page}` : ''}`,
    parseListing(html, base) {
      const $ = cheerio.load(html);
      const urls = new Set();
      $('a[href*="/jobs/adverts/"]').each((_, a) => {
        const href = $(a).attr('href').split('?')[0];
        if (/\/jobs\/adverts\/\d+-/.test(href)) urls.add(abs(base, href));
      });
      return [...urls];
    },
    descriptionSelector: '.v-descrip',
  },
  {
    id: 'careerjunction',
    name: 'CareerJunction',
    kind: 'job board',
    enabled: true,
    note: 'robots.txt: Allow / for all agents (except private profile pages). JSON-LD JobPosting with validThrough.',
    listingUrl: (kw, page) => `https://www.careerjunction.co.za/jobs/results?keywords=${encodeURIComponent(kw)}${page > 1 ? `&page=${page}` : ''}`,
    parseListing(html, base) {
      const $ = cheerio.load(html);
      const urls = new Set();
      $('a[href]').each((_, a) => {
        const href = $(a).attr('href');
        if (/-job-\d+\.aspx$/i.test(href)) urls.add(abs(base, href.replace(/^https?:\/\/[^/]+(?=https?:)/, '')));
      });
      return [...urls];
    },
    descriptionSelector: '.job-details',
    // Closed adverts still return 200 but drop their JobPosting JSON-LD. (The
    // "This job is expired" banner is in every page's template - not a signal.)
    missingPostingMeansClosed: true,
  },
  {
    id: 'pnet',
    name: 'PNet',
    kind: 'job board',
    enabled: false,
    note: 'Disabled: job pages do not respond to an identified crawler (2026-12-01). Not worked around. Revisit with a partner feed.',
    listingUrl: () => null,
    parseListing: () => [],
  },
  {
    id: 'indeed',
    name: 'Indeed South Africa',
    kind: 'job board',
    enabled: false,
    note: 'Disabled: refuses automated access (HTTP 403). Not worked around.',
    listingUrl: () => null,
    parseListing: () => [],
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    kind: 'job board',
    enabled: false,
    note: 'Disabled: requires login / anti-bot evasion - prohibited by our rules.',
    listingUrl: () => null,
    parseListing: () => [],
  },
];

/**
 * Search terms covering technology-related work (spec §5) - including
 * technology-enabled roles outside tech companies.
 */
const KEYWORDS = [
  'data analyst',
  'business intelligence',
  'power bi',
  'software developer',
  'python',
  'sql',
  'systems analyst',
  'business analyst',
  'erp',
  'sap',
  'automation',
  'rpa',
  'cyber security',
  'it audit',
  'cloud engineer',
  'devops',
  'database administrator',
  'it project manager',
  'product manager',
  'digital marketing',
  'ux designer',
  'qa tester',
  'it support',
  'network engineer',
  'supply chain analyst',
  'financial systems',
  'data engineer',
  'machine learning',
  // entry-level tech (persona test 2026-12-06: the pool was mostly senior roles,
  // so school leavers, career changers and blue-collar workers saw almost nothing)
  'helpdesk',
  'service desk',
  'desktop support',
  'technical support',
  'it technician',
  'junior developer',
  'junior data analyst',
  'graduate programme',
  'it learnership',
  'it internship',
  'software tester',
  'network technician',
  'data capturer',
  'social media',
  'ecommerce',
  'gis',
  'cad technician',
  'maintenance planner',
  'scada',
];

module.exports = { SOURCES, KEYWORDS };
