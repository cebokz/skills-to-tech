/**
 * The share poster, drawn on a fixed 1080 x 1920 canvas (owner 2026-12-15: "fix the social sharing image
 * renderer" - the old way screenshotted the on-screen poster, and on phones the background came out
 * zoomed ~3x: logo cut off, words over a face).
 *
 *   drawPoster(Skia, { background, fonts, badges }, p) -> Uint8Array (PNG, exactly 1080 x 1920)
 *     badges      { apple, google } SkImages of the official store badges - drawn under the button in place
 *                 of the site line (owner 2026-12-15: "say download on App Store and Play Store")
 *     background  SkImage of assets/brand/poster.jpg (1080 x 1920 - drawn 1:1, never cropped/stretched)
 *     fonts       { extrabold, bold, medium } SkTypeface (Plus Jakarta Sans, the brand font)
 *     p           { tag, title, sub, key, details[], cta, host }
 *                   key = the deadline ("Apply by 28 December"): important, NEVER dropped or cut
 *
 * Pure: no React, no files - the same input always gives the same picture. The phone calls it through
 * renderPoster.js; scratchpad tests run the SAME function on CanvasKit to export real PNGs.
 *
 * TWO LAYERS
 *   1 the permanent artwork, drawn untouched
 *   2 the words, in a glass panel inside the CONTENT ZONE only
 *
 * SAFE ZONES (pixels on the 1080 x 1920 artwork)
 *   top      0 - 250     logo + "BUILD ON WHAT YOU KNOW"           never drawn on
 *   image    250 - 1040  the two people (faces ~210 - 580)          never drawn on
 *   CONTENT  1050 - 1545 the empty dark space - the panel lives here
 *   bottom   1555 - 1920 LEARN | UPSKILL | GROW | THRIVE + tagline  never drawn on
 *
 * TEXT FITTING (never silently cut the important words)
 *   - the title wraps (max 3 lines) and steps down from 84 px to 52 px
 *   - the deadline and the details share ONE facts line ("Apply by 28 Dec · 1-2 years experience")
 *   - if it still doesn't fit, in this order: spacing tightens; details drop from the END (the deadline
 *     never does); the employer line shortens to 1 line (the only text that may end in "..."); the
 *     site line goes last - the title, the deadline and the call to action always stay whole.
 */
export const SIZE = { width: 1080, height: 1920 };
export const ZONE = { top: 1045, bottom: 1553, left: 64, right: 1016 };
const PAD_X = 48;
const TITLE = { max: 84, min: 50, step: 2, lines: 3 };
const CENTER = 2; // Skia TextAlign.Center (kept as a number: this file imports nothing)

