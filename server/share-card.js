/**
 * The picture shown when a job link is shared (LinkedIn, WhatsApp chats and
 * Status, Facebook, X...): a 1200x630 card in the store-banner look -
 * midnight-blue gradient, sky-blue logo, white title, a touch of gold.
 * Owner 2026-12-10: "when I share the job it doesn't look good at all on my
 * LinkedIn or WhatsApp status".
 *
 *   jobCard(vacancy) -> Promise<Buffer>  (JPEG, ~60-120 KB - WhatsApp skips
 *                                         preview images that are too big)
 *
 * Drawn as SVG, rendered by resvg with the brand font files themselves
 * (assets/fonts - no system fonts, so it looks the same on every server),
 * then compressed to JPEG by sharp.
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

const W = 1200;
const H = 630;
const PAD = 80;
const FONT = 'Plus Jakarta Sans';
const png64 = (f) => `data:image/png;base64,${fs.readFileSync(path.join(__dirname, 'assets', f)).toString('base64')}`;
const LOGO = png64('chevron.png'); // the arrow alone (faint background mark)
const ICON = png64('app-icon.png'); // the real app icon, rounded like on a phone
const WORDMARK = png64('wordmark-light.png'); // "Skills to Tech" wordmark for dark backgrounds, 642x96
const WORDMARK_RATIO = 642 / 96;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const when = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', timeZone: 'UTC' }) : '');

/**
 * Word-wrap to lines of at most `max` px (estimated: Plus Jakarta Sans
 * ExtraBold averages ~0.56 em per character). Long text ends with "...".
 */
function wrap(text, size, max, maxLines) {
  const perLine = Math.max(8, Math.floor(max / (size * 0.56)));
  const words = String(text).split(/\s+/).filter(Boolean);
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

const TITLE_W = 660; // the title column (the date medallion sits to the right)
const TITLE_SPACE = 250; // px for the title block

/** The biggest title size that fits the column (at most 3 lines). */
function fitTitle(title) {
  for (const size of [78, 70, 64, 58, 52, 46]) {
    const lines = wrap(title, size, TITLE_W, 3);
    if (!lines.at(-1).endsWith('...') && lines.length * size * 1.1 <= TITLE_SPACE) return { size, lines };
  }
  return { size: 46, lines: wrap(title, 46, TITLE_W, 3) };
}

/** "Support Agent - Cape Town" -> "Support Agent" when Cape Town is the place line anyway. */
function cleanTitle(v) {
  const t = String(v?.title || '').trim();
  const city = v?.location?.city;
  return city ? t.replace(new RegExp(`\\s*[-–—|,(]\\s*${city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\)?$`, 'i'), '') || t : t;
}

/** A fixed starfield (same on every card): the night sky of the app's intro. */
const STARS = (() => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: 90 }, () => {
    const r = rnd();
    return `<circle cx="${Math.round(rnd() * W)}" cy="${Math.round(rnd() * H)}" r="${(0.6 + r * 1.6).toFixed(1)}" fill="#FFFFFF" fill-opacity="${(0.12 + rnd() * 0.45).toFixed(2)}"/>`;
  }).join('');
})();

const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];

/**
 * Poster layout (owner 2026-12-10: "when it lands it doesn't look like a
 * premium poster"):
 *   top     app icon + wordmark, gold "NOW HIRING" tag
 *   left    place eyebrow, the job title (big), employer with a gold rule
 *   right   gold-ringed medallion: APPLY BY / day / month - the closing date,
 *           never "N days left" (previews are cached for days and would lie)
 *   bottom  glass strip: gold "See how close you are" + the promise
 */
