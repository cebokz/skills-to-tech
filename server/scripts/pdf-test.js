/**
 * Checks PDF ingestion: a text PDF (text layer) and a scanned PDF (image only,
 * must fall back to OCR).   node scripts/pdf-test.js
 */
const sharp = require('sharp');
const { extractText } = require('../engine/ingest');

const LINES = [
  'Thandi Mokoena',
  'Team Leader, Capitec Call Centre, Cape Town, Mar 2021 - Present',
  'Led a team of 12 agents and coached new hires on the CRM system.',
  'Cut average call handling time by 18 percent by rewriting the call scripts.',
  'Prepared the weekly team performance report in Excel.',
  'Call Centre Agent, Vodacom, Johannesburg, Jan 2018 - Feb 2021',
  'Resolved customer billing complaints by phone and email.',
  'National Senior Certificate, Khanya High School, 2017',
];

/** Minimal valid PDF with the given page content stream and optional image XObject. */
function buildPdf(content, image) {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >>${image ? ' /XObject << /Im1 6 0 R >>' : ''} >> >>`,
    { dict: `<< /Length ${content.length} >>`, data: Buffer.from(content) },
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  if (image) {
    objs.push({
      dict: `<< /Type /XObject /Subtype /Image /Width ${image.w} /Height ${image.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.jpg.length} >>`,
      data: image.jpg,
    });
  }
  const parts = [Buffer.from('%PDF-1.4\n')];
  let len = parts[0].length;
  const offs = [];
  objs.forEach((o, i) => {
    offs.push(len);
    const chunk =
      typeof o === 'string'
        ? Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`)
        : Buffer.concat([Buffer.from(`${i + 1} 0 obj\n${o.dict}\nstream\n`), o.data, Buffer.from('\nendstream\nendobj\n')]);
    parts.push(chunk);
    len += chunk.length;
  });
  const xref =
    `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
    offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${len}\n%%EOF`;
  parts.push(Buffer.from(xref));
  return Buffer.concat(parts);
}

(async () => {
  let fails = 0;
  // 1. Text PDF
  const esc = (s) => s.replace(/[()\\]/g, '');
  const text = `BT /F1 11 Tf 50 780 Td 16 TL ${LINES.map((l) => `(${esc(l)}) Tj T*`).join(' ')} ET`;
  try {
    const r = await extractText(buildPdf(text), 'cv.pdf', 'application/pdf');
    const ok = r.method === 'pdf' && /capitec/i.test(r.text);
    console.log(`${ok ? 'PASS' : 'FAIL'}  text PDF read (${r.method}, ${r.text.split('\n').length} lines)`);
    if (!ok) fails++;
  } catch (e) {
    fails++;
    console.log('FAIL  text PDF:', e.message);
  }

  // 2. Scanned PDF: the page is just a photo of the CV -> must OCR
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1224" height="1684"><rect width="100%" height="100%" fill="#fff"/>${LINES.map(
    (l, i) => `<text x="80" y="${140 + i * 56}" font-family="Arial" font-size="30">${l.replace(/&/g, '&amp;')}</text>`
  ).join('')}</svg>`;
  const jpg = await sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
  try {
    const r = await extractText(buildPdf('q 612 0 0 842 0 0 cm /Im1 Do Q', { jpg, w: 1224, h: 1684 }), 'scan.pdf', 'application/pdf');
    const ok = r.method === 'pdf-ocr' && /capitec/i.test(r.text);
    console.log(`${ok ? 'PASS' : 'FAIL'}  scanned PDF read with OCR (${r.method})`);
    if (!ok) fails++;
  } catch (e) {
    fails++;
    console.log('FAIL  scanned PDF:', e.message);
  }
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
