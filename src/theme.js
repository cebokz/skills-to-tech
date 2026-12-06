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
};

export const colors = {
  bg: '#FFFFFF',
  canvas: '#F6F8FC', // soft page background behind cards
  card: '#FFFFFF',
  field: '#F4F7FC',
  border: '#E3E8F2',
  text: brand.ink,
  muted: '#667085',
  faint: '#98A2B3',
  primary: brand.blue,
  primarySoft: '#EAF2FF',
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

/** Diagonal brand gradient used by buttons, hero and the journey card. */
export const gradient = {
  colors: [brand.sky, brand.blue, brand.deep],
  start: { x: 0, y: 0 },
  end: { x: 1, y: 1 },
};

export const font = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
};

/** Soft, blue-tinted elevation for cards and the primary button. */
export const shadow = {
  card: {
    shadowColor: '#0B1B4D',
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 3,
  },
  glow: {
    shadowColor: brand.blue,
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
};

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

/** Spacing on a 4-pt grid. page = the left/right edge of every screen. */
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, xxxl: 32, page: 20 };
