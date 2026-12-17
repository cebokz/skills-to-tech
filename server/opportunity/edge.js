/**
 * "Recommended to give you an edge" (owner 2026-12-05): for EVERY job - even
 * one you already fully match - up to 3 optional courses that genuinely help
 * this application, so users are always learning something.
 *
 *   edgeFor(o, knownKeys) -> [{ name, key, forRequirement, reason, why, resources, edge: true }]
 *     o:         an opportunity from the user's feed (has o.lines - every
 *                requirement of the advert and how the user matches it)
 *     knownKeys: Set of slugs of skills on the user's baseline
 *
 * Only from THIS advert and our verified free courses (resources.js) -
 * nothing is invented. In order of value:
 *   1 'plus'    the advert lists a technical skill as a plus (preferred) and
 *               the CV doesn't show it
 *   2 'related' a required technical skill the user only meets through
 *               related experience - a course makes it a clear match
 *   3 'deeper'  a required technical skill the user has, where we have a
 *               more advanced course - stand out from other applicants
 *   4 'role'    nothing above: a course on a skill the advert's title or
 *               summary mentions that isn't on the CV
 * Never a skill already in the job's "to learn" list or (for 1, 2, 4)
 * already on the CV.
 */
const { RESOURCES } = require('./resources');
const { slug } = require('../engine/baseline');

const MAX = 3;
const TECH = ['technical', 'digital'];
const WHY = {
  plus: 'The advert lists this as a plus',
  related: 'You have related experience. A course makes it a clear match',
  deeper: 'You have this. Going deeper helps you stand out',
  role: 'Often used in this kind of job',
};
const ADVANCED = /advanced|intermediate|deep|beyond/i;
const UPPER = new Set([
  'sql',
  'etl',
  'api',
  'aws',
  'css',
  'html',
  'git',
  'bi',
  'ml',
  'ai',
  'ui',
  'ux',
  'qa',
  'it',
  'gcp',
  'sap',
  'rpa',
  'dax',
  'cad',
  'json',
  'http',
  'rest',
  'erp',
]);
const SPECIAL = { javascript: 'JavaScript', github: 'GitHub', uipath: 'UiPath', devops: 'DevOps', openpyxl: 'openpyxl' };

const nice = (topic) =>
  topic
    .split(' ')
    .map((w) => SPECIAL[w] || (UPPER.has(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(' ');

const hasWord = (text, topic) => new RegExp(`(^|[^a-z0-9])${topic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(text);

/** The verified courses whose topics appear in this text, best (longest topic) first. */
function coursesFor(text) {
  const hits = [];
  for (const r of RESOURCES) {
    const topic = (r.topics || []).filter((t) => hasWord(text, t)).sort((a, b) => b.length - a.length)[0];
    if (topic) hits.push({ r, topic });
  }
  return hits.sort((a, b) => b.topic.length - a.topic.length);
}

const res = (r) => ({ title: r.title, provider: r.provider, url: r.url, cost: r.cost, mobileFriendly: r.mobileFriendly, needsComputer: r.needsComputer });

function edgeFor(o, knownKeys = new Set()) {
  const taken = new Set((o.toLearn || []).map((t) => slug(t.name)));
  const usedRes = new Set();
  const out = [];
  const add = (reason, text, { mustBeNew = true, advancedOnly = false } = {}) => {
    if (out.length >= MAX) return;
    for (const { r, topic } of coursesFor(text)) {
      if (usedRes.has(r.id)) continue;
      if (advancedOnly && !ADVANCED.test(`${r.id} ${r.title}`)) continue;
      const name = advancedOnly ? r.title : nice(topic);
      const key = slug(name);
      if (taken.has(key) || (mustBeNew && knownKeys.has(slug(topic)))) continue;
      usedRes.add(r.id);
      taken.add(key);
      out.push({ name, key, forRequirement: text, reason, why: WHY[reason], resources: [res(r)], hours: null, breakdown: null, edge: true });
      return;
    }
  };

  const lines = (o.lines || []).filter((l) => TECH.includes(l.kind));
  for (const l of lines.filter((l) => l.necessity === 'preferred' && !['direct', 'transferable'].includes(l.status))) add('plus', l.requirement);
  for (const l of lines.filter((l) => l.necessity === 'mandatory' && l.status === 'transferable')) add('related', l.requirement);
  for (const l of lines.filter((l) => l.status === 'direct')) add('deeper', l.requirement, { mustBeNew: false, advancedOnly: true });
  if (!out.length) {
    const text = `${o.title || ''} ${o.summary || ''}`;
    for (let n = -1; out.length < MAX && out.length !== n;) {
      n = out.length;
      add('role', text);
    }
  }
  return out.slice(0, MAX);
}

module.exports = { edgeFor, coursesFor, WHY };
