/**
 * The exported CV - our "gold standard" PDF (owner 2026-12-05). expo-print
 * turns this HTML into an A4 PDF. Used for the master CV (My CV) and for each
 * job's tailored CV (In progress).
 *
 *   cvHtml({ profile, skills, target }) -> HTML string
 *     skills: skill names for the Skills section (job skills first when tailored)
 *     target: { title, employer } on a tailored CV -> "Application for: ..."
 *             line under the name; null for the master CV
 *
 * Built to pass ATS (applicant tracking systems) and read well to a person:
 *   - ONE column, top to bottom; no tables, text boxes, icons or images
 *     (ATS read images as nothing and columns as jumbled text). The photo is
 *     left out of the PDF for this reason - it stays on the My CV screen.
 *   - Standard headings ATS look for: Professional Summary, Skills, Work
 *     Experience, Education, Certifications, Achievements, Languages.
 *   - Skills near the top as plain text (keyword matching).
 *   - Dates as text next to the employer ("Jan 2022 - Present").
 *   - Real, selectable text in Arial/Helvetica; dark text on white; links
 *     written out in full (github.com/...) so they work on paper too.
 *   - The PDF title is "Name - CV - Role - Company" (what ATS/email show).
 */
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const short = (url) =>
  String(url || '')
    .replace(/^https?:\/\/(www\.)?/, '')
    .replace(/\/$/, '');
const section = (title, body) => (body ? `<section><h2>${title}</h2>${body}</section>` : '');
// real spaces around the bar, so ATS read separate words (not "Africa|+27")
const sep = ' <span class="sep">|</span> ';

export function cvTitle(name, target) {
  return [name || 'CV', 'CV', target?.title, target?.employer].filter(Boolean).join(' - ');
}

export function cvHtml({ profile: p, skills = [], target = null }) {
  const contact = [p.location, p.phone, p.email].filter(Boolean).map(esc).join(sep);
  const links = (p.links || []).map((l) => esc(short(l.url))).join(sep);

  const work = (p.work || [])
    .map((w) => {
      const when = [w.start, w.end || (w.current ? 'Present' : '')].filter(Boolean).join(' - ');
      const where = [w.company, w.location].filter(Boolean).join(', ');
      return `<div class="item">
        <div class="title">${esc(w.title)}</div>
        <div class="sub">${esc(where)}${where && when ? sep : ''}${esc(when)}</div>
        ${w.highlights?.length ? `<ul>${w.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
      </div>`;
    })
    .join('');

  const edu = (p.education || [])
    .map((e) => {
      const sub = [e.qualification ? e.institution : '', e.year].filter(Boolean).map(esc).join(sep);
      return `<div class="item"><div class="title">${esc(e.qualification || e.institution)}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
    })
    .join('');

  // independent projects (proof links with a description) - clearly not employment
  const projects = (p.projects || [])
    .filter((x) => x?.description)
    .map(
      (x) => `<div class="item"><div class="title">${esc(x.name || 'Independent project')}</div>
        <div class="sub">Independent project${x.course ? `${sep}for the course ${esc(x.course)}` : ''}</div>
        <div>${esc(x.description)}</div>${x.url ? `<div class="sub"><a href="${esc(x.url)}">${esc(short(x.url))}</a></div>` : ''}</div>`,
    )
    .join('');

  const certs = (p.certifications || [])
    .map((c) => {
      const sub = [c.issuer, c.year].filter(Boolean).map(esc).join(sep);
      const proof = (c.links || [])
        .map(
          (l) =>
            `<div class="sub">${esc(l.label)}: <a href="${esc(l.url)}">${esc(short(l.url))}</a></div>${l.note ? `<div class="sub"><i>${esc(l.note)}</i></div>` : ''}`,
        )
        .join('');
      return `<div class="item"><div class="title">${esc(c.name)}</div>${sub ? `<div class="sub">${sub}</div>` : ''}${proof}</div>`;
    })
    .join('');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${esc(cvTitle(p.fullName, target))}</title>
<meta name="author" content="${esc(p.fullName)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  @page { size: A4; margin: 16mm 18mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, 'Liberation Sans', Roboto, sans-serif; color: #111; font-size: 10.5pt; line-height: 1.45; margin: 0; }
  h1 { font-size: 21pt; margin: 0; line-height: 1.15; letter-spacing: 0; }
  .headline { font-size: 11.5pt; font-weight: bold; color: #1F3A68; margin-top: 3px; }
  .contact { font-size: 9.5pt; color: #333; margin-top: 5px; }
  .target { font-size: 9.5pt; color: #333; margin-top: 6px; }
  .target b { color: #111; }
  .sep { color: #999; }
  header { padding-bottom: 10px; border-bottom: 1.5px solid #1F3A68; }
  section { margin-top: 14px; }
  h2 { font-size: 10.5pt; text-transform: uppercase; letter-spacing: 0.8px; color: #1F3A68; margin: 0 0 6px; padding-bottom: 3px; border-bottom: 0.5px solid #c8ccd4; }
  p { margin: 0; }
  .item { margin-bottom: 9px; page-break-inside: avoid; }
  .title { font-weight: bold; font-size: 10.5pt; }
  .sub { color: #333; font-size: 10pt; }
  ul { margin: 4px 0 0; padding-left: 16px; }
  li { margin-bottom: 2px; }
  a { color: #1F3A68; text-decoration: none; }
</style></head><body>
  <header>
    <h1>${esc(p.fullName)}</h1>
    ${p.headline ? `<div class="headline">${esc(p.headline)}</div>` : ''}
    ${contact ? `<div class="contact">${contact}</div>` : ''}
    ${links ? `<div class="contact">${links}</div>` : ''}
    ${target ? `<div class="target">Application for: <b>${esc(target.title)}</b>${target.employer ? ` at <b>${esc(target.employer)}</b>` : ''}</div>` : ''}
  </header>
  ${section('Professional Summary', p.bio ? `<p>${esc(p.bio)}</p>` : '')}
  ${section('Skills', skills.length ? `<p>${skills.map(esc).join(sep)}</p>` : '')}
  ${section('Work Experience', work)}
  ${section('Education', edu)}
  ${section('Certifications', certs)}
  ${section('Projects', projects)}
  ${section('Achievements', p.achievements?.length ? `<ul>${p.achievements.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '')}
  ${section('Languages', p.languages?.length ? `<p>${p.languages.map(esc).join(sep)}</p>` : '')}
</body></html>`;
}
