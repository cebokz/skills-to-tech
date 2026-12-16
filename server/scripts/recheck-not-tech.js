/**
 * One-off (owner 2026-12-16, "tech edge" jobs): re-read the OPEN adverts we filed as "not tech" under
 * the old rule, when the advert names a specific tech skill (vacancy/run.js TECH_WORDS). Under the new
 * rule an accountant job with "SQL an advantage" or a data job needing years in food science is kept.
 *
 *   node scripts/recheck-not-tech.js          # count only, no AI
 *   node scripts/recheck-not-tech.js --run    # re-read them (job-feed AI budget, ~$0.002 each)
 *
 * Updates each vacancy IN PLACE (same id, so nobody's saved jobs move). Stops when the day's
 * job-feed AI budget is used up (engine/ai.js).
 */
require('dotenv').config({ quiet: true }); // run from server/
const { initializeApp, cert } = require('firebase-admin/app');
initializeApp({ credential: cert(require('../secrets/firebase-admin.json')) });
const bucket = require('../vacancy/bucket');
const ai = require('../engine/ai');
const { analyzeVacancy } = require('../vacancy/analyze');
const { TECH_WORDS } = require('../vacancy/run');

const RUN = process.argv.includes('--run');

(async () => {
  const minClose = bucket.addDaysToToday(2);
  const snap = await bucket.db().collection('vacancies').where('status', '==', 'not_tech').get();
  const todo = snap.docs.filter((d) => {
    const v = d.data();
    return v.closingDate && v.closingDate >= minClose && TECH_WORDS.test(`${v.title}\n${v.description || ''}`);
  });
  console.log(`${snap.size} not-tech, ${todo.length} still open and naming a tech skill`);
  if (!RUN) return process.exit(0);

  let kept = 0;
  let still = 0;
  for (const d of todo) {
    if (!(await ai.jobBudgetLeft())) {
      console.log("stopped: today's job-feed AI budget is used up");
      break;
    }
    const v = d.data();
    const base = {
      url: v.advertUrl,
      title: v.title,
      employer: v.employer,
      description: v.description || '',
      city: v.location?.city || '',
      province: v.location?.province || '',
      country: 'South Africa',
      validThrough: v.closingDateSource === 'advert text' ? null : v.closingDate,
      datePosted: v.datePosted,
      employmentType: v.employmentType,
    };
    try {
      const a = await analyzeVacancy(base);
      const qa = bucket.qualityCheck(base, a);
      const now = Date.now();
      await d.ref.set(
        {
          industry: a.industry,
          occupation: a.occupation,
          techReason: a.techReason,
          techEdge: !!a.techEdge,
          edgeSkills: a.edgeSkills || [],
          responsibilities: a.responsibilities,
          requirements: a.requirements,
          closingDate: qa.closingDate,
          closingDateSource: qa.closingDateSource,
          status: qa.status,
          statusReasons: qa.reasons,
          version: (v.version || 1) + 1,
          lastModifiedAt: now,
          lastVerifiedAt: now,
        },
        { merge: true },
      );
      for (const s of v.sources || []) await bucket.urlRef(s.url).set({ status: qa.status, vacancyId: v.vacancyId }, { merge: true });
      if (qa.status === 'active') kept++;
      else still++;
      console.log(`${qa.status.padEnd(20)} ${a.techEdge ? 'EDGE ' + a.edgeSkills.join(', ') : ''}  ${v.title} (${v.employer})`);
    } catch (e) {
      console.log(`error ${v.title}: ${e.message}`);
    }
  }
  if (kept) await bucket.bumpVersion(); // people's lists pick the new jobs up on their next rebuild
  console.log(`done: ${kept} now in the job feed, ${still} still left out`);
  process.exit(0);
})();
