/**
 * Counterfactual matching + Minimum Learning Friction + deterministic ranking
 * (spec §22-§26). Pure code - no AI scores, fully reproducible.
 *
 * evaluate(vacancy, match, ctx) -> { opportunity } | { excluded: reason }
 *   ctx: { today, studyHoursPerWeek, hasComputer, bufferDays, knownKeys:Set }
 *
 * Profile A (current): requirement lines as matched.
 * Profile B (projected): A + the minimum set of learnable capabilities.
 *   Projected skills are NEVER written to the real baseline.
 *
 * Friction (§24): sum of UNIQUE capabilities + UNIQUE prerequisites (shared
 * prerequisites counted once; prerequisites the candidate already has are
 * skipped), low/expected/high. Feasible only if the HIGH (conservative)
 * estimate fits the learning capacity before the learning deadline
 * (closing date - buffer days).
 *
 * Learning = TECHNICAL/DIGITAL capabilities only. Soft/non-technical items a
 * CV can't prove (e.g. "strong communication") are things to CONFIRM, not
 * study - they never add learning hours (owner review 2026-12-01).
 *
 * Ranking (§25), in order:
 *   1. exclusions (eligibility unmet, not feasible, no resources, <14 days)
 *   2. no mandatory learning needed first (and nothing to check)
 *   2b. fewer unresolved eligibility checks (degree/experience to confirm)
 *   3. expected learning hours (in effort bands, so near-equal efforts tie)
 *   4. more use of existing experience/transferable skills
 *   5. stronger evidence (more directly satisfied)
 *   6. mobile-friendly resources, then more days remaining
 */
const { RESOURCES } = require('./resources');
const { coursesFor } = require('./edge');

const DAY = 86400000;
const MET = ['direct', 'transferable', 'confirmed'];
const isSkillReq = (r) => r.learnable && (r.kind === 'technical' || r.kind === 'digital');
/** Stable key for a requirement the person confirmed ("Good communication skills" -> "communication-good-skills"). */
const reqKey = (t) =>
  String(t || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length > 1 && !['and', 'the', 'of', 'with', 'in', 'to', 'a', 'an', 'or', 'strong', 'good', 'excellent'].includes(w))
    .sort()
    .join('-');
const MIN_DAYS_LEFT = 2; // a job closing sooner than this is left out (too late to act)
const RES = new Map(RESOURCES.map((r) => [r.id, r]));
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / DAY);
const addDays = (ymd, n) => new Date(new Date(ymd).getTime() + n * DAY).toISOString().slice(0, 10);

