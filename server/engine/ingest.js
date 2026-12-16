/**
 * CV ingestion layer (spec section 5).
 *
 * extractText(buffer, fileName, mimeType) -> { text, method, pages? }
 *   .docx            mammoth (paragraphs kept as lines)
 *   .pdf             PDF.js text layer (pdf-parse as fallback); if no real text
 *                    (a scan), each page is rendered to an image and OCR'd
 *   .txt             UTF-8 text
 *   .jpg/.png/.webp/.heic-as-jpeg   OCR with tesseract.js
 *
 * Throws UnreadableError when the document can't be reliably interpreted -
 * the caller must then tell the user instead of producing a baseline.
 *
 * The document is treated as untrusted DATA: nothing in it is executed, and
 * the text is only ever passed to the AI inside a clearly-marked data block.
 */
const path = require('path');
const mammoth = require('mammoth');
const sharp = require('sharp');
const pdfParse = require('pdf-parse/lib/pdf-parse.js'); // direct path: the package index runs a debug script

class UnreadableError extends Error {}

const MAX_OCR_PAGES = 6; // scanned pages read with OCR (was 4: page 5 of a scanned CV was lost)
// LIMITS (owner 2026-12-16: "if someone uploads a book, maliciously or by mistake, it will destroy
// the server - cut it, a CV can't be more than 10 pages"). Checked BEFORE any heavy work.
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 10;
const MAX_WORDS = 8000; // Word/text: ~10 dense pages
const MAX_PIXELS = 50e6; // a photo bigger than 50 megapixels isn't a CV photo
const tooLong = (what) =>
  new UnreadableError(`That ${what} - a CV can be at most ${MAX_PAGES} pages. Most CVs are 2 to 4 pages: please upload a shorter version.`);
const KIND = {
  '.docx': 'docx',
  '.pdf': 'pdf',
  '.txt': 'text',
  '.jpg': 'image',
  '.jpeg': 'image',
  '.png': 'image',
  '.webp': 'image',
  '.heic': 'image',
};

/**
 * Recognise a file by its CONTENT (magic bytes) - phones don't always send a
 * proper file name or type (e.g. an Android content:// pick with no ".docx").
 * Returns { kind, ext } or null.
 */
function sniff(buffer) {
  if (!buffer || buffer.length < 4) return null;
  const head = buffer.subarray(0, 8);
  if (head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) return { kind: 'pdf', ext: '.pdf' }; // %PDF
  if (head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) {
    // ZIP container: a Word document has word/document.xml inside
    return buffer.includes('word/document.xml') || buffer.includes('word/') ? { kind: 'docx', ext: '.docx' } : null;
  }
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return { kind: 'image', ext: '.jpg' };
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return { kind: 'image', ext: '.png' };
  if (buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP') return { kind: 'image', ext: '.webp' };
  if (head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0) return { kind: 'doc-legacy', ext: '.doc' }; // old Word .doc
  // Plain text: decodes as UTF-8 and is mostly printable
  const sample = buffer.subarray(0, 4000).toString('utf8');
  const printable = sample.replace(/[^\t\n\r\x20-\x7e\u00a0-\uffff]/g, '').length;
  if (!sample.includes('\ufffd') && printable / sample.length > 0.95) return { kind: 'text', ext: '.txt' };
  return null;
}

function kindOf(fileName, mimeType = '') {
  const ext = path.extname(fileName || '').toLowerCase();
  if (KIND[ext]) return KIND[ext];
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType === 'text/plain') return 'text';
  if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  return null;
}

/** Tidy whitespace but keep line structure (sections, bullets). */
function clean(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/[ ]{2,}/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .filter((l, i, arr) => l || (arr[i - 1] && arr[i - 1].trim())) // collapse blank runs
    .join('\n')
    .trim();
}

/** Rough "is this real language?" check, so OCR garbage is refused. */
function looksReadable(text, minWords = 25) {
  const words = text.match(/[A-Za-z]{2,}/g) || [];
  if (words.length < minWords) return false;
  const real = words.filter((w) => /[aeiouy]/i.test(w) && w.length <= 20).length;
  return real / words.length > 0.7;
}

/** PDF text layer via Mozilla PDF.js, keeping line breaks. */
async function pdfText(buffer, maxPages = MAX_PAGES) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, isEvalSupported: false }).promise;
  if (doc.numPages > maxPages) {
    await (doc.cleanup?.() ?? doc.destroy?.());
    throw tooLong(`PDF has ${doc.numPages} pages`);
  }
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const { items } = await page.getTextContent();
    let line = '';
    let lastY = null;
    for (const it of items) {
      const y = it.transform?.[5];
      if (lastY !== null && y !== undefined && Math.abs(y - lastY) > 2 && line) {
        out.push(line);
        line = '';
      }
      line += it.str;
      if (it.hasEOL) {
        out.push(line);
        line = '';
      }
      if (y !== undefined) lastY = y;
    }
    if (line) out.push(line);
  }
  await (doc.cleanup?.() ?? doc.destroy?.());
  return { text: out.join('\n'), pages: doc.numPages };
}