export function drawPoster(Skia, { background, fonts, badges }, p) {
  const provider = Skia.TypefaceFontProvider.Make();
  provider.registerFont(fonts.extrabold, 'PJ-ExtraBold');
  provider.registerFont(fonts.bold, 'PJ-Bold');
  provider.registerFont(fonts.medium, 'PJ-Medium');
  const width = ZONE.right - ZONE.left - PAD_X * 2;

  /** one centred block of text, laid out to the panel's width */
  const block = (text, { family, size, color, spacing = 0, height = 1.15 }) => {
    const b = Skia.ParagraphBuilder.Make({ textAlign: CENTER }, provider);
    b.pushStyle({ color: Skia.Color(color), fontFamilies: [family], fontSize: size, letterSpacing: spacing, heightMultiplier: height });
    b.addText(String(text));
    const para = b.build();
    para.layout(width);
    return { para, h: para.getHeight(), lines: para.getLineMetrics().length };
  };

  const title = (size) => block(p.title || '', { family: 'PJ-ExtraBold', size, color: '#FFFFFF', spacing: -size * 0.02, height: 1.06 });
  const tag = p.tag ? block(String(p.tag).toUpperCase(), { family: 'PJ-ExtraBold', size: 28, color: '#35C8FF', spacing: 5 }) : null;
  // secondary text that may shorten: laid out with maxLines + an ellipsis
  const short = (text, style, lines) => {
    const b = Skia.ParagraphBuilder.Make({ textAlign: CENTER, maxLines: lines, ellipsis: '…' }, provider);
    b.pushStyle({ color: Skia.Color(style.color), fontFamilies: [style.family], fontSize: style.size, heightMultiplier: style.height });
    b.addText(String(text));
    const para = b.build();
    para.layout(width);
    return { para, h: para.getHeight() };
  };
  const SUB = { family: 'PJ-Medium', size: 34, color: 'rgba(255,255,255,0.9)', height: 1.28 };
  const sub = (lines) => (p.sub ? short(p.sub, SUB, lines) : null);
  // the facts line: the deadline first (always), then as many details as fit
  const FACTS = { family: 'PJ-Bold', size: 31, color: '#FFFFFF', height: 1.28 };
  const facts = (n) => {
    const items = [p.key, ...(p.details || []).filter(Boolean).slice(0, n)].filter(Boolean);
    return items.length ? block(items.join('  ·  '), FACTS) : null;
  };
  const BADGE_H = 60;
  const stores = badges?.apple && badges?.google ? { kind: 'stores', h: BADGE_H } : null;
  const host = stores || (p.host ? block(p.host, { family: 'PJ-Bold', size: 26, color: 'rgba(255,255,255,0.7)', spacing: 1.5 }) : null);
  const cta = p.cta ? block(`${p.cta}  →`, { family: 'PJ-ExtraBold', size: 32, color: '#FFFFFF' }) : null;
  const CTA_H = 76;
  const nDetails = (p.details || []).filter(Boolean).length;

  // the ladder, most generous first; each rung tries every title size before giving something up
  const rungs = [];
  // spacing tightens BEFORE any detail is given up; the employer shortens before the site line goes
  for (let n = nDetails; n >= 0; n--) for (const space of [{ gap: 18, pad: 40 }, { gap: 10, pad: 26 }]) rungs.push({ ...space, n, subLines: 2, host: true });
  // the store badges are protected like the deadline: the title may go smaller (down to 44 px) before they
  // are ever given up; the plain site line (no badges) is the last thing to go
  rungs.push({ gap: 10, pad: 26, n: 0, subLines: 1, host: true }, { gap: 10, pad: 26, n: 0, subLines: 1, host: true, min: 44 });
  if (!stores) rungs.push({ gap: 10, pad: 26, n: 0, subLines: 1, host: false });

  const stack = (r, t) => [tag, t, sub(r.subLines), facts(r.n), cta && { kind: 'cta', h: CTA_H }, r.host && host].filter(Boolean);
  const heightOf = (parts, gap) => parts.reduce((sum, x) => sum + x.h, 0) + gap * (parts.length - 1);
  let chosen = null;
  for (const r of rungs) {
    const room = ZONE.bottom - ZONE.top - r.pad * 2;
    for (let size = TITLE.max; size >= (r.min || TITLE.min); size -= TITLE.step) {
      const t = title(size);
      if (t.lines > TITLE.lines) continue;
      const parts = stack(r, t);
      if (heightOf(parts, r.gap) <= room) {
        chosen = { r, parts };
        break;
      }
    }
    if (chosen) break;
  }
  // never silently: the smallest title with every line it needs (title may take a 4th line)
  if (!chosen) chosen = { r: rungs[rungs.length - 1], parts: stack(rungs[rungs.length - 1], title(44)) };
  const { r: plan, parts } = chosen;
  const PAD_Y = plan.pad;
  const GAP = plan.gap;
  const contentH = heightOf(parts, GAP);

  // the panel hugs its content, centred in the zone - never outside it
  const panelH = Math.min(contentH + PAD_Y * 2, ZONE.bottom - ZONE.top);
  const panelTop = ZONE.top + (ZONE.bottom - ZONE.top - panelH) / 2;

  const surface = Skia.Surface.MakeOffscreen?.(SIZE.width, SIZE.height) || Skia.Surface.Make(SIZE.width, SIZE.height);
  const canvas = surface.getCanvas();

  // LAYER 1 - the permanent artwork, 1:1
  canvas.drawImageRect(background, Skia.XYWHRect(0, 0, background.width(), background.height()), Skia.XYWHRect(0, 0, SIZE.width, SIZE.height), Skia.Paint());

  // LAYER 2 - the panel and the words
  const panel = Skia.RRectXY(Skia.XYWHRect(ZONE.left, panelTop, ZONE.right - ZONE.left, panelH), 36, 36);
  const fill = Skia.Paint();
  fill.setColor(Skia.Color('rgba(2,6,23,0.74)'));
  canvas.drawRRect(panel, fill);
  const edge = Skia.Paint();
  edge.setStyle(1); // stroke
  edge.setStrokeWidth(2);
  edge.setColor(Skia.Color('rgba(53,200,255,0.35)'));
  // the 2 px edge sits fully INSIDE the panel (a centred stroke would spill 1 px out of the zone)
  canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(ZONE.left + 1, panelTop + 1, ZONE.right - ZONE.left - 2, panelH - 2), 35, 35), edge);

  let y = panelTop + PAD_Y + (panelH - PAD_Y * 2 - contentH) / 2;
  const x = ZONE.left + PAD_X;
  for (const part of parts) {
    if (part.kind === 'cta') {
      const w = Math.min(cta.para.getLongestLine() + 96, width);
      const cx = SIZE.width / 2 - w / 2;
      const pill = Skia.Paint();
      pill.setShader(Skia.Shader.MakeLinearGradient(Skia.Point(cx, 0), Skia.Point(cx + w, 0), [Skia.Color('#00C6FF'), Skia.Color('#0084FC'), Skia.Color('#005BEB')], null, 0));
      canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(cx, y, w, CTA_H), CTA_H / 2, CTA_H / 2), pill);
      cta.para.paint(canvas, x, y + (CTA_H - cta.h) / 2);
    } else if (part.kind === 'stores') {
      // the two official badges, same height, side by side, centred (never stretched: width from their own ratio)
      const wOf = (img) => (img.width() * BADGE_H) / img.height();
      const between = 18;
      let bx = SIZE.width / 2 - (wOf(badges.apple) + between + wOf(badges.google)) / 2;
      for (const img of [badges.apple, badges.google]) {
        const paint = Skia.Paint();
        paint.setAntiAlias(true);
        const from = Skia.XYWHRect(0, 0, img.width(), img.height());
        const to = Skia.XYWHRect(bx, y, wOf(img), BADGE_H);
        // smooth (cubic) scaling where available, so the badge text stays crisp
        if (canvas.drawImageRectOptions) canvas.drawImageRectOptions(img, from, to, 1, 1, paint);
        else canvas.drawImageRect(img, from, to, paint);
        bx += wOf(img) + between;
      }
    } else {
      part.para.paint(canvas, x, y);
    }
    y += part.h + GAP;
  }

  surface.flush();
  const snap = surface.makeImageSnapshot();
  const image = snap.makeNonTextureImage ? snap.makeNonTextureImage() : snap;
  return image.encodeToBytes(); // PNG
}
