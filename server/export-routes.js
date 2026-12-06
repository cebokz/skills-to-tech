/**
 * CV export as a Word file (.docx) - the same "gold standard" layout as the
 * PDF (src/components/cv/cvHtml.js): one column, standard headings, plain
 * text, Arial. Some ATS and recruitment agencies prefer Word; the PDF is the
 * default. (A phone can't make .docx files itself, so the server does.)
 *
 *   POST /export/docx  { profile, skills, target? }  -> { fileName, data: base64 }
 *     profile: the CV as shown (master, or a job's tailored version)
 *     target:  { title, employer } -> "Application for: ..." line
 * Only formats what the app sends; nothing is stored.
 */
const express = require('express');
const { AlignmentType, BorderStyle, Document, ExternalHyperlink, LevelFormat, Packer, Paragraph, TextRun } = require('docx');
const { authed, HttpError } = require('./http');

const router = express.Router();
const NAVY = '1F3A68';
const FONT = 'Arial';
const str = (s, max = 2000) => String(s ?? '').slice(0, max);
const list = (a, max = 40) => (Array.isArray(a) ? a.slice(0, max) : []);
const short = (url) =>
  str(url)
    .replace(/^https?:\/\/(www\.)?/, '')
    .replace(/\/$/, '');
const safeUrl = (u) => (/^https:\/\/[^\s]+$/i.test(str(u)) ? str(u, 300) : null);

const run = (text, o = {}) => new TextRun({ text: str(text), font: FONT, ...o });
const SEP = () => run('  |  ', { color: '999999' });
function joined(parts, o = {}) {
  const out = [];
  parts.filter(Boolean).forEach((p, i) => {
    if (i) out.push(SEP());
    out.push(run(p, o));
  });
  return out;
}

const heading = (text) =>
  new Paragraph({
    spacing: { before: 240, after: 80 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'C8CCD4', space: 2 } },
    children: [run(text.toUpperCase(), { bold: true, size: 21, color: NAVY, characterSpacing: 16 })],
  });
const para = (children, o = {}) => new Paragraph({ spacing: { after: 40 }, children, ...o });
const bullet = (text) => new Paragraph({ numbering: { reference: 'bullets', level: 0 }, spacing: { after: 20 }, children: [run(text, { size: 20 })] });

