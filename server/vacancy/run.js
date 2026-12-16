/**
 * The daily scraping run (spec §7) - central, independent of users.
 *
 * runScrape({ timeBudgetMs, maxDetailsPerSource, keywords, pagesPerKeyword })
 *   for each ENABLED source, in isolation (one failing never affects others):
 *     1. walk keyword search pages -> collect advert URLs
 *     2. for each URL: fetch detail politely; parse JSON-LD + description
 *        - 404/410 on a known advert -> withdrawn
 *        - unchanged fingerprint -> just re-verified (no AI cost)
 *        - new/changed -> AI requirement analysis -> QA -> de-dup -> bucket
 *   then: expire past-closing vacancies, record source health + run log,
 *   bump the bucket version so user recommendations refresh, and tell users
 *   whose In progress job has closed (opportunity/closures.js: email +
 *   in-app notice; their courses are kept), then daily alerts: "closes in 3
 *   days" reminders and "we added N jobs" emails (opportunity/daily-alerts.js).
 *
 * Time-boxed: stops cleanly when the budget runs out; the next run continues
 * (already-processed adverts are skipped by fingerprint).
 */
const { SOURCES, KEYWORDS } = require('./sources');
const { politeFetch, BlockedError } = require('./http');
const { extractPosting } = require('./extract');
const { analyzeVacancy } = require('./analyze');
// A specific tech skill named in an advert (free check before the AI read on wide sources). Plain
// "MS Office" / "computer literate" / "Excel" alone don't count; "advanced Excel", pivot tables, macros do.
const TECH_WORDS = /\b(sql|python|vba|macros?|scripting|power ?bi|tableau|qlik|alteryx|spss|stata|sas\b|r programming|power query|pivot ?tables?|advanced (ms )?excel|excel \(advanced\)|data analy[sz](is|t|e|ing)|data science|machine learning|gis|arcgis|qgis|autocad|cad\b|solidworks|revit|sap\b|erp|crm system|salesforce|javascript|java\b|c#|\.net|matlab|labview|lims|automation|dashboards?|database|programming|coding|software development|cyber ?security|it audit)/i;
const bucket = require('./bucket');
const ai = require('../engine/ai');

const OPEN_DAYS = 21; // a company-careers job with no closing date counts as closing this many days after we last saw it
const AI_AT_ONCE = 6; // adverts read by the AI at the same time, per source (was 3: only ~160 of ~440 got read a night)

async function runScrape({ timeBudgetMs = 25 * 60e3, maxDetailsPerSource = 120, keywords = KEYWORDS, pagesPerKeyword = 2, sourceIds, log = console.log, sources: sourceOverride, persist = true } = {}) {
  // sourceOverride/persist=false: used by acceptance tests (no production writes)
  const started = Date.now();
  const outOfTime = () => Date.now() - started > timeBudgetMs;
  const runId = new Date(started).toISOString().replace(/[:.]/g, '-');
  const summary = { runId, startedAt: started, sources: {} };

  const sources = (sourceOverride || SOURCES).filter((s) => s.enabled && (!sourceIds || sourceIds.includes(s.id)));
  const noop = { set: async () => {}, get: async () => ({ data: () => undefined }) };
  const docRef = (p) => (persist ? bucket.db().doc(p) : noop);
  // Every source at the same time (owner 2026-12-16: "maximum jobs from as many places as
  // possible"). Each is a different website and politeFetch spaces requests per website, so
  // this is just as polite - one slow site no longer eats the others' time.
  await Promise.all(sources.map((source) => scrapeSource(source)));
  async function scrapeSource(source) {
    const st = { listed: 0, fetched: 0, created: 0, updated: 0, unchanged: 0, withdrawn: 0, active: 0, notTech: 0, other: 0, errors: [] };
    summary.sources[source.id] = st;
    const healthRef = docRef(`vacancySources/${source.id}`);
    try {
      // 1. discover advert URLs
      const urls = new Set();
      // A source with fixed pages (listingUrls: field pages, company job APIs) reads each once.
      for (const listUrl of source.listingUrls ? source.listingUrls() : []) {
        if (outOfTime()) break;
        try {
          const res = await politeFetch(listUrl);
          (res.status < 400 ? source.parseListing(res.text, listUrl) : []).forEach((u) => urls.add(u));
        } catch (e) {
          if (e instanceof BlockedError) throw e;
          st.errors.push(`listing ${listUrl}: ${e.message}`);
        }
      }
      for (const kw of source.listingUrls ? [] : keywords) {
        for (let page = 1; page <= pagesPerKeyword; page++) {
          if (outOfTime()) break;
          const listUrl = source.listingUrl(kw, page);
          try {
            const res = await politeFetch(listUrl);
            const found = res.status < 400 ? source.parseListing(res.text, listUrl) : [];
            found.forEach((u) => urls.add(u));
            if (found.length === 0) break; // no more pages
          } catch (e) {
            if (e instanceof BlockedError) throw e; // whole source refuses us -> stop this source
            st.errors.push(`listing ${kw} p${page}: ${e.message}`);
          }
        }
      }
      st.listed = urls.size;
      // Closed adverts drop out of search results, so also re-check the active
      // ones we hold (oldest-checked first, below) or they'd stay "active".
      if (persist) {
        const held = await bucket.db().collection('vacancyUrls').where('sourceId', '==', source.id).where('status', '==', 'active').get();
        held.docs.forEach((d) => urls.add(d.get('url')));
      }
      log(`[${source.id}] ${urls.size} advert URLs found`);

      // 2. details (new/changed first: unknown URLs before known ones)
      const list = [...urls];
      const known = await Promise.all(list.map(async (u) => [u, persist ? (await bucket.urlRef(u).get()).data() : undefined]));
      known.sort((a, b) => (a[1] ? 1 : 0) - (b[1] ? 1 : 0) || (a[1]?.lastFetchedAt || 0) - (b[1]?.lastFetchedAt || 0));

      const inflight = new Set();
      const gone = []; // known adverts whose page lost its posting data (closed)
      let parsed = 0;
      for (const [url, seen] of known.slice(0, maxDetailsPerSource)) {
        if (outOfTime()) break;
        // a not-tech advert checked in the last week: it won't have changed - spend the time on new ones
        if (seen?.status === 'not_tech' && Date.now() - (seen.lastFetchedAt || 0) < 7 * 864e5) {
          st.unchanged++;
          continue;
        }
        if (!(await ai.jobBudgetLeft())) {
          st.errors.push(`stopped: today's job-feed AI budget ($${ai.DAILY_CAP}) is used up - continues tomorrow`);
          break;
        }
        let res;
        try {
          res = await politeFetch(url);
        } catch (e) {
          if (e instanceof BlockedError) throw e;
          st.errors.push(`detail ${url}: ${e.message}`);
          continue;
        }
        st.fetched++;
        if (res.status === 404 || res.status === 410) {
          if (seen?.vacancyId) {
            await bucket.markWithdrawn(seen.vacancyId);
            st.withdrawn++;
          }
          continue;
        }
        const base = source.extract ? source.extract(res.text, url) : extractPosting(res.text, url, { descriptionSelector: source.descriptionSelector });
        if (!base || !base.title) {
          if (seen?.vacancyId && source.missingPostingMeansClosed) gone.push([url, seen.vacancyId]);
          else st.other++;
          continue;
        }
        parsed++;
        const fp = bucket.fingerprint(base);
        // Company careers pages give no closing date: the job is open until the employer takes it
        // down. We re-check it every run, so it counts as closing OPEN_DAYS from the last check
        // (rolled forward below) - set AFTER the fingerprint so the rolling date isn't a "change".
        const rolling = source.openUntilRemoved && !base.validThrough ? bucket.addDaysToToday(OPEN_DAYS) : null;
        if (rolling) base.validThrough = rolling;
        if (seen && seen.fingerprint === fp) {
          await bucket.urlRef(url).set({ lastSeenAt: Date.now(), lastFetchedAt: Date.now() }, { merge: true });
          if (seen.vacancyId) await bucket.db().doc(`vacancies/${seen.vacancyId}`).set({ lastVerifiedAt: Date.now(), ...(rolling && seen.status === 'active' ? { closingDate: rolling } : {}) }, { merge: true }).catch(() => {});
          st.unchanged++;
          continue;
        }
        // Wide sources (accounting, engineering, science...): only an advert that NAMES a tech skill is
        // worth an AI read (owner 2026-12-16: non-tech jobs where SQL/Python/advanced Excel gives an edge).
        // The rest is remembered as not-tech for free, so it isn't fetched-and-judged again unless it changes.
        if (source.needsTechWords && !TECH_WORDS.test(`${base.title}\n${base.description || ''}`)) {
          await bucket.urlRef(url).set({ url, sourceId: source.id, vacancyId: seen?.vacancyId || null, fingerprint: fp, status: 'not_tech', lastSeenAt: Date.now(), lastFetchedAt: Date.now() });
          st.notTech++;
          st.skippedNoTechWords = (st.skippedNoTechWords || 0) + 1;
          continue;
        }
        // Analyse with the AI in parallel (max AI_AT_ONCE per source) while we keep fetching politely.
        const job = (async () => {
          try {
            const analysis = await analyzeVacancy(base);
            const r = await bucket.upsertVacancy({ source, base, analysis, fp });
            await bucket.urlRef(url).set({ url, sourceId: source.id, vacancyId: r.vacancyId, fingerprint: fp, status: r.status, lastSeenAt: Date.now(), lastFetchedAt: Date.now() });
            if (r.created) st.created++;
            else st.updated++;
            if (r.status === 'active') st.active++;
            else if (r.status === 'not_tech') st.notTech++;
            else st.other++;
          } catch (e) {
            st.errors.push(`analyse ${url}: ${e.message}`);
          }
        })();
        inflight.add(job);
        job.finally(() => inflight.delete(job));
        if (inflight.size >= AI_AT_ONCE) await Promise.race(inflight);
      }
      await Promise.all(inflight);
      // Withdrawing emails users who are chasing the job, so only trust "no
      // posting data" when the same run parsed plenty of normal adverts - a
      // site redesign or parser bug must not withdraw the whole bucket.
      if (gone.length && parsed >= 10 && gone.length <= parsed) {
        for (const [url, vacancyId] of gone) {
          await bucket.markWithdrawn(vacancyId);
          await bucket.urlRef(url).set({ status: 'withdrawn', lastSeenAt: Date.now(), lastFetchedAt: Date.now() }, { merge: true });
          st.withdrawn++;
        }
      } else if (gone.length) {
        st.other += gone.length;
        st.errors.push(`${gone.length} known adverts had no posting data but only ${parsed} parsed - not withdrawing (check the parser)`);
      }
      await healthRef.set({ id: source.id, name: source.name, enabled: true, note: source.note, lastRunAt: started, lastSuccessAt: Date.now(), lastError: st.errors[0] || null, lastStats: { ...st, errors: st.errors.length } }, { merge: true });
    } catch (e) {
      st.errors.push(e.message);
      st.failed = true;
      log(`[${source.id}] FAILED: ${e.message}`);
      await healthRef.set({ id: source.id, name: source.name, enabled: true, note: source.note, lastRunAt: started, lastError: e.message, blocked: e instanceof BlockedError, lastStats: { ...st, errors: st.errors.length } }, { merge: true });
    }
    log(`[${source.id}] fetched ${st.fetched}, new ${st.created}, updated ${st.updated}, unchanged ${st.unchanged}, active ${st.active}, not-tech ${st.notTech}, errors ${st.errors.length}`);
  }
  // disabled sources are listed too, so the registry is visible
  if (!persist) return summary;
  for (const s of SOURCES.filter((x) => !x.enabled)) {
    await bucket.db().doc(`vacancySources/${s.id}`).set({ id: s.id, name: s.name, enabled: false, note: s.note }, { merge: true });
  }

  summary.expired = await bucket.expireOld();
  summary.finishedAt = Date.now();
  summary.outOfTime = outOfTime();
  await bucket.db().doc(`scrapeRuns/${runId}`).set({ ...summary, sources: Object.fromEntries(Object.entries(summary.sources).map(([k, v]) => [k, { ...v, errors: v.errors.slice(0, 20) }])) });
  await bucket.bumpVersion();
  // Guardrail: jobs on someone's In progress that closed / were withdrawn.
  summary.closures = await require('../opportunity/closures')
    .checkClosedJobs()
    .catch((e) => ({ error: e.message }));
  // Daily alerts: "closes in 3 days" reminders, and rebuild everyone's job
  // list so new matches are emailed (opportunity/daily-alerts.js).
  summary.alerts = await require('../opportunity/daily-alerts')
    .runDailyAlerts()
    .catch((e) => ({ error: e.message }));
  log(`run done in ${Math.round((summary.finishedAt - started) / 1000)}s, expired ${summary.expired}`);
  return summary;
}

module.exports = { runScrape, TECH_WORDS };
