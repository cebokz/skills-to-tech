/**
 * Free exam vouchers - where we look (owner 2026-12-15: "legitimate free exam vouchers such as the
 * Microsoft certs, AWS, cyber security... people don't know how to get them and what they mean").
 *
 * LEGITIMATE = the offer is on the company's OWN website. We never take offers from blogs, Telegram,
 * "voucher sellers" or aggregator sites, and run.js drops any page whose host is not in OFFICIAL.
 * Fetching is the vacancy scraper's (vacancy/http.js): honest bot name, robots.txt obeyed, slow.
 * Sites that refuse the bot are left out, never worked around (2026-12-15: Fortinet robots.txt,
 * blogs.oracle.com and oracle.com 403 - Oracle is therefore in CHECKED, by hand).
 *
 * How each company is found (checked 2026-12-15):
 *   microsoft  learn.microsoft.com's own sitemap of /credentials pages: every voucher offer has an
 *              official "...voucher-terms-and-conditions" / "...official-rules" page with a date.
 *              Only pages changed in the last RECENT_DAYS are read.
 *   aws        the AWS Training and Certification blog's RSS feed (posts about vouchers, discounts,
 *              free retakes, challenges) + the official voucher campaign terms page.
 *   google     the Google Cloud training & certifications blog: links that mention vouchers/offers.
 *   isc2       the "One Million Certified in Cybersecurity" page (free CC exam - ended for new people
 *              2026-05-20; codes already given out work until 2026-12-31).
 *   github     GitHub Education: the student pack (free GitHub certification exams for students).
 */
const cheerio = require('cheerio');

const RECENT_DAYS = 240;
const OFFICIAL = ['learn.microsoft.com', 'aws.amazon.com', 'cloud.google.com', 'www.isc2.org', 'education.github.com'];
const OFFER_WORDS = /voucher|free[- ](certification[- ])?exam|exam[- ]offer|certification[- ]offer|no cost|% off|percent off|discount|free retake|challenge|sweepstake/i;

const xmlUrls = (xml) => {
  const $ = cheerio.load(xml, { xmlMode: true });
  return $('url').map((_, u) => ({ url: $(u).find('loc').text().trim(), at: Date.parse($(u).find('lastmod').text().trim()) || 0 })).get();
};

const SOURCES = [
  {
    id: 'microsoft',
    name: 'Microsoft',
    async pages(get) {
      const xml = await get('https://learn.microsoft.com/_sitemaps/credentials_en-us_1.xml');
      const since = Date.now() - RECENT_DAYS * 864e5;
      return xmlUrls(xml)
        .filter((p) => p.at >= since)
        .filter((p) => /voucher|free-certification-exam|official-rules|skills-challenge$|-challenge$/.test(p.url))
        .filter((p) => !/faq|how-to-redeem|prize|\/images\/|\/posts\/|exam-item-challenge/.test(p.url))
        .sort((a, b) => b.at - a.at)
        .slice(0, 12)
        .map((p) => p.url);
    },
  },
  {
    id: 'aws',
    name: 'AWS',
    async pages(get) {
      const xml = await get('https://aws.amazon.com/blogs/training-and-certification/feed/');
      const $ = cheerio.load(xml, { xmlMode: true });
      const since = Date.now() - 150 * 864e5;
      const posts = $('item')
        .map((_, i) => ({ url: $(i).find('link').text().trim(), text: `${$(i).find('title').text()} ${$(i).find('description').text()}`, at: Date.parse($(i).find('pubDate').text()) || 0 }))
        .get()
        .filter((p) => p.at >= since && OFFER_WORDS.test(p.text))
        .slice(0, 5)
        .map((p) => p.url);
      return ['https://aws.amazon.com/certification/bulk-voucher/terms-and-conditions/', ...posts];
    },
  },
  {
    id: 'google',
    name: 'Google Cloud',
    async pages(get) {
      const base = 'https://cloud.google.com/blog/topics/training-certifications';
      const $ = cheerio.load(await get(base));
      const urls = new Set();
      $('a[href]').each((_, a) => {
        try {
          const u = new URL($(a).attr('href'), base);
          if (u.host === 'cloud.google.com' && u.pathname.startsWith('/blog/') && OFFER_WORDS.test(`${u.pathname} ${$(a).text()}`)) urls.add(u.origin + u.pathname);
        } catch {
          /* not a link */
        }
      });
      return [...urls].slice(0, 5);
    },
  },
  { id: 'isc2', name: 'ISC2', pages: async () => ['https://www.isc2.org/landing/1mcc'] },
  { id: 'github', name: 'GitHub', pages: async () => ['https://education.github.com/pack'] },
];

/**
 * Checked by hand: offers we can't read automatically (the company refuses bots) but that are real.
 * Each shows "Checked by us on <date>"; the API hides it CHECK_DAYS after that date, so someone must
 * re-check the official page and bump checkedAt - never left to go stale.
 */
const CHECK_DAYS = 120;
const oracle = (certification, meaning) => ({
  provider: 'Oracle',
  title: `${certification}: free exam`,
  certification,
  kind: 'free_exam',
  who: 'Anyone with a free Oracle account.',
  audience: 'anyone',
  steps: [
    'Make a free account on Oracle University (mylearn.oracle.com).',
    `Find the free learning path for ${certification} and work through it. The practice exam is included.`,
    'Book the exam from the same page. It costs nothing.',
  ],
  getBy: null,
  examBy: null,
  meaning,
  url: 'https://mylearn.oracle.com/',
  evidenceUrl: 'https://blogs.oracle.com/oracleuniversity/oci-certification-learning-paths-and-exams-2026-updates-now-available',
  checkedAt: '2026-12-15',
});
const CHECKED = [
  oracle('OCI Foundations Associate', 'Proves you understand the basics of cloud computing: servers, storage, networks and security in the cloud. A good first certificate for IT support and junior cloud jobs.'),
  oracle('OCI AI Foundations Associate', 'Proves you understand what AI and machine learning are and how companies use them in the cloud. Useful for any tech job that touches AI.'),
  oracle('OCI Architect Associate', 'A step up: proves you can plan and set up cloud systems. Free in 2026, which is rare for an associate-level exam. Aim for it after Foundations.'),
  {
    provider: 'Cisco',
    title: 'Introduction to Cybersecurity: free course and Cisco badge',
    certification: 'Introduction to Cybersecurity (Cisco badge)',
    kind: 'free_training',
    who: 'Anyone with a free Cisco Networking Academy account.',
    audience: 'anyone',
    steps: [
      'Make a free account on Cisco Networking Academy (netacad.com).',
      'Start "Introduction to Cybersecurity". It takes about 6 hours, at your own pace.',
      'Finish the course and its final quiz to get your Cisco badge. Add it to your CV and LinkedIn.',
    ],
    getBy: null,
    examBy: null,
    meaning: 'Shows you understand online threats and how to protect people and companies. A first step towards cybersecurity and IT support jobs, and towards the Cisco CCST Cybersecurity exam.',
    url: 'https://www.netacad.com/courses/introduction-to-cybersecurity',
    checkedAt: '2026-12-15',
  },
];

module.exports = { SOURCES, CHECKED, CHECK_DAYS, OFFICIAL, OFFER_WORDS };
