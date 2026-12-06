/**
 * Programmatic ATS checks on the REAL generated CV file - not an AI opinion.
 *
 *   validateCv({ profile, skills, target }) -> { score, checks[], passed, text }
 *
 * Builds the Word file exactly as the app downloads it (export-routes build),
 * reads the text back out of it (mammoth, like an ATS parser would) and
 * checks: text extracts, reading order, standard headings, contact details,
 * every employer / title / date, every bullet (no truncation), no
 * placeholders or internal notes, no tables / text boxes / images / headers.
 *
 * The PDF is printed on the phone from the same CV data by
 * src/components/cv/cvHtml.js (one column, real text); scripts/tailor-test.js
 * checks that template's text the same way.
 */
const JSZip = require('jszip');
const mammoth = require('mammoth');
const { Packer } = require('docx');
const { PLACEHOLDER } = require('./tailor');

const HEADINGS = ['Professional Summary', 'Skills', 'Work Experience', 'Education', 'Certifications', 'Projects', 'Achievements', 'Languages'];
// words that must never reach a CV: our own reports and instructions
const INTERNAL = /\b(DIRECT_MATCH|SEMANTIC_MATCH|TRANSFERABLE_MATCH|PARTIAL_MATCH|UNVERIFIED|metricRequests?|headlineEvidence|summaryEvidence)\b/; // case-sensitive: 'missing stock' is fine
const INTERNAL_WORDS = /\b(suitability score|optimisation score|evidence ids?|correction instructions?)\b/i;

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

/** The checks, on any extracted CV text (Word now; the PDF template in tests). */
function checkText(text, { profile: p, skills = [] }) {
  const t = norm(text);
  const has = (s) => !s || t.includes(norm(s));
  const checks = [];
  const add = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail: ok ? '' : detail });

  add('Text can be extracted', t.length > 200, 'Almost no text came out of the file.');

  // reading order: name, then the sections in the standard order
  const at = (s) => t.indexOf(norm(s));
  const present = HEADINGS.filter((h) => at(h) >= 0);
  const ordered = present.every((h, i) => i === 0 || at(h) > at(present[i - 1]));
  add('Reading order is correct', at(p.fullName) === 0 || (at(p.fullName) >= 0 && at(p.fullName) < 40), 'The name is not at the top.');
  add('Sections are in the standard order', ordered, `Order found: ${present.join(', ')}`);

  // standard headings for every section that has content
  const need = [
    p.bio && 'Professional Summary',
    skills.length && 'Skills',
    p.work?.length && 'Work Experience',
    p.education?.length && 'Education',
    p.certifications?.length && 'Certifications',
    p.projects?.length && 'Projects',
  ].filter(Boolean);
  const missingHeads = need.filter((h) => at(h) < 0);
  add('Standard section headings', !missingHeads.length, `Missing: ${missingHeads.join(', ')}`);

  // contact details in the body
  const contact = [p.email, p.phone, p.location].filter(Boolean);
  const lostContact = contact.filter((c) => !has(c));
  add(
    'Contact details can be read',
    contact.length && !lostContact.length,
    lostContact.length ? `Not found: ${lostContact.join(', ')}` : 'No email or phone on the CV.',
  );

  // every role: title, employer, dates
  const lostRoles = (p.work || []).filter((w) => !has(w.title) || !has(w.company) || !has(w.start) || !has(w.end || (w.current ? 'Present' : '')));
  add('Every job title, employer and date is there', !lostRoles.length, `Check: ${lostRoles.map((w) => `${w.title} at ${w.company}`).join('; ')}`);

  // nothing cut off: every bullet, the summary, every skill
  const lostBullets = (p.work || []).flatMap((w) => w.highlights || []).filter((b) => !has(b));
  add(
    'No content is cut off',
    !lostBullets.length && has(p.bio) && skills.every(has),
    `Not found: ${lostBullets.slice(0, 2).join(' | ') || 'summary or skills'}`,
  );

  // dates written one way
  const dates = (p.work || []).flatMap((w) => [w.start, w.end]).filter(Boolean);
  const style = (d) =>
    /^\d{4}$/.test(d) ? 'Y' : /^[A-Za-z]{3,9} \d{4}$/.test(d) ? 'MY' : /^\d{1,2}\/\d{4}$/.test(d) ? 'M/Y' : /^present$/i.test(d) ? null : 'other';
  const styles = new Set(dates.map(style).filter(Boolean));
  add('Dates are written the same way', styles.size <= 1, 'Some dates use a different format.');

  add('No placeholders left', !PLACEHOLDER.test(text.replace(/https?:\/\/\S+/g, '')), 'A placeholder such as [number] or XX is in the CV.');
  add('No internal notes or instructions', !INTERNAL.test(text) && !INTERNAL_WORDS.test(text), 'Internal report words are in the CV.');
  return checks;
}

/** Structure checks inside the .docx: no tables, text boxes, images or header/footer text. */
async function checkDocx(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const body = await zip.file('word/document.xml').async('string');
  const extra = Object.keys(zip.files).filter((f) => /^word\/(header|footer)\d*\.xml$/.test(f));
  let headerText = '';
  for (const f of extra) headerText += (await zip.file(f).async('string')).replace(/<[^>]+>/g, '');
  return [
    { name: 'No tables', ok: !/<w:tbl[ >]/.test(body), detail: 'The file has a table.' },
    { name: 'No text boxes, images or icons', ok: !/<w:txbxContent|<w:drawing|<w:pict/.test(body), detail: 'The file has a text box or picture.' },
    { name: 'Nothing important in headers or footers', ok: !headerText.trim(), detail: 'Text found in a header or footer.' },
  ].map((c) => ({ ...c, detail: c.ok ? '' : c.detail }));
}

/** Build the Word CV and check it. */
async function validateCv({ profile, skills, target }) {
  const { build } = require('../export-routes'); // lazy: avoids a require cycle
  const buffer = await Packer.toBuffer(build({ profile, skills, target }));
  const { value: text } = await mammoth.extractRawText({ buffer });
  const checks = [...checkText(text, { profile, skills }), ...(await checkDocx(buffer))];
  const passed = checks.filter((c) => c.ok).length;
  return { score: Math.round((passed / checks.length) * 100), passed: passed === checks.length, checks, text };
}

module.exports = { validateCv, checkText, checkDocx, HEADINGS, INTERNAL, INTERNAL_WORDS };
