/**
 * TWO SEPARATE CODES, ON PURPOSE (owner 2026-12-16: "keep it as 2 separate codes - they are similar
 * but different, and so be it"):
 *   iPhone   renderPoster.ios.js  draws it ON THE PHONE with Skia (drawPoster.js), store badges at the bottom
 *   Android  renderPoster.js      (this file) downloads it FROM THE SERVER, website line at the bottom
 * Skia is kept out of Android (react-native.config.js + package.json expo.autolinking.android.exclude):
 * its native code pushed the Android build past the EAS 45-minute limit three times.
 *
 * The phone side of the share poster (Android, and anything not iPhone). The poster is drawn by OUR SERVER (server/share-poster.js, the
 * same brand poster the link previews use) and downloaded here as a 1080 x 1920 JPEG; the preview,
 * "Share the poster" and saving all use THIS file, so what you see is exactly what is sent.
 *
 * Why the server (owner 2026-12-16, store release 1.1.0): drawing it on the phone needed Skia, whose
 * native code made the Android store build too big for the build machines. The server draws the words
 * only from its own data (job, free certificate, first name), so a poster can't be faked.
 *
 *   const uri = await renderPoster({ message })   // the share link is the last link in `message`
 *
 * Link -> picture (server/share-routes.js, server/share-pages.js; ?size=tall = a whole phone screen):
 *   /j/:id              -> /j/:id/image?size=tall
 *   /p/cert/:id         -> /p/cert/:id/image?size=tall
 *   /p/certs            -> /p/certs/image?size=tall
 *   /p/compete?n=Name   -> /p/compete/image?n=Name&size=tall
 */
import { File, Paths } from 'expo-file-system';

const linkIn = (m) => (String(m || '').match(/https?:\/\/\S+/g) || []).pop() || '';

/** The tall poster picture for a share link, or '' if the link isn't one of ours. */
export function posterUrlFor(link) {
  let u;
  try {
    u = new URL(link);
  } catch {
    return '';
  }
  const path = u.pathname.replace(/\/+$/, '');
  if (!/^\/(j\/[^/]+|p\/cert\/[^/]+|p\/certs|p\/compete)$/.test(path)) return '';
  const q = new URLSearchParams();
  const n = u.searchParams.get('n');
  if (path === '/p/compete' && n) q.set('n', n);
  q.set('size', 'tall');
  return `${u.origin}${path}/image?${q.toString()}`;
}

export async function renderPoster(p) {
  const url = posterUrlFor(linkIn(p?.message));
  if (!url) throw new Error('The poster could not be made just now.');
  const file = new File(Paths.cache, `skillstotech-poster-${Date.now()}.jpg`);
  const got = await File.downloadFileAsync(url, file);
  if (!got?.exists || !got.size) throw new Error('The poster could not be made just now. Check your internet and try again.');
  return got.uri;
}