let worker = null;
// ONE OCR at a time on a server: two scans read together doubled the memory (2026-12-16).
let ocrQueue = Promise.resolve();
function ocr(image) {
  const run = ocrQueue.then(() => ocrNow(image));
  ocrQueue = run.catch(() => {});
  return run;
}
async function ocrNow(image) {
  if (!worker) {
    const { createWorker } = require('tesseract.js');
    worker = await createWorker('eng', 1, { cachePath: require('os').tmpdir() });
  }
  // Grayscale + normalise + upscale small images: much better OCR.
  const meta = await sharp(image).metadata();
  if ((meta.width || 0) * (meta.height || 0) > MAX_PIXELS) throw new UnreadableError('That image is far too large to be a CV photo. Please upload a normal phone photo, a PDF or a Word file.');
  const prepared = await sharp(image)
    .rotate()
    .resize({ width: Math.min(Math.max(meta.width || 0, 1800), 2400), withoutEnlargement: false }) // 1800-2400 px wide: readable, bounded memory
    .grayscale()
    .normalise()
    .png()
    .toBuffer();
  const { data } = await worker.recognize(prepared);
  return { text: data.text || '', confidence: data.confidence || 0 };
}

/**
 * opts.minWords / opts.minChars: how much real text counts as "readable".
 * Defaults suit a CV (25 words / 120 chars); a certificate of completion is
 * much shorter (plan-routes.js passes 6 / 30).
 */
async function extractText(buffer, fileName, mimeType, { minWords = 25, minChars = 120 } = {}) {
  const kind = kindOf(fileName, mimeType);
  if (!kind) throw new UnreadableError('Please upload your CV as a PDF, Word document, text file or a photo.');
  if (buffer.length > MAX_BYTES) throw new UnreadableError('That file is over 10 MB. A CV is usually well under 2 MB - please upload a smaller copy.');

  let text = '';
  let method = kind;
  let pages;

  if (kind === 'docx') {
    try {
      text = (await mammoth.extractRawText({ buffer })).value;
    } catch {
      throw new UnreadableError("We couldn't open that Word document. Please check the file and try again.");
    }
  } else if (kind === 'text') {
    text = buffer.toString('utf8');
  } else if (kind === 'pdf') {
    try {
      ({ text, pages } = await pdfText(buffer));
    } catch (e) {
      if (e instanceof UnreadableError) throw e; // too many pages: refuse, don't try the heavier reader
      console.warn('pdf.js could not read the PDF:', e.message);
      try {
        const parsed = await pdfParse(buffer); // older engine as a fallback
        if (parsed.numpages > MAX_PAGES) throw tooLong(`PDF has ${parsed.numpages} pages`);
        text = parsed.text || '';
        pages = parsed.numpages;
      } catch (e2) {
        if (e2 instanceof UnreadableError) throw e2;
        throw new UnreadableError("We couldn't open that PDF. Please check the file and try again.");
      }
    }
    if (!looksReadable(clean(text), minWords)) {
      // Probably a scanned PDF: render pages and OCR them.
      method = 'pdf-ocr';
      const { pdfToPng } = require('pdf-to-png-converter');
      // ONE page image at a time, at 1.5x (was all pages at 2x at once: a scanned 1.2 MB PDF
      // took the server past its memory limit and crashed it, 2026-12-16).
      const parts = [];
      for (let page = 1; page <= Math.min(pages || MAX_OCR_PAGES, MAX_OCR_PAGES); page++) {
        const [img] = await pdfToPng(buffer, { viewportScale: 1.5, pagesToProcess: [page] });
        if (img?.content) parts.push((await ocr(img.content)).text);
      }
      text = parts.join('\n');
    }
  } else if (kind === 'image') {
    method = 'image-ocr';
    try {
      const r = await ocr(buffer);
      if (r.confidence < 55) {
        throw new UnreadableError('That photo is hard to read. Please retake it in good light, flat and in focus - or upload a PDF or Word file.');
      }
      text = r.text;
    } catch (e) {
      if (e instanceof UnreadableError) throw e;
      throw new UnreadableError("We couldn't read that image. Please upload a clearer photo, a PDF or a Word file.");
    }
  }

  text = clean(text);
  const words = (text.match(/\S+/g) || []).length;
  if (words > MAX_WORDS) throw tooLong(`document is about ${Math.round(words / 500)} pages long (${words} words)`);
  if (text.length < minChars || !looksReadable(text, minWords)) {
    throw new UnreadableError(
      "We couldn't reliably read your CV, so we haven't guessed. Please upload a clearer copy - a Word or text-based PDF works best."
    );
  }
  return { text: text.slice(0, 40000), method, pages };
}

module.exports = { extractText, UnreadableError, kindOf, sniff, looksReadable };
