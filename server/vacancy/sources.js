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
const pages = (first, n) => Array.from({ length: n }, (_, i) => (i ? `${first}/${i + 1}` : first));
const safeJson = (t) => {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
};
// A job is in South Africa when its location says so (company boards list worldwide jobs).
const SA = /south africa|johannesburg|cape town|durban|pretoria|sandton|centurion|stellenbosch|gauteng|western cape|kwazulu|gqeberha|port elizabeth|midrand|rosebank|bloemfontein/i;
// Employers on Greenhouse / Ashby with South African jobs (checked 2026-12-16). Add more freely:
// a board with no SA jobs costs one request a run.
const GREENHOUSE = ['luno', 'offerzen', 'entersekt', 'elastic'];
// MyJobMag fields outside IT where tech skills give an edge (slugs from its sitemap, 2026-12-16)
const WIDE_FIELDS = [
  'accounting-audit', 'banking', 'insurance', 'risk-compliance', 'research-data-analysis', 'research', 'science',
  'pharmaceutical', 'medical', 'engineering', 'manufacturing', 'logistics', 'procurement-store-keeping', 'human-resources',
  'legal', 'consultancy', 'project-management', 'product-management', 'marketing-communication', 'agriculture',
  'safety-and-environment-hse', 'graduate-jobs', 'strategic-top-management',
];
const ASHBY = ['ozow'];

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
    id: 'myjobmag',
    name: 'MyJobMag South Africa',
    kind: 'job board',
    enabled: true,
    note: 'robots.txt (2026-12-16): search URLs with ? are disallowed, so we read the plain "jobs by field" pages (allowed). Job pages carry JSON-LD JobPosting with validThrough. Includes government posts (SARS, Treasury, metros).',
    // no keyword search (disallowed) - the field pages, newest first
    listingUrls: () => [
      // IT only: other fields were mostly non-tech adverts - an AI read paid for, then thrown away
      ...pages('https://www.myjobmag.co.za/jobs-by-field/information-technology', 25),
    ],
    parseListing(html, base) {
      const $ = cheerio.load(html);
      const urls = new Set();
      $('a[href^="/job/"]').each((_, a) => urls.add(abs(base, $(a).attr('href').split('?')[0])));
      return [...urls];
    },
    missingPostingMeansClosed: true,
  },
  {
    // owner 2026-12-16: jobs OUTSIDE IT where a tech skill is asked for or is a plus (an accountant
    // + SQL, an investigator + Python, "data analyst with 13 years in food science"). Same site,
    // other fields; politeFetch makes both MyJobMag scrapers share one request every 3s.
    id: 'myjobmag-wide',
    name: 'MyJobMag South Africa (other fields, tech skills)',
    kind: 'job board',
    enabled: true,
    note: 'The professional "jobs by field" pages outside IT (allowed by robots.txt). Only adverts that name a specific tech skill (SQL, Python, advanced Excel, Power BI...) get an AI read - the rest are noted as not-tech for free.',
    listingUrls: () => WIDE_FIELDS.flatMap((f) => pages(`https://www.myjobmag.co.za/jobs-by-field/${f}`, 3)),
    parseListing(html, base) {
      const $ = cheerio.load(html);
      const urls = new Set();
      $('a[href^="/job/"]').each((_, a) => urls.add(abs(base, $(a).attr('href').split('?')[0])));
      return [...urls];
    },
    missingPostingMeansClosed: true,
    needsTechWords: true, // free check before the AI read (vacancy/run.js TECH_WORDS)
  },
  {
    id: 'company-greenhouse',
    name: 'Company careers pages (Greenhouse)',
    kind: 'employer',
    enabled: true,
    note: "Employers' own job boards through Greenhouse's public Job Board API (made for publishing jobs). South African locations only. No closing date: open until the employer takes it down, re-checked every run.",
    listingUrls: () => GREENHOUSE.map((c) => `https://boards-api.greenhouse.io/v1/boards/${c}/jobs`),
    parseListing(text, base) {
      const board = base.split('/boards/')[1].split('/')[0];
      const jobs = safeJson(text)?.jobs || [];
      return jobs.filter((j) => SA.test(j.location?.name || '')).map((j) => `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${j.id}`);
    },
    extract(text, url) {
      const j = safeJson(text);
      if (!j?.title) return null;
      const $ = cheerio.load(cheerio.load(`<x>${j.content || ''}</x>`)('x').text()); // content is HTML, escaped once
      $('br').replaceWith('\n');
      $('p,li,h1,h2,h3,h4,div').each((_, n) => $(n).append('\n'));
      const loc = j.location?.name || '';
      return {
        url: j.absolute_url || url,
        title: j.title,
        employer: j.company_name || '',
        identifier: String(j.id),
        datePosted: (j.first_published || j.updated_at || '').slice(0, 10) || null,
        validThrough: null,
        employmentType: (j.metadata || []).find((m) => /type/i.test(m.name))?.value || '',
        country: 'South Africa',
        province: '',
        city: SA.test(loc) && !/^south africa$/i.test(loc.trim()) ? loc.split(',')[0].trim() : '',
        remoteType: /remote/i.test(loc) ? 'remote' : null,
        salaryText: '',
        industry: '',
        description: $.text().replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 12000),
      };
    },
    openUntilRemoved: true,
  },
  {
    id: 'company-ashby',
    name: 'Company careers pages (Ashby)',
    kind: 'employer',
    enabled: true,
    note: "Employers' own job boards through Ashby's public posting API. South African locations only. Job pages carry JSON-LD. No closing date: open until taken down, re-checked every run.",
    listingUrls: () => ASHBY.map((c) => `https://api.ashbyhq.com/posting-api/job-board/${c}`),
    parseListing(text) {
      const jobs = safeJson(text)?.jobs || [];
      return jobs.filter((j) => SA.test(`${j.location || ''} ${JSON.stringify(j.address || {})} ${JSON.stringify(j.secondaryLocations || [])}`)).map((j) => j.jobUrl);
    },
    missingPostingMeansClosed: true,
    openUntilRemoved: true,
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
  // tech skills inside OTHER jobs (owner 2026-12-16: an accountant + SQL, an investigator + Python,
  // a food scientist moving into data) - the advert names the skill, so it's an edge to learn
  'advanced excel',
  'vba',
  'power query',
  'tableau',
  'sas',
  'spss',
  'alteryx',
  'actuarial analyst',
  'financial analyst',
  'fraud analyst',
  'research analyst',
];

module.exports = { SOURCES, KEYWORDS };
