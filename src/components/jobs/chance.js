/**
 * Your chance at a job, now and after your plan (owner 2026-12-15: "quickly see which jobs you have the
 * best chance of getting and where you are lacking... if I add certs 1, 2 and 3 and a project to my CV
 * I have a proper chance... where there is a free course, this is where they see WHY they are doing it").
 *
 * Honest and simple: the chance word comes only from the real must-have counts the matcher sends
 * (server/opportunity/rank.js current / projected -> feed card have / of / will). No made-up percentages.
 *   all must-haves          Strong
 *   3 in 4 or more          Good
 *   half or more            Fair
 *   less                    Low
 * Each course to learn is matched (by the server) as "a beginner course + one small project you can
 * show" - so the plan says both, and every course shows the chance it brings you to.
 */
// Two colours only (owner 2026-12-15: "careful of too many colours... losing our premium feeling"):
// graphite while you're not there yet, the brand blue once your odds are good.
export const CHANCE = {
  strong: { word: 'Strong chance', short: 'Strong', color: '#005BEB' },
  good: { word: 'Good chance', short: 'Good', color: '#005BEB' },
  fair: { word: 'Fair chance', short: 'Fair', color: '#171A20' },
  low: { word: 'Low chance', short: 'Low', color: '#171A20' },
};

export function chanceOf(have, of) {
  if (!of) return null;
  const r = have / of;
  return r >= 1 ? CHANCE.strong : r >= 0.75 ? CHANCE.good : r >= 0.5 ? CHANCE.fair : CHANCE.low;
}

/**
 * Everything a job card needs:
 *   now, after        chance now / after the plan (after = null when there is nothing to learn)
 *   have, will, of    must-haves you have now / will have / it asks for
 *   steps[]           the plan: { name, kind: 'course' | 'cert', reach } - reach = the chance after this step
 *   checks            things to confirm (not learnable: a licence, Matric...) - never counted as "ready"
 *   ready             nothing left to learn or get: apply now
 */
export function planOf(o) {
  const of = o.of || 0;
  const have = o.have ?? 0;
  const will = Math.max(have, o.will ?? have);
  const courses = o.toLearn || [];
  const certs = o.certs || [];
  // the courses close the gap from have to will, spread evenly; the last one always lands on will
  const step = courses.length ? (will - have) / courses.length : 0;
  const steps = courses.map((name, i) => ({
    name,
    kind: 'course',
    reach: chanceOf(i === courses.length - 1 ? will : have + Math.round((i + 1) * step), of),
  }));
  certs.forEach((name) => steps.push({ name, kind: 'cert', reach: null }));
  return {
    of,
    have,
    will,
    now: chanceOf(have, of),
    after: courses.length || certs.length ? chanceOf(will + certs.length, of) : null,
    steps,
    checks: o.checks || 0,
    ready: !courses.length && !certs.length && o.label !== 'Check requirements' && o.label !== 'Needs more time',
  };
}

/** "2 free courses + 2 small projects" / "1 certificate" */
export function planWords(p) {
  const c = p.steps.filter((s) => s.kind === 'course').length;
  const k = p.steps.filter((s) => s.kind === 'cert').length;
  const parts = [];
  if (c) parts.push(`${c} free ${c === 1 ? 'course' : 'courses'} + ${c === 1 ? 'a small project' : `${c} small projects`}`);
  if (k) parts.push(k === 1 ? '1 certificate' : `${k} certificates`);
  return parts.join(' and ');
}
