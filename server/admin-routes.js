/**
 * Admin endpoints for the vacancy engine (spec §45 data; the visual admin
 * dashboard is phase 2). Protected by the ADMIN_KEY header (server/.env).
 *
 *   GET  /admin/stats         bucket + source health + last runs + common gaps
 *   POST /admin/scrape        run the scraper now (body: { sourceIds?, maxDetailsPerSource? })
 */
const express = require('express');
const { getFirestore } = require('firebase-admin/firestore');
const { runScrape } = require('./vacancy/run');
const bucket = require('./vacancy/bucket');

const router = express.Router();
const db = () => getFirestore();

router.use((req, res, next) => {
  if (!process.env.ADMIN_KEY || req.get('x-admin-key') !== process.env.ADMIN_KEY) return res.status(403).json({ error: 'Forbidden' });
  next();
});

router.get('/stats', async (req, res) => {
  const [vac, sources, runs, meta, opps] = await Promise.all([
    db().collection('vacancies').get(),
    db().collection('vacancySources').get(),
    db().collection('scrapeRuns').orderBy('startedAt', 'desc').limit(7).get(),
    db().doc('vacancyMeta/state').get(),
    db().collection('opportunities').get(),
  ]);
  const today = bucket.today();
  const count = (f) => vac.docs.filter((d) => f(d.data())).length;
  const by = (k) => vac.docs.reduce((m, d) => {
    const v = d.data();
    if (v.status !== 'active') return m;
    const key = typeof k === 'function' ? k(v) : v[k];
    m[key || 'unknown'] = (m[key || 'unknown'] || 0) + 1;
    return m;
  }, {});
  const gaps = {};
  opps.docs.forEach((d) => (d.get('items') || []).forEach((o) => o.toLearn.forEach((t) => (gaps[t.name] = (gaps[t.name] || 0) + 1))));
  res.json({
    totals: {
      discovered: vac.size,
      active: count((v) => v.status === 'active'),
      withClosingDate: count((v) => !!v.closingDate),
      active14Days: count((v) => v.status === 'active' && v.closingDate >= new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)),
      expired: count((v) => v.status === 'expired'),
      withdrawn: count((v) => v.status === 'withdrawn'),
      quarantined: count((v) => v.status === 'quarantined'),
      notTech: count((v) => v.status === 'not_tech'),
      noClosingDate: count((v) => v.status === 'no_closing_date'),
      insufficientDetail: count((v) => v.status === 'insufficient_detail'),
      duplicatesMerged: vac.docs.reduce((n, d) => n + Math.max(0, (d.get('sources') || []).length - 1), 0),
      referrals: meta.get('referrals') || 0,
      usersWithOpportunities: opps.size,
      avgOpportunitiesPerUser: opps.size ? Math.round(opps.docs.reduce((n, d) => n + (d.get('items') || []).length, 0) / opps.size) : 0,
      today,
    },
    activeBySource: by((v) => (v.sourceIds || []).join('+')),
    activeByOccupation: by('occupation'),
    activeByProvince: by((v) => v.location?.province),
    sources: sources.docs.map((d) => d.data()),
    recentRuns: runs.docs.map((d) => d.data()),
    commonMissingSkills: Object.entries(gaps).sort((a, b) => b[1] - a[1]).slice(0, 15),
  });
});

router.post('/scrape', express.json(), async (req, res) => {
  const summary = await runScrape({ sourceIds: req.body?.sourceIds, maxDetailsPerSource: req.body?.maxDetailsPerSource });
  res.json(summary);
});

module.exports = router;
