/**
 * Persona test: 100 fictional CVs through the app's REAL pipeline, offline.
 *
 *   node scripts/persona-test/run.js            (resumes: finished people are skipped)
 *   PERSONA_SHORTLIST=20 PERSONA_PARALLEL=6 node scripts/persona-test/run.js
 *
 * Per person, exactly what the app does after an upload:
 *   1. write a realistic CV (AI, once - saved to data/cvs/)
 *   2. redact -> profile (engine/profile) + skills baseline (engine/baseline)
 *   3. directions (generate.discover) -> shortlist -> line-by-line AI match
 *      (opportunity/match) -> counterfactual + friction + rank (opportunity/rank)
 * Jobs come from data/vacancies.json (snapshot-vacancies.js). Nothing is
 * written to Firestore. Results: data/results/<id>.json, then report.js.
 */
const path = require('path');
require('../../netfix');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });
const fs = require('fs');
const { chatJson } = require('../../engine/ai');
const { redactSensitive, redactContact } = require('../../engine/redact');
const { buildProfile } = require('../../engine/profile');
const { runBaseline } = require('../../engine/baseline');
const { buildCandidate, discover } = require('../../opportunity/generate');
const { matchVacancy } = require('../../opportunity/match');
const { evaluate, rank, addDays } = require('../../opportunity/rank');
const PERSONAS = require('./personas');

const DATA = path.join(__dirname, 'data');
const SHORTLIST = Number(process.env.PERSONA_SHORTLIST) || 20;
const PARALLEL = Number(process.env.PERSONA_PARALLEL) || 6;
const MATCH_PARALLEL = 8;
for (const d of ['cvs', 'results']) fs.mkdirSync(path.join(DATA, d), { recursive: true });

const { vacancies: ALL } = JSON.parse(fs.readFileSync(path.join(DATA, 'vacancies.json'), 'utf8'));
const today = new Date().toISOString().slice(0, 10);
const POOL = ALL.filter((v) => (v.closingDate || '') >= addDays(today, 14)); // same rule as the app

const CV_WRITER = `Write a realistic South African CV as plain text for the person described. JSON: {"cv": "the full CV text"}.
Use a made-up name, a 0XX 555 XXXX phone number and an @example.com email. Use made-up employer names.
Write it the way THIS person would really write their own CV - a grade 8 worker writes a short, simple CV; a surgeon writes a long, formal one.
Include: contact line, a short profile (if this person would have one), work history with dates (newest first) and duties, education, skills, languages.
Never add skills or jobs the description does not suggest. 150-600 words.`;

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        await fn(items[k], k);
      }
    }),
  );
}

/** The app's shortlist (opportunity/generate.js), with a configurable size. */
function shortlist(vacancies, candidate, directions) {
  const occRank = new Map(directions.map((d, i) => [d.name, i]));
  return vacancies
    .map((v) => {
      const words = `${v.title} ${v.requirements.map((r) => r.text).join(' ')} ${(v.responsibilities || []).join(' ')}`.toLowerCase().split(/[^a-z0-9+#]+/);
      const overlap = new Set(words.filter((w) => candidate.words.has(w))).size;
      const occ = occRank.has(v.occupation) ? 10 - occRank.get(v.occupation) : 0;
      return { v, score: occ * 3 + overlap };
    })
    .sort((a, b) => b.score - a.score || a.v.vacancyId.localeCompare(b.v.vacancyId))
    .slice(0, SHORTLIST)
    .map((s) => s.v);
}

async function runOne([category, id, brief], k) {
  const out = path.join(DATA, 'results', `${String(k + 1).padStart(3, '0')}-${id}.json`);
  if (fs.existsSync(out)) return;
  const t = { start: Date.now() };
  try {
    // 1. the CV
    const cvFile = path.join(DATA, 'cvs', `${String(k + 1).padStart(3, '0')}-${id}.txt`);
    let text = fs.existsSync(cvFile) ? fs.readFileSync(cvFile, 'utf8') : '';
    if (!text) {
      text = String((await chatJson(CV_WRITER, `<person>${brief}</person>`, { maxTokens: 2500 })).cv || '').trim();
      fs.writeFileSync(cvFile, text);
    }
    // 2. read it, as the app does
    const [profile, baseline] = await Promise.all([buildProfile(redactSensitive(text)), runBaseline(redactContact(text))]);
    t.cv = Date.now();
    const candidate = buildCandidate(profile, { ...baseline, version: 1 });
    // 3. jobs
    const directions = await discover(candidate);
    const short = shortlist(POOL, candidate, directions);
    const matches = [];
    await pool(short, MATCH_PARALLEL, async (v, i) => {
      matches[i] = await matchVacancy(candidate, v).catch((e) => ({ error: e.message }));
    });
    t.match = Date.now();
    const ctx = { today, studyHoursPerWeek: 5, hasComputer: null, bufferDays: 2, knownKeys: candidate.knownKeys, resourceOk: {} };
    const included = [];
    const excluded = {};
    short.forEach((v, i) => {
      const m = matches[i];
      if (!m || m.error) return void (excluded['matching failed'] = (excluded['matching failed'] || 0) + 1);
      const r = evaluate(v, m, ctx);
      if (r.opportunity) included.push(r.opportunity);
      else {
        const key = r.excluded.replace(/:.*$/, '').replace(/~\d+h.*$/, 'not enough time before it closes');
        excluded[key] = (excluded[key] || 0) + 1;
      }
    });
    const items = rank(included).slice(0, 50);
    fs.writeFileSync(
      out,
      JSON.stringify(
        {
          category,
          id,
          brief,
          seconds: { cv: Math.round((t.cv - t.start) / 1000), jobs: Math.round((t.match - t.cv) / 1000) },
          profile: { headline: profile.headline, years: profile.yearsExperience, roles: profile.work.length, education: profile.education.map((e) => e.qualification) },
          skills: baseline.skills.map((s) => ({ name: s.name, category: s.primaryCategory, status: s.attributionStatus, proficiency: s.proficiency })),
          directions,
          shortlisted: short.map((v) => `${v.title} @ ${v.employer} [${v.occupation}]`),
          excluded,
          items: items.map((o) => ({
            title: o.title,
            employer: o.employer,
            occupation: o.occupation,
            label: o.label,
            have: o.current?.satisfied ?? null,
            of: o.current?.mandatory ?? null,
            toLearn: o.toLearn.map((x) => ({ name: x.name, hours: x.hours, free: (x.resources || []).some((r) => /^free/.test(r.cost || '')) })),
            toConfirm: (o.outstandingMandatory || o.toConfirm || []).map((m) => m.requirement).slice(0, 4),
            effort: o.effort,
            uses: (o.experienceUsed || []).slice(0, 3),
          })),
        },
        null,
        1,
      ),
    );
    console.log(`${String(k + 1).padStart(3)} ${id}: ${baseline.skills.length} skills, ${items.length} jobs, ${Math.round((Date.now() - t.start) / 1000)}s`);
  } catch (e) {
    console.log(`${String(k + 1).padStart(3)} ${id}: FAILED ${e.message}`);
    fs.writeFileSync(out.replace('.json', '.error.txt'), String(e.stack || e.message));
  }
}

(async () => {
  console.log(`${PERSONAS.length} people, ${POOL.length} open jobs (closing 14+ days), shortlist ${SHORTLIST}, ${PARALLEL} people at a time`);
  const t0 = Date.now();
  await pool(PERSONAS.slice(0, Number(process.env.PERSONA_LIMIT) || PERSONAS.length), PARALLEL, runOne);
  console.log(`done in ${Math.round((Date.now() - t0) / 60000)} min`);
})();
