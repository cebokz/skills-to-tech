/**
 * The share poster (owner 2026-12-15): every share - a job, "compete with me", a free certificate -
 * goes out on the SAME brand poster (assets/poster.jpg: the two people in Skills to Tech shirts,
 * the logo, LEARN · UPSKILL · GROW · THRIVE) so it is recognised at a glance; only the words change.
 * The picture is what the link preview shows, so in WhatsApp, LinkedIn, Facebook and X the picture
 * itself is tappable and opens the link.
 *
 *   posterCard({ tag, title, sub, cta, host }, 'wide' | 'tall') -> Promise<Buffer>  (JPEG)
 *     wide  1200x630   the link preview (og:image) - the poster stands on the right at full height,
 *                      the words sit on the left over the same poster, blurred and darkened
 *     tall  1080x1920  a whole phone screen (WhatsApp Status, stories): the poster as it is, the
 *                      words in its empty middle, above LEARN · UPSKILL · GROW · THRIVE
 *   tag    small caps line, e.g. "FREE CERTIFICATE"
 *   title  the big words (wrapped, shrunk to fit, at most 3 lines)
 *   sub    one or two lines under it
 *   cta    the button, e.g. "See how close you are"
 *   host   tall only: the short address under the button, e.g. "skillstotech.web.app"
 *
 * Drawn as SVG with the brand font files (assets/fonts) by resvg, compressed by sharp. The wide
 * card stays small (WhatsApp skips preview pictures that are too big).
 */
const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const sharp = require('sharp');

const FONT_DIR = path.join(__dirname, 'assets', 'fonts');
const FONT_FILES = fs
  .readdirSync(FONT_DIR)
  .filter((f) => f.endsWith('.ttf'))
  .map((f) => path.join(FONT_DIR, f));
const FONT = 'Plus Jakarta Sans';
const POSTER_FILE = path.join(__dirname, 'assets', 'poster.jpg'); // 1080x1920

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uri = (buf) => `data:image/jpeg;base64,${buf.toString('base64')}`;

/** Word-wrap to lines of at most `max` px (Plus Jakarta Sans ExtraBold ~0.56 em a character). */
function wrap(text, size, max, maxLines, em = 0.56) {
  const perLine = Math.max(6, Math.floor(max / (size * em)));
  const words = String(text || '')
    .split(/\s+/)
    .filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (next.length <= perLine) line = next;
    else {
      if (line) lines.push(line);
      line = w.length > perLine ? `${w.slice(0, perLine - 1)}-` : w;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/\s*\S*$/, '')}...`;
  }
  return lines;
}

/** The biggest size at which the title fits `max` px wide in `maxLines`. */
function fit(title, sizes, max, maxLines) {
  for (const size of sizes) {
    const lines = wrap(title, size, max, maxLines);
    if (!lines.at(-1)?.endsWith('...')) return { size, lines };
  }
  const size = sizes.at(-1);
  return { size, lines: wrap(title, size, max, maxLines) };
}

// the poster and its blurred backdrop, made once
let assets = null;
async function load() {
  if (assets) return assets;
  const poster = fs.readFileSync(POSTER_FILE);
  // the poster's own empty, light-streaked lower middle (no faces), stretched behind the words
  const wideBack = await sharp(poster).extract({ left: 0, top: 1060, width: 1080, height: 520 }).resize(1200, 630, { fit: 'cover' }).blur(4).modulate({ brightness: 0.85 }).jpeg({ quality: 80 }).toBuffer();
  const column = await sharp(poster).resize(355, 630).jpeg({ quality: 84 }).toBuffer();
  assets = { poster: uri(poster), wideBack: uri(wideBack), column: uri(column) };
  return assets;
}

const DEFS = `
    <linearGradient id="btn" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#00C6FF"/><stop offset="0.5" stop-color="#0084FC"/><stop offset="1" stop-color="#005BEB"/></linearGradient>
    <filter id="glow" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="14"/></filter>`;

function wideSvg(a, { tag, title, sub, cta }) {
  const W = 1200;
  const H = 630;
  const X = 70;
  const COL = 730; // the words' column
  const t = fit(title, [74, 66, 60, 54, 48, 44], COL, 3);
  const lineH = Math.round(t.size * 1.08);
  const subLines = sub ? wrap(sub, 28, COL, 2, 0.52) : [];
  const ctaW = cta ? Math.min(COL, Math.round(cta.length * 24 * 0.6) + 96) : 0;
  // stack: tag, title, sub, button - centred in the height above the button
  const blockH = 34 + t.lines.length * lineH + (subLines.length ? 18 + subLines.length * 38 : 0);
  let y = Math.max(70, Math.round((H - 120 - blockH) / 2));
  const parts = [];
  if (tag) parts.push(`<text x="${X}" y="${y + 20}" font-family="${FONT}" font-weight="800" font-size="20" letter-spacing="3.5" fill="#35C8FF">${esc(String(tag).toUpperCase())}</text>`);
  y += 34;
  t.lines.forEach((l, i) => parts.push(`<text x="${X}" y="${y + (i + 1) * lineH - Math.round(t.size * 0.18)}" font-family="${FONT}" font-weight="800" font-size="${t.size}" letter-spacing="-1.6" fill="#FFFFFF">${esc(l)}</text>`));
  y += t.lines.length * lineH + 18;
  subLines.forEach((l, i) => parts.push(`<text x="${X}" y="${y + (i + 1) * 38 - 8}" font-family="${FONT}" font-weight="700" font-size="28" fill="#FFFFFF" fill-opacity="0.82">${esc(l)}</text>`));
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${DEFS}
    <linearGradient id="shade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#01040F" stop-opacity="0.6"/><stop offset="0.7" stop-color="#01040F" stop-opacity="0.25"/><stop offset="1" stop-color="#01040F" stop-opacity="0.1"/></linearGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#030A24" stop-opacity="1"/><stop offset="1" stop-color="#030A24" stop-opacity="0"/></linearGradient>
  </defs>
  <image x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" href="${a.wideBack}" xlink:href="${a.wideBack}"/>
  <rect width="${W}" height="${H}" fill="url(#shade)"/>
  <image x="${W - 355}" y="0" width="355" height="${H}" preserveAspectRatio="none" href="${a.column}" xlink:href="${a.column}"/>
  <rect x="${W - 355}" y="0" width="70" height="${H}" fill="url(#fade)"/>
  ${parts.join('\n  ')}
  ${
    cta
      ? `<rect x="${X}" y="${H - 132}" rx="34" width="${ctaW}" height="68" fill="#0084FC" fill-opacity="0.55" filter="url(#glow)"/>
  <rect x="${X}" y="${H - 132}" rx="34" width="${ctaW}" height="68" fill="url(#btn)"/>
  <text x="${X + ctaW / 2}" y="${H - 89}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="25" fill="#FFFFFF">${esc(cta)} →</text>`
      : ''
  }