function svg(v) {
  const title = cleanTitle(v) || 'A tech job on Skills to Tech';
  const { size, lines } = fitTitle(title);
  const place = [v?.location?.city, v?.location?.province].filter((x, i, a) => x && a.indexOf(x) === i).join(', ');
  const mode = v?.workMode ? v.workMode[0].toUpperCase() + v.workMode.slice(1) : '';
  const eyebrow = ['TECH JOB', place.toUpperCase(), mode.toUpperCase()].filter(Boolean).join('  ·  ');
  const employer = v?.employer || '';
  const lineH = Math.round(size * 1.1);
  // vertically centre the title block in its space
  const blockH = lines.length * lineH;
  const titleTop = 196 + Math.max(0, Math.round((TITLE_SPACE - blockH) / 2) - 24);
  const empY = titleTop + blockH + 46;
  const [, mm, dd] = (v?.closingDate || '').split('-').map(Number);
  const hasDate = !!(mm && dd);
  const CX = 960;
  const CY = 300;

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0B2C94"/><stop offset="0.5" stop-color="#061648"/><stop offset="1" stop-color="#01040F"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.8" cy="0.42" r="0.55">
      <stop offset="0" stop-color="#2F8BFF" stop-opacity="0.5"/><stop offset="1" stop-color="#2F8BFF" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="0" cy="0" r="0.7">
      <stop offset="0" stop-color="#4DB2FF" stop-opacity="0.2"/><stop offset="1" stop-color="#4DB2FF" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FFE9A3"/><stop offset="0.45" stop-color="#FFC629"/><stop offset="1" stop-color="#E09A00"/>
    </linearGradient>
    <linearGradient id="goldText" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFE7A0"/><stop offset="1" stop-color="#FFC629"/>
    </linearGradient>
    <radialGradient id="disc" cx="0.35" cy="0.3" r="0.9">
      <stop offset="0" stop-color="#16348F"/><stop offset="1" stop-color="#040B2A"/>
    </radialGradient>
    <linearGradient id="beam" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/><stop offset="0.5" stop-color="#9FD3FF" stop-opacity="0.1"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="strip" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.09"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0.03"/>
    </linearGradient>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="18"/></filter>
    <filter id="soft2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <rect width="${W}" height="${H}" fill="url(#glow2)"/>
  ${STARS}
  <polygon points="560,0 760,0 380,${H} 180,${H}" fill="url(#beam)"/>
  <polygon points="820,0 900,0 520,${H} 440,${H}" fill="url(#beam)" opacity="0.7"/>
  <image x="${CX - 260}" y="${CY - 260}" width="520" height="520" opacity="0.06" xlink:href="${LOGO}" href="${LOGO}"/>

  <!-- brand -->
  <rect x="${PAD}" y="46" width="64" height="64" rx="16" fill="#2F8BFF" fill-opacity="0.45" filter="url(#soft2)"/>
  <image x="${PAD}" y="46" width="64" height="64" xlink:href="${ICON}" href="${ICON}"/>
  <image x="${PAD + 80}" y="63" width="${Math.round(30 * WORDMARK_RATIO)}" height="30" xlink:href="${WORDMARK}" href="${WORDMARK}"/>
  <rect x="${W - PAD - 196}" y="56" width="196" height="44" rx="22" fill="#FFC629" fill-opacity="0.12" stroke="#FFC629" stroke-opacity="0.7"/>
  <circle cx="${W - PAD - 170}" cy="78" r="6" fill="#FFC629"/>
  <circle cx="${W - PAD - 170}" cy="78" r="11" fill="#FFC629" fill-opacity="0.25"/>
  <text x="${W - PAD - 150}" y="85" font-family="${FONT}" font-weight="800" font-size="19" letter-spacing="2.4" fill="#FFD866">NOW HIRING</text>

  <!-- the job -->
  <text x="${PAD}" y="${titleTop - 16}" font-family="${FONT}" font-weight="700" font-size="19" letter-spacing="2.6" fill="#7CC7FF">${esc(wrap(eyebrow, 19, TITLE_W, 1)[0])}</text>
  ${lines.map((l, i) => `<text x="${PAD}" y="${titleTop + (i + 1) * lineH - Math.round(size * 0.2)}" font-family="${FONT}" font-weight="800" font-size="${size}" letter-spacing="-1.8" fill="#FFFFFF">${esc(l)}</text>`).join('\n  ')}
  ${employer ? `<rect x="${PAD}" y="${empY - 26}" width="6" height="34" rx="3" fill="url(#gold)"/>
  <text x="${PAD + 22}" y="${empY}" font-family="${FONT}" font-weight="600" font-size="30" fill="#FFFFFF" fill-opacity="0.88">${esc(wrap(employer, 30, TITLE_W - 22, 1)[0])}</text>` : ''}

  <!-- closing-date medallion -->
  <circle cx="${CX}" cy="${CY}" r="150" fill="#FFC629" fill-opacity="0.22" filter="url(#soft)"/>
  <circle cx="${CX}" cy="${CY}" r="142" fill="url(#gold)"/>
  <circle cx="${CX}" cy="${CY}" r="132" fill="url(#disc)"/>
  <circle cx="${CX}" cy="${CY}" r="118" fill="none" stroke="#FFC629" stroke-opacity="0.35" stroke-width="1.5" stroke-dasharray="2 7"/>
  ${
    hasDate
      ? `<text x="${CX}" y="${CY - 52}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="18" letter-spacing="3" fill="#7CC7FF">APPLY BY</text>
  <text x="${CX}" y="${CY + 46}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="112" letter-spacing="-4" fill="url(#goldText)">${dd}</text>
  <text x="${CX}" y="${CY + 86}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="22" letter-spacing="4" fill="#FFFFFF">${MONTHS[mm - 1]}</text>`
      : `<text x="${CX}" y="${CY - 8}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="40" fill="url(#goldText)">LIVE</text>
  <text x="${CX}" y="${CY + 30}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="20" letter-spacing="3" fill="#FFFFFF">TECH JOB</text>`
  }

  <!-- call to action -->
  <rect x="${PAD - 20}" y="${H - 132}" width="${W - PAD * 2 + 40}" height="92" rx="28" fill="url(#strip)" stroke="#FFFFFF" stroke-opacity="0.1"/>
  <rect x="${PAD}" y="${H - 116}" rx="30" width="392" height="60" fill="#FFC629" fill-opacity="0.35" filter="url(#soft2)"/>
  <rect x="${PAD}" y="${H - 116}" rx="30" width="392" height="60" fill="url(#gold)"/>
  <text x="${PAD + 196}" y="${H - 77}" text-anchor="middle" font-family="${FONT}" font-weight="800" font-size="24" fill="#081333">See how close you are →</text>
  <text x="${PAD + 424}" y="${H - 92}" font-family="${FONT}" font-weight="700" font-size="21" fill="#FFFFFF">Your CV vs this job, free</text>
  <text x="${PAD + 424}" y="${H - 64}" font-family="${FONT}" font-weight="500" font-size="19" fill="#FFFFFF" fill-opacity="0.62">What you have, what to learn, and a tailored CV to apply</text>
</svg>`;
}

async function jobCard(v) {
  const png = new Resvg(svg(v), {
    font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: FONT },
    fitTo: { mode: 'width', value: W },
  })
    .render()
    .asPng();
  return sharp(png).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
}

module.exports = { jobCard, svg, cleanTitle };
