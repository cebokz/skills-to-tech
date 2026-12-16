/**
 * TWO SEPARATE CODES, ON PURPOSE (owner 2026-12-16: "keep it as 2 separate codes - they are similar
 * but different, and so be it"):
 *   iPhone   renderPoster.ios.js  (this file) draws it ON THE PHONE with Skia (drawPoster.js), store badges at the bottom
 *   Android  renderPoster.js      downloads it FROM THE SERVER, website line at the bottom
 * Skia is kept out of Android (react-native.config.js + package.json expo.autolinking.android.exclude):
 * its native code pushed the Android build past the EAS 45-minute limit three times.
 *
 * The iPhone side of the share poster: loads the permanent artwork and the brand fonts ONCE, draws the
 * poster with drawPoster (a fixed 1080 x 1920 canvas, @shopify/react-native-skia - in Expo Go) and
 * saves it as a PNG in the cache. The preview, "Share the poster" and saving all use THIS file, so what
 * you see is exactly what is sent (owner 2026-12-15: "fix the social sharing image renderer").
 *
 *   const uri = await renderPoster({ tag, title, sub, key, details, cta, host })
 */
import { Skia, loadData } from '@shopify/react-native-skia';
import { File, Paths } from 'expo-file-system';
import { drawPoster } from './drawPoster';

const POSTER = require('../../../assets/brand/poster.jpg');
const BADGES = { apple: require('../../../assets/brand/badge-app-store.png'), google: require('../../../assets/brand/badge-google-play.png') };
const FONTS = {
  extrabold: require('@expo-google-fonts/plus-jakarta-sans/800ExtraBold/PlusJakartaSans_800ExtraBold.ttf'),
  bold: require('@expo-google-fonts/plus-jakarta-sans/700Bold/PlusJakartaSans_700Bold.ttf'),
  medium: require('@expo-google-fonts/plus-jakarta-sans/500Medium/PlusJakartaSans_500Medium.ttf'),
};

let assets = null; // { background, fonts } - loaded on first use, then kept
async function load() {
  if (assets) return assets;
  const face = (m) => loadData(m, (d) => Skia.Typeface.MakeFreeTypeFaceFromData(d));
  const img = (m) => loadData(m, (d) => Skia.Image.MakeImageFromEncoded(d));
  const [background, extrabold, bold, medium, apple, google] = await Promise.all([img(POSTER), face(FONTS.extrabold), face(FONTS.bold), face(FONTS.medium), img(BADGES.apple), img(BADGES.google)]);
  if (!background || !extrabold || !bold || !medium) throw new Error('The poster could not be made just now.');
  // no badges (should not happen) -> the poster falls back to the site line
  assets = { background, fonts: { extrabold, bold, medium }, badges: apple && google ? { apple, google } : null };
  return assets;
}

export async function renderPoster(p) {
  const png = drawPoster(Skia, await load(), p);
  const file = new File(Paths.cache, `skillstotech-poster-${Date.now()}.png`);
  file.create({ overwrite: true });
  await file.write(png);
  return file.uri;
}