</svg>`;
}

function tallSvg(a, { tag, title, sub, cta, host }) {
  const W = 1080;
  const H = 1920;
  const CX = W / 2;
  const COL = 900;
  // the poster's empty middle: below the people, above LEARN · UPSKILL · GROW · THRIVE.
  // The words always fit it: the title shrinks (and the sub drops to one line) until they do.
  const TOP = 1030;
  const BTN = 1405; // the button's top, at the latest
  // try every size with the whole sub first; only if nothing fits, keep the sub to one line
  const SIZES = [86, 78, 70, 62, 56, 50, 46];
  const fits = (size, subN) => 48 + wrap(title, size, COL, 3).length * Math.round(size * 1.08) + 22 + subN * 46 + 30 <= BTN - TOP;
  const fullSub = sub ? wrap(sub, 34, COL, 2, 0.52) : [];
  let size = SIZES.find((z) => fits(z, fullSub.length) && !wrap(title, z, COL, 3).at(-1).endsWith('...'));
  let subLines = fullSub;
  if (!size) {
    subLines = sub ? wrap(sub, 34, COL, 1, 0.52) : [];
    size = SIZES.find((z) => fits(z, subLines.length)) || SIZES.at(-1);
  }
  const t = { size, lines: wrap(title, size, COL, 3) };
  const lineH = Math.round(t.size * 1.08);
  const ctaW = cta ? Math.min(COL, Math.round(cta.length * 30 * 0.6) + 120) : 0;
  let y = TOP;
  const parts = [];
  if (tag) parts.push(`<text x="${CX}" y="${y + 26}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="26" letter-spacing="4.5" fill="#35C8FF">${esc(String(tag).toUpperCase())}</text>`);
  y += 48;
  t.lines.forEach((l, i) => parts.push(`<text x="${CX}" y="${y + (i + 1) * lineH - Math.round(t.size * 0.18)}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="${t.size}" letter-spacing="-1.8" fill="#FFFFFF">${esc(l)}</text>`));
  y += t.lines.length * lineH + 22;
  subLines.forEach((l, i) => parts.push(`<text x="${CX}" y="${y + (i + 1) * 46 - 10}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="34" fill="#FFFFFF" fill-opacity="0.85">${esc(l)}</text>`));
  y += subLines.length * 46 + 34;
  const btnY = Math.min(y, BTN);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${DEFS}
    <radialGradient id="pool" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#01040F" stop-opacity="0.75"/><stop offset="1" stop-color="#01040F" stop-opacity="0"/></radialGradient>
  </defs>
  <image x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" href="${a.poster}" xlink:href="${a.poster}"/>
  <ellipse cx="${CX}" cy="${TOP + 230}" rx="620" ry="330" fill="url(#pool)"/>
  ${parts.join('\n  ')}
  ${
    cta
      ? `<rect x="${CX - ctaW / 2}" y="${btnY}" rx="40" width="${ctaW}" height="80" fill="#0084FC" fill-opacity="0.55" filter="url(#glow)"/>
  <rect x="${CX - ctaW / 2}" y="${btnY}" rx="40" width="${ctaW}" height="80" fill="url(#btn)"/>
  <text x="${CX}" y="${btnY + 52}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="31" fill="#FFFFFF">${esc(cta)} →</text>`
      : ''
  }
  ${host ? `<text x="${CX}" y="${btnY + 118}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="24" letter-spacing="1" fill="#FFFFFF" fill-opacity="0.7">${esc(host)}</text>` : ''}
</svg>`;
}

async function posterCard(words, size = 'wide') {
  const a = await load();
  const tall = size === 'tall';
  const svg = tall ? tallSvg(a, words) : wideSvg(a, words);
  const png = new Resvg(svg, {
    font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: FONT },
    fitTo: { mode: 'original' },
  })
    .render()
    .asPng();
  return sharp(png)
    .jpeg({ quality: tall ? 84 : 78, mozjpeg: true })
    .toBuffer();
}

module.exports = { posterCard };