function evaluate(vacancy, match, ctx) {
  const reqs = new Map(vacancy.requirements.map((r) => [r.id, r]));
  // "Yes, I have this": a requirement the person confirmed themselves (soft
  // skills like communication, or an unclear item like Matric) counts as met.
  // Never a learnable tech skill, never something clearly unmet.
  const confirmedByYou = (l) => ctx.confirmed?.has(reqKey(l.req.text)) && !isSkillReq(l.req) && !MET.includes(l.status) && l.status !== 'eligibility_unmet';
  const lines = match.lines
    .map((l) => ({ ...l, req: reqs.get(l.reqId) }))
    .filter((l) => l.req)
    // A licence / own car / ID the CV is silent about is asked, never ruled out (owner 2026-12-16) -
    // also for comparisons saved before that rule (opportunity/match.js Guard 3).
    .map((l) => (l.req.kind === 'eligibility' && l.status === 'eligibility_unmet' ? { ...l, status: 'confirm' } : l))
    .map((l) => (confirmedByYou(l) ? { ...l, status: 'confirmed', explanation: 'You confirmed you have this.' } : l));
  const daysRemaining = daysBetween(ctx.today, vacancy.closingDate);
  // Only jobs closing today or tomorrow are left out (was: under 14 days - owner 2026-12-16 "don't
  // limit", half the live jobs were never shown). A job you can apply for now, closing in 5 days,
  // is worth seeing; one that needs courses first reads "Needs more time".
  if (daysRemaining < MIN_DAYS_LEFT) return { excluded: 'closes today or tomorrow' };

  // Treat alternative groups ("Python OR R") as ONE requirement.
  const units = [];
  const grouped = new Map();
  for (const l of lines) {
    if (l.req.group) {
      if (!grouped.has(l.req.group)) units.push((grouped.set(l.req.group, []), { group: l.req.group }));
      grouped.get(l.req.group).push(l);
    } else units.push({ single: l });
  }
  const resolve = (u) => {
    if (u.single) return u.single;
    const members = grouped.get(u.group);
    const ok = members.find((m) => MET.includes(m.status));
    if (ok) return ok;
    // cheapest learnable alternative = minimum intervention
    const learnable = members.filter((m) => m.missing).sort((a, b) => a.missing.hours.expected - b.missing.hours.expected);
    return learnable[0] || members[0];
  };
  const resolved = units.map(resolve);
  const mandatory = resolved.filter((l) => l.req.necessity === 'mandatory');
  const preferred = resolved.filter((l) => l.req.necessity === 'preferred');

  // §19 eligibility. A certificate (e.g. AZ-900) can be studied for, so it
  // does not rule the job out - it becomes something to get (persona test
  // 2026-12-06).
  const certToGet = mandatory.filter((l) => l.status === 'eligibility_unmet' && l.req.kind === 'certification');
  const unmet = mandatory.filter((l) => l.status === 'eligibility_unmet' && l.req.kind !== 'certification');
  // unmet: the blocking requirements, so a job view can offer a certificate course that clears them
  if (unmet.length) return { excluded: `eligibility not met: ${unmet.map((l) => l.req.text).join('; ')}`, unmet: unmet.map((l) => l.req.text) };
  const confirmEligibility = mandatory.filter((l) => !l.req.learnable && l.status === 'confirm');
  const isSkill = (l) => isSkillReq(l.req);
  const confirmSoft = mandatory.filter((l) => l.req.learnable && !isSkill(l) && !MET.includes(l.status));

  // Profile A
  const satisfiedNow = mandatory.filter((l) => MET.includes(l.status));
  const learnGaps = mandatory.filter((l) => isSkill(l) && !MET.includes(l.status));
  // A skill the matcher could not plan learning for is shown as one to check,
  // not a reason to hide the job (persona test 2026-12-06).
  const noResourcePlan = learnGaps.filter((l) => !l.missing);

  // Minimum intervention: unique capabilities + unique prerequisites
  const caps = new Map();
  const prereqs = new Map();
  for (const l of learnGaps.filter((x) => x.missing)) {
    const m = l.missing;
    if (!caps.has(m.key)) caps.set(m.key, { ...m, forRequirement: l.req.text, maybeHave: l.status === 'confirm' || l.status === 'partial' });
    for (const p of m.prerequisites) if (!ctx.knownKeys.has(p.key) && !caps.has(p.key) && !prereqs.has(p.key)) prereqs.set(p.key, p);
  }
  const capList = [...caps.values()];
  // No free course in our list yet: keep the job, flag the skill (persona
  // test 2026-12-06: one 12-hour skill without a course hid whole jobs).
  // The AI chose no course but our list has one for this exact skill (e.g.
  // "CAD software fundamentals" -> Onshape CAD Basics): use it, so a course
  // added to the list reaches results already worked out, too.
  for (const c of capList) if (!c.resourceIds.length) c.resourceIds = coursesFor(c.name).slice(0, 2).map((h) => h.r.id);
  for (const c of capList) c.noFreeCourse = !c.resourceIds.some((id) => ctx.resourceOk[id] !== false && RES.has(id));

  const sum = (k, f = 'hours') => [...capList, ...prereqs.values()].reduce((a, c) => a + (c[f] || c.hours)[k], 0);
  // effort = to master it; applyEffort = to an honest starter level you can
  // show on a CV (beginner course + one small project) - enough to apply,
  // "currently studying" the rest. The deadline check uses applyEffort.
  const effort = { low: sum('low'), expected: sum('expected'), high: sum('high') };
  const applyEffort = { low: sum('low', 'applyHours'), expected: sum('expected', 'applyHours'), high: sum('high', 'applyHours') };

  // Deadline feasibility (§24/§33) - conservative (high) estimate
  const learningDeadline = addDays(vacancy.closingDate, -ctx.bufferDays);
  const learnDays = Math.max(0, daysBetween(ctx.today, learningDeadline));
  const capacity = Math.floor((ctx.studyHoursPerWeek / 7) * learnDays);
  // More learning than the time left: keep it as "Needs more time" (a goal
  // for the next job like it), ranked after the jobs that fit - unless the
  // path is very long (persona test 2026-12-06: nobody saw "One skill away").
  const stretch = applyEffort.high > capacity;
  // A very long path is no longer left out (owner 2026-12-16 "don't limit"): it reads "Needs more
  // time" and ranks after the jobs that fit (rank below), so it's a goal, not a promise.
  const needsComputer = capList.some((c) => c.needsComputer);
  if (needsComputer && ctx.hasComputer === false) return { excluded: 'learning needs a computer' };

  // Proposed completion: expected hours at the user's pace
  const learnDaysNeeded = capList.length ? Math.ceil(applyEffort.expected / Math.max(ctx.studyHoursPerWeek / 7, 0.1)) : 0;
  const completionDate = capList.length ? addDays(ctx.today, Math.min(learnDaysNeeded, learnDays)) : ctx.today;

  // "Ready to apply" only when EVERY must-have is already met (persona test
  // 2026-12-06: unmet non-technical must-haves like "2 years' sales
  // experience" were ignored, so 0 of 2 met still read "Ready to apply").
  const allMet = satisfiedNow.length === mandatory.length;
  const checks = confirmEligibility.length + certToGet.length + noResourcePlan.length;
  const label = stretch
    ? 'Needs more time'
    : checks || (capList.length === 0 && !allMet)
      ? 'Check requirements'
      : capList.length === 0
        ? 'Ready to apply'
        : capList.length === 1
          ? 'One skill away'
          : `${capList.length} skills to learn`;

  const resourcesFor = (c) =>
    c.resourceIds
      .filter((id) => ctx.resourceOk[id] !== false)
      .map((id) => RES.get(id))
      .filter(Boolean)
      .map((r) => ({
        id: r.id,
        title: r.title,
        provider: r.provider,
        url: r.url,
        cost: r.cost,
        needsComputer: r.needsComputer,
        mobileFriendly: r.mobileFriendly,
      }));

  return {
    opportunity: {
      vacancyId: vacancy.vacancyId,
      vacancyVersion: vacancy.version,
      title: vacancy.title,
      employer: vacancy.employer,
      location: vacancy.location,
      workMode: vacancy.workMode,
      employmentType: vacancy.employmentType,
      salaryText: vacancy.salaryText || '',
      occupation: vacancy.occupation,
      closingDate: vacancy.closingDate,
      closingDateSource: vacancy.closingDateSource,
      daysRemaining,
      advertUrl: vacancy.advertUrl,
      applyUrl: vacancy.applyUrl,
      label,
      summary: match.summary,
      experienceUsed: match.experienceUsed,
      // what you already know
      existing: satisfiedNow.map((l) => ({ requirement: l.req.text, status: l.status, transfer: l.transfer, why: l.explanation })),
      // what you need to learn (minimum intervention)
      toLearn: capList.map((c) => ({
        name: c.name,
        forRequirement: c.forRequirement,
        complexity: c.complexity,
        hours: c.hours,
        applyHours: c.applyHours || c.hours,
        breakdown: c.breakdown,
        maybeHave: c.maybeHave,
        needsComputer: c.needsComputer,
        noFreeCourse: !!c.noFreeCourse,
        resources: resourcesFor(c),
      })),
      prerequisites: [...prereqs.values()].map((p) => ({ name: p.name, hours: p.hours })),
      effort,
      applyEffort,
      // hours a week that would make this reachable before it closes
      weeklyHoursNeeded: capList.length && learnDays ? Math.ceil((applyEffort.high / learnDays) * 7) : 0,
      missingCount: capList.length,
      learningDeadline,
      completionDate,
      stretch,
      // counterfactual (§22)
      current: { satisfied: satisfiedNow.length, mandatory: mandatory.length },
      projected: { satisfied: satisfiedNow.length + learnGaps.length, mandatory: mandatory.length },
      outstandingMandatory: [
        ...confirmEligibility.map((l) => ({ requirement: l.req.text, why: l.explanation || 'Please confirm you meet this.', canConfirm: true })),
        ...certToGet.map((l) => ({ requirement: l.req.text, why: 'You would need to get this certificate before you apply.' })),
      ],
      toConfirm: [
        ...confirmSoft.map((l) => ({ requirement: l.req.text, why: l.explanation || 'Your CV does not show this yet.', canConfirm: true })),
        ...noResourcePlan.map((l) => ({ requirement: l.req.text, why: l.explanation || 'Your CV does not show this yet.' })),
      ],
      outstandingPreferred: preferred.filter((l) => !MET.includes(l.status)).map((l) => l.req.text),
      lines: lines.map((l) => ({
        requirement: l.req.text,
        necessity: l.req.necessity,
        kind: l.req.kind,
        quote: l.req.quote,
        status: l.status,
        transfer: l.transfer,
        why: l.explanation,
        limitation: l.limitation,
      })),
      // ranking inputs (auditable)
      rankInputs: {
        fits: stretch ? 0 : 1,
        ready: capList.length === 0 && checks === 0 && allMet && !stretch ? 1 : 0,
        checks,
        effortBand: Math.round(Math.log1p(effort.expected) * 4),
        expected: effort.expected,
        transferUse: satisfiedNow.length,
        direct: satisfiedNow.filter((l) => l.status === 'direct').length,
        mobile: capList.every((c) => resourcesFor(c).some((r) => r.mobileFriendly)) ? 1 : 0,
        daysRemaining,
      },
    },
  };
}

/** Deterministic order (§25). */
function rank(opps) {
  const cmp = (a, b) => {
    const A = a.rankInputs;
    const B = b.rankInputs;
    return (
      (B.fits ?? 1) - (A.fits ?? 1) ||
      B.ready - A.ready ||
      A.checks - B.checks ||
      A.effortBand - B.effortBand ||
      B.transferUse - A.transferUse ||
      B.direct - A.direct ||
      A.expected - B.expected ||
      B.mobile - A.mobile ||
      B.daysRemaining - A.daysRemaining ||
      a.vacancyId.localeCompare(b.vacancyId)
    );
  };
  // The same advert posted more than once (same title + employer) shows once,
  // the best-ranked copy (persona test 2026-12-06: 37 of 140 jobs were repeats).
  const seen = new Set();
  const sameJob = (o) =>
    `${o.title}|${o.employer}`
      .toLowerCase()
      .replace(/[^a-z0-9|]+/g, ' ')
      .trim();
  return opps
    .sort(cmp)
    .filter((o) => !seen.has(sameJob(o)) && seen.add(sameJob(o)))
    .map((o, i) => ({ ...o, rank: i + 1 }));
}

module.exports = { evaluate, rank, addDays, daysBetween, reqKey };
