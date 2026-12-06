/**
 * Why did a persona get the jobs it got? Re-runs the matching for named
 * personas (CVs already in data/cvs) and prints, per shortlisted job, the
 * verdict and the requirement lines behind it.
 *   node scripts/persona-test/why.js junior-developer cs-grad-no-work
 */
const path = require('path');
require('../../netfix');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });
const fs = require('fs');
const { redactSensitive, redactContact } = require('../../engine/redact');
const { buildProfile } = require('../../engine/profile');
const { runBaseline } = require('../../engine/baseline');
const { buildCandidate, discover } = require('../../opportunity/generate');
const { matchVacancy } = require('../../opportunity/match');
const { evaluate, addDays } = require('../../opportunity/rank');

const DATA = path.join(__dirname, 'data');
const { vacancies } = JSON.parse(fs.readFileSync(path.join(DATA, 'vacancies.json'), 'utf8'));
const today = new Date().toISOString().slice(0, 10);
const POOL = vacancies.filter((v) => (v.closingDate || '') >= addDays(today, 14));
const N = Number(process.env.WHY_N) || 12;

(async () => {
  for (const id of process.argv.slice(2)) {
    const file = fs.readdirSync(path.join(DATA, 'cvs')).find((f) => f.endsWith(`-${id}.txt`));
    const text = fs.readFileSync(path.join(DATA, 'cvs', file), 'utf8');
    const [profile, baseline] = await Promise.all([buildProfile(redactSensitive(text)), runBaseline(redactContact(text))]);
    const c = buildCandidate(profile, { ...baseline, version: 1 });
    const directions = await discover(c);
    const occRank = new Map(directions.map((d, i) => [d.name, i]));
    const short = POOL.map((v) => {
      const words = `${v.title} ${v.requirements.map((r) => r.text).join(' ')} ${(v.responsibilities || []).join(' ')}`.toLowerCase().split(/[^a-z0-9+#]+/);
      return { v, score: (occRank.has(v.occupation) ? 10 - occRank.get(v.occupation) : 0) * 3 + new Set(words.filter((w) => c.words.has(w))).size };
    })
      .sort((a, b) => b.score - a.score)
      .slice(0, N)
      .map((s) => s.v);
    console.log(`\n######## ${id}: skills ${c.skills.map((s) => s.name).join(', ')}`);
    console.log(`directions: ${directions.map((d) => d.name).join(', ')}`);
    const ms = await Promise.all(short.map((v) => matchVacancy(c, v).catch((e) => ({ error: e.message }))));
    short.forEach((v, i) => {
      const m = ms[i];
      if (m.error) return console.log(`\n- ${v.title}: MATCH ERROR ${m.error}`);
      const r = evaluate(v, m, { today, studyHoursPerWeek: 5, hasComputer: null, bufferDays: 2, knownKeys: c.knownKeys, resourceOk: {} });
      console.log(`\n- ${v.title} @ ${v.employer} [${v.occupation}] closes ${v.closingDate}`);
      console.log(`  => ${r.opportunity ? `${r.opportunity.label} (${r.opportunity.current.satisfied}/${r.opportunity.current.mandatory})` : `EXCLUDED: ${r.excluded}`}`);
      const reqs = new Map(v.requirements.map((q) => [q.id, q]));
      for (const l of m.lines) {
        const q = reqs.get(l.reqId);
        if (!q || q.necessity !== 'mandatory') continue;
        console.log(`   [${l.status}] ${q.text} (kind ${q.kind}, learnable ${q.learnable})${l.missing ? ` -> learn ${l.missing.name} ~${l.missing.hours?.expected}h res ${(l.missing.resourceIds || []).join(',') || 'NONE'}` : ''}`);
      }
    });
  }
})();