function build({ profile: p, skills, target }) {
  const kids = [];
  kids.push(new Paragraph({ children: [run(p.fullName, { bold: true, size: 42 })] }));
  if (p.headline) kids.push(para([run(p.headline, { bold: true, size: 23, color: NAVY })]));
  const contact = [p.location, p.phone, p.email].map((x) => str(x, 200)).filter(Boolean);
  if (contact.length) kids.push(para(joined(contact, { size: 19, color: '333333' })));
  const links = list(p.links, 6)
    .map((l) => short(l.url))
    .filter(Boolean);
  if (links.length) kids.push(para(joined(links, { size: 19, color: '333333' })));
  if (target?.title)
    kids.push(
      para([
        run('Application for: ', { size: 19, color: '333333' }),
        run(target.title, { size: 19, bold: true }),
        ...(target.employer ? [run(' at ', { size: 19, color: '333333' }), run(target.employer, { size: 19, bold: true })] : []),
      ]),
    );
  kids.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: NAVY, space: 4 } }, children: [] }));

  if (p.bio) kids.push(heading('Professional Summary'), para([run(p.bio, { size: 21 })]));
  if (skills.length) kids.push(heading('Skills'), para(joined(skills, { size: 21 })));

  const work = list(p.work);
  if (work.length) {
    kids.push(heading('Work Experience'));
    for (const w of work) {
      const when = [w.start, w.end || (w.current ? 'Present' : '')].filter(Boolean).join(' - ');
      kids.push(new Paragraph({ spacing: { before: 100 }, keepNext: true, children: [run(w.title, { bold: true, size: 21 })] }));
      kids.push(para(joined([[w.company, w.location].filter(Boolean).join(', '), when], { size: 20, color: '333333' }), { keepNext: true }));
      for (const h of list(w.highlights, 12)) kids.push(bullet(h));
    }
  }
  const edu = list(p.education);
  if (edu.length) {
    kids.push(heading('Education'));
    for (const e of edu) {
      kids.push(new Paragraph({ spacing: { before: 80 }, keepNext: true, children: [run(e.qualification || e.institution, { bold: true, size: 21 })] }));
      const sub = [e.qualification ? e.institution : '', e.year].filter(Boolean);
      if (sub.length) kids.push(para(joined(sub, { size: 20, color: '333333' })));
    }
  }
  const certs = list(p.certifications);
  if (certs.length) {
    kids.push(heading('Certifications'));
    for (const c of certs) {
      kids.push(new Paragraph({ spacing: { before: 80 }, keepNext: true, children: [run(c.name, { bold: true, size: 21 })] }));
      const sub = [c.issuer, c.year].filter(Boolean);
      if (sub.length) kids.push(para(joined(sub, { size: 20, color: '333333' })));
      for (const l of list(c.links, 3)) {
        const url = safeUrl(l.url);
        if (url)
          kids.push(
            para([
              run(`${str(l.label, 40)}: `, { size: 20, color: '333333' }),
              new ExternalHyperlink({ link: url, children: [run(short(url), { size: 20, color: NAVY })] }),
            ]),
          );
        if (url && l.note) kids.push(para([run(str(l.note, 140), { size: 20, color: '555555', italics: true })]));
      }
    }
  }
  // independent projects (proof links with a description) - clearly not employment
  const projects = list(p.projects, 6).filter((x) => x?.description);
  if (projects.length) {
    kids.push(heading('Projects'));
    for (const x of projects) {
      kids.push(
        new Paragraph({ spacing: { before: 80 }, keepNext: true, children: [run(str(x.name, 80) || 'Independent project', { bold: true, size: 21 })] }),
      );
      kids.push(para(joined(['Independent project', x.course ? `for the course ${str(x.course, 80)}` : ''], { size: 20, color: '333333' })));
      kids.push(para([run(str(x.description, 200), { size: 20 })]));
      const url = safeUrl(x.url);
      if (url) kids.push(para([new ExternalHyperlink({ link: url, children: [run(short(url), { size: 20, color: NAVY })] })]));
    }
  }
  const ach = list(p.achievements);
  if (ach.length) {
    kids.push(heading('Achievements'));
    ach.forEach((a) => kids.push(bullet(a)));
  }
  const langs = list(p.languages).map((l) => str(l, 60));
  if (langs.length) kids.push(heading('Languages'), para(joined(langs, { size: 21 })));

  return new Document({
    creator: str(p.fullName, 100),
    title: [p.fullName, 'CV', target?.title, target?.employer].filter(Boolean).join(' - '),
    styles: { default: { document: { run: { font: FONT, size: 21 } } } },
    numbering: {
      config: [
        {
          reference: 'bullets',
          levels: [
            { level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 360, hanging: 240 } } } },
          ],
        },
      ],
    },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 907, bottom: 907, left: 1020, right: 1020 } } }, children: kids }],
  });
}

router.post(
  '/docx',
  authed(async (req, res) => {
    const p = req.body?.profile;
    if (!p || typeof p !== 'object' || !p.fullName) throw new HttpError(400, 'Nothing to export.');
    const skills = list(req.body?.skills, 30).map((s) => str(s, 60));
    const t = req.body?.target;
    const target = t?.title ? { title: str(t.title, 120), employer: str(t.employer, 120) } : null;
    const buf = await Packer.toBuffer(build({ profile: p, skills, target }));
    res.json({ data: buf.toString('base64') });
  }),
);

module.exports = router;
module.exports.build = build;
