/**
 * Summarise data/results/*.json -> data/report.json (+ a console summary).
 *   node scripts/persona-test/report.js
 */
const fs = require('fs');
const path = require('path');
const DIR = path.join(__dirname, 'data', 'results');
const results = fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')));
const errors = fs.readdirSync(DIR).filter((f) => f.endsWith('.error.txt'));

const count = (arr) => arr.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {});
const top = (m, n = 6) =>
  Object.entries(m)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n);
const avg = (xs) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : 0);
const LABELS = ['Ready to apply', 'One skill away', 'Check requirements', 'Needs more time'];
const labelOf = (l) => (LABELS.includes(l) ? l : 'More skills to learn');

const people = results.map((r) => {
  const labels = count(r.items.map((i) => labelOf(i.label)));
  const misleading = r.items.filter((i) => i.label === 'Ready to apply' && i.of && i.have < i.of);
  return {
    category: r.category,
    id: r.id,
    brief: r.brief,
    headline: r.profile.headline,
    skills: r.skills.length,
    confirmSkills: r.skills.filter((s) => s.status === 'Requires confirmation').length,
    topSkills: r.skills.slice(0, 6).map((s) => s.name),
    directions: r.directions.map((d) => d.name),
    jobs: r.items.length,
    labels,
    misleading: misleading.length,
    excluded: r.excluded,
    seconds: r.seconds,
    best: r.items.slice(0, 3).map((i) => ({
      title: i.title,
      employer: i.employer,
      label: i.label,
      have: i.have,
      of: i.of,
      learn: i.toLearn.map((t) => t.name),
      hours: i.effort?.expected ?? null,
      confirm: i.toConfirm,
    })),
    learn: [...new Set(r.items.flatMap((i) => i.toLearn.map((t) => t.name)))],
  };
});

const categories = [...new Set(people.map((p) => p.category))].map((c) => {
  const ps = people.filter((p) => p.category === c);
  const items = results.filter((r) => r.category === c).flatMap((r) => r.items);
  return {
    category: c,
    people: ps.length,
    withJobs: ps.filter((p) => p.jobs > 0).length,
    avgJobs: avg(ps.map((p) => p.jobs)),
    avgSkills: avg(ps.map((p) => p.skills)),
    labels: count(items.map((i) => labelOf(i.label))),
    misleadingReady: ps.reduce((a, p) => a + p.misleading, 0),
    topDirections: top(count(ps.flatMap((p) => p.directions.slice(0, 3))), 5),
    topJobs: top(count(items.map((i) => i.title)), 6),
    topLearn: top(count(items.flatMap((i) => i.toLearn.map((t) => t.name))), 6),
    topExcluded: top(
      ps.reduce((m, p) => {
        for (const [k, v] of Object.entries(p.excluded)) m[k] = (m[k] || 0) + v;
        return m;
      }, {}),
      4,
    ),
    avgSeconds: avg(ps.map((p) => p.seconds.cv + p.seconds.jobs)),
  };
});

const allItems = results.flatMap((r) => r.items);
const summary = {
  people: people.length,
  failed: errors.length,
  withJobs: people.filter((p) => p.jobs > 0).length,
  noJobs: people.filter((p) => p.jobs === 0).map((p) => p.id),
  totalJobs: allItems.length,
  labels: count(allItems.map((i) => labelOf(i.label))),
  misleadingReady: allItems.filter((i) => i.label === 'Ready to apply' && i.of && i.have < i.of).length,
  readyTotal: allItems.filter((i) => i.label === 'Ready to apply').length,
  topJobsOverall: top(count(allItems.map((i) => `${i.title} @ ${i.employer}`)), 10),
  topLearnOverall: top(count(allItems.flatMap((i) => i.toLearn.map((t) => t.name))), 10),
  avgSeconds: avg(people.map((p) => p.seconds.cv + p.seconds.jobs)),
};

fs.writeFileSync(path.join(__dirname, 'data', 'report.json'), JSON.stringify({ summary, categories, people }, null, 1));
console.log(JSON.stringify(summary, null, 1));
for (const c of categories) {
  console.log(`\n== ${c.category} (${c.people}) with jobs ${c.withJobs}/${c.people}, avg ${c.avgJobs} jobs, ${c.avgSkills} skills, misleading ready ${c.misleadingReady}`);
  console.log(`   labels ${JSON.stringify(c.labels)}`);
  console.log(`   directions ${c.topDirections.map(([k, n]) => `${k} (${n})`).join(', ')}`);
  console.log(`   jobs ${c.topJobs.map(([k, n]) => `${k} (${n})`).join(' | ')}`);
  console.log(`   learn ${c.topLearn.map(([k, n]) => `${k} (${n})`).join(', ')}`);
  console.log(`   excluded ${c.topExcluded.map(([k, n]) => `${k} (${n})`).join(', ')}`);
}
console.log('\n== people');
for (const p of people) {
  const b = p.best.map((j) => `${j.label}: ${j.title} (${j.have}/${j.of}${j.learn.length ? `; learn ${j.learn.join(', ')}` : ''})`).join(' || ');
  console.log(`${p.id.padEnd(26)} ${String(p.skills).padStart(2)} skills ${String(p.jobs).padStart(2)} jobs  ${b || '-'}`);
}
