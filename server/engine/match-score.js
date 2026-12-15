/**
 * One transparent score for every candidate, quick ranking and deep check alike
 * (recruiter review 2026-12-13: "the recruiter needs to understand exactly why";
 * quick 62 vs deep 35 for the same person broke trust).
 *
 * The AI only JUDGES EVIDENCE per requirement (shown / partly shown / learning
 * now / not shown in the CV) and classifies relevant experience. The SCORE and
 * CATEGORY are plain arithmetic anyone can check:
 *
 *   Must-haves            50%   avg credit of must-have requirements
 *   Relevant experience   25%   direct 1 · transferable 0.6 · limited 0.3 · none 0
 *   Technical skills      15%   avg credit of technical requirements (must + nice)
 *   Nice-to-haves         10%   avg credit of nice-to-have requirements
 *   credit: shown 1 · partly shown 0.5 · learning now 0.25 · not shown 0
 * Weights are illustrative, not a universal formula; a part with nothing to
 * measure (e.g. no nice-to-haves) hands its weight to the others.
 *
 * "Not shown" means not shown IN THE CV - not that the person lacks the skill.
 *
 * Categories (kinder to career-switchers, who are who this platform serves):
 *   strong        Strong match            score >= 75 and must-haves >= 75%
 *   potential     Potential match         score >= 55
 *   development   Development candidate   score >= 30, or learning a must-have now
 *   not_suitable  Not currently suitable  otherwise
 */
const WEIGHTS = [
  { key: 'must', label: 'Must-haves', weight: 50 },
  { key: 'experience', label: 'Relevant experience', weight: 25 },
  { key: 'technical', label: 'Technical skills', weight: 15 },
  { key: 'nice', label: 'Nice-to-haves', weight: 10 },
];
const CREDIT = { met: 1, partial: 0.5, learning: 0.25, missing: 0 };
const EXPERIENCE = { direct: 1, transferable: 0.6, limited: 0.3, none: 0 };
const STATUS_LABEL = { met: 'Shown in CV', partial: 'Partly shown', learning: 'Learning now', missing: 'Not shown in CV' };
const VERDICT_LABEL = { strong: 'Strong match', potential: 'Potential match', development: 'Development candidate', not_suitable: 'Not currently suitable' };

// older searches have no requirement types: a light guess from the wording
const NON_TECH = /\b(experience|years?|degree|diploma|matric|grade 12|nsc|qualification|certificate in|licen[cs]e|transport|communication|english|customer service|attitude|team|stakeholder|travel)\b/i;
const isTechnical = (r) => (r.type ? r.type === 'technical' : !NON_TECH.test(`${r.requirement || r.name || ''}`));

/**
 * reqs: [{ requirement, importance: 'must'|'nice', status: met|partial|learning|missing, type? }]
 * experience: direct|transferable|limited|none (null = unknown -> not counted)
 */
function scoreOf(reqs, experience) {
  const avg = (list) => (list.length ? list.reduce((s, r) => s + (CREDIT[r.status] ?? 0), 0) / list.length : null);
  const must = reqs.filter((r) => r.importance !== 'nice');
  const nice = reqs.filter((r) => r.importance === 'nice');
  const tech = reqs.filter(isTechnical);
  const credit = {
    must: avg(must),
    experience: experience in EXPERIENCE ? EXPERIENCE[experience] : null,
    technical: avg(tech),
    nice: avg(nice),
  };
  const parts = WEIGHTS.filter((w) => credit[w.key] != null);
  const total = parts.reduce((s, w) => s + w.weight, 0) || 1;
  const breakdown = WEIGHTS.map((w) => {
    const c = credit[w.key];
    const weight = c == null ? 0 : Math.round((w.weight / total) * 1000) / 10; // re-shared weight
    const items = w.key === 'must' ? must : w.key === 'nice' ? nice : w.key === 'technical' ? tech : [];
    return {
      key: w.key,
      label: w.label,
      weight,
      credit: c == null ? null : Math.round(c * 100),
      points: c == null ? 0 : Math.round(c * weight * 10) / 10,
      detail: w.key === 'experience' ? (experience ? `${experience[0].toUpperCase()}${experience.slice(1)} experience` : 'Not assessed') : items.length ? `${items.filter((r) => r.status === 'met').length} shown, ${items.filter((r) => r.status === 'partial').length} partly, ${items.filter((r) => r.status === 'learning').length} learning, ${items.filter((r) => r.status === 'missing').length} not shown (of ${items.length})` : 'Nothing to measure',
    };
  });
  const score = Math.round(breakdown.reduce((s, b) => s + b.points, 0));
  const mustCredit = credit.must ?? 0;
  const learningMust = must.some((r) => r.status === 'learning');
  const verdict = score >= 75 && mustCredit >= 0.75 ? 'strong' : score >= 55 ? 'potential' : score >= 30 || learningMust ? 'development' : 'not_suitable';
  return {
    score,
    verdict,
    breakdown,
    mustMet: must.filter((r) => r.status === 'met').length,
    mustTotal: must.length,
    evidenced: reqs.filter((r) => r.status === 'met' || r.status === 'partial').length,
    reqTotal: reqs.length,
  };
}

/** Old verdicts from before 2026-12-13 -> the new categories. */
const LEGACY = { strong: 'strong', good: 'potential', possible: 'potential', stretch: 'development', not_a_fit: 'not_suitable' };
const verdictKey = (v) => (VERDICT_LABEL[v] ? v : LEGACY[v] || 'development');

module.exports = { scoreOf, verdictKey, WEIGHTS, CREDIT, EXPERIENCE, STATUS_LABEL, VERDICT_LABEL };
