/**
 * Run the vacancy scraper once, by hand (the cloud runs it daily).
 *   node scripts/scrape-once.js                       full run
 *   node scripts/scrape-once.js careers24 3 "data analyst,python"   source, max adverts, keywords
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { initializeApp, cert } = require('firebase-admin/app');
initializeApp({ credential: cert(require('../secrets/firebase-admin.json')) });
const { runScrape } = require('../vacancy/run');

const [sourceId, max, kws] = process.argv.slice(2);
runScrape({
  sourceIds: sourceId ? [sourceId] : undefined,
  maxDetailsPerSource: max ? Number(max) : undefined,
  keywords: kws ? kws.split(',') : undefined,
  pagesPerKeyword: kws ? 1 : undefined,
}).then((s) => {
  console.log(JSON.stringify(s.sources, null, 1).slice(0, 2500));
  process.exit(0);
});
