/**
 * Skills to Tech design tokens.
 * Colours are sampled from the logo; type is Plus Jakarta Sans (a geometric
 * sans close to the logo's lettering), loaded in src/app/_layout.js.
 */
export const brand = {
  sky: '#0084FC', // top half of the arrow
  blue: '#005BEB', // "to" in the wordmark
  deep: '#003AD3', // bottom half of the arrow
  ink: '#0B0B0F', // wordmark black
  night: '#020617', // intro background
  gold: '#FFC629', // the one warm highlight, on dark cards only
};

export const colors = {
  bg: '#FFFFFF',
  canvas: '#E6E9ED', // behind a page before its smoke is drawn (components/glass)
  ink: '#171A20', // graphite
  card: '#FFFFFF',
  field: '#F3F4F6',
  border: '#E0E3E8', // barely there: space does the separating
  text: '#171A20', // graphite
  muted: '#5A616D',
  faint: '#868D99',
  primary: brand.blue,
  primarySoft: '#E8ECF2',
  onPrimary: '#FFFFFF',
  error: '#E5484D',
  errorSoft: '#FFF0F0',
  success: '#12A150',
  successSoft: '#E9F9EF',
  // the accent: the sky blue of the splash's comet and the top of the arrow.
  // For small highlights only - eyebrows, "you are here", the active tab, the
  // dark cards' labels. Buttons stay brand blue.
  accent: brand.sky,
  accentSoft: '#E6F3FF',
  accentOnDark: '#4DB2FF', // the same sky, lifted to read on the night/ink cards
};

/** The dark highlight cards (components/brand NightCard). */
export const night = {
  colors: ['#0A2A8F', '#061648', brand.night],
  start: { x: 1, y: 0 },
  end: { x: 0, y: 1 },
};

/** Diagonal brand gradient used by buttons, hero and the journey card. */
export const gradient = {
  colors: [brand.sky, brand.blue, brand.deep],
  start: { x: 0, y: 0 },
  end: { x: 1, y: 1 },
};

/** The page light: pearl falling into smoke (components/glass Smoke). topClear = top, see-through. */
export const smoke = { top: '#F7F8FA', topClear: 'rgba(247,248,250,0)', mid: '#DCE0E6', base: '#C3C9D2', baseClear: 'rgba(195,201,210,0)' };

/** The brand's full weights: the splash and the CV document (which must match the printed CV). */
export const brandFont = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
};

/**
 * The app's voice is quieter (owner 2026-12-14: futuristic minimalism): nothing is heavier than
 * semibold, so bold and extrabold mean semibold here. `light` is for the big numbers.
 */
export const font = { ...brandFont, light: 'PlusJakartaSans_300Light', bold: brandFont.semibold, extrabold: brandFont.semibold };

/**
 * No floating. Surfaces are flat with a crisp border (owner 2026-12-14: "premium and stable, not a
 * cloudy toy"). The names stay so every screen follows from here; give one a value to lift it again.
 */
const flat = { shadowOpacity: 0, elevation: 0 };
export const shadow = { card: flat, night: flat, glow: flat };

/**
 * Type scale (owner 2026-12-05: "typography, icon sizing and spacing - make
 * sure the UI is perfectly aligned"). Every fontSize in the app is one of
 * these; lineHeight ~1.35x for reading text.
 *   11 eyebrow / tag (caps)   12 caption   13 footnote   14 secondary
 *   15 body                   16 callout   17 headline   18 card title
 *   20 title 3   22 title 2   24 / 28 section + stat numbers   30 page title
 *   40 / 52 countdown display numbers
 */
export const type = {
  tag: 11,
  caption: 12,
  footnote: 13,
  secondary: 14,
  body: 15,
  callout: 16,
  headline: 17,
  cardTitle: 18,
  title3: 20,
  title2: 22,
  stat: 24,
  big: 28,
  page: 30,
  display: 40,
  hero: 52,
};

/** Icon sizes: inline with small text, in buttons, in rows, nav arrows, feature. */
export const icon = { tiny: 12, small: 14, inline: 16, button: 18, row: 20, nav: 24, feature: 28 };

/** Corners: a card, a button or field, a small chip. Firm, not bubbly. */
export const radius = { card: 16, control: 12, chip: 8 };

/** Spacing on a 4-pt grid. page = the left/right edge of every screen. */
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32, page: 16 };
