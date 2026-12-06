/**
 * Proof links (GitHub, portfolio, a course page...) the user adds to a
 * certificate - they are printed on the tailored CV for that job, so only
 * plain, safe web links are allowed. Same rules as server/safe-link.js
 * (the server checks again - this is for instant feedback).
 *
 *   checkLink(text) -> { url, label } or { error }
 * Rules: https only; a real domain (no IP address, localhost or internal
 * name); no user:password@; no link shorteners (they hide where they go);
 * at most 200 characters. "github.com/me" is fine - https:// is added.
 */
export const SHORTENERS = [
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'cutt.ly',
  'rebrand.ly',
  'shorturl.at',
  'tiny.cc',
  'rb.gy',
  's.id',
  'lnkd.in',
];
const LABELS = {
  'github.com': 'GitHub',
  'gitlab.com': 'GitLab',
  'linkedin.com': 'LinkedIn',
  'kaggle.com': 'Kaggle',
  'credly.com': 'Credly',
  'coursera.org': 'Coursera',
  'udemy.com': 'Udemy',
  'freecodecamp.org': 'freeCodeCamp',
  'learn.microsoft.com': 'Microsoft Learn',
  'vercel.app': 'Website',
  'netlify.app': 'Website',
  'github.io': 'Website',
};
const MAX = 200;

export function checkLink(text) {
  let raw = String(text || '').trim();
  if (!raw) return { error: 'Please type a link.' };
  if (raw.length > MAX) return { error: 'This link is too long.' };
  if (/^(javascript|data|file|vbscript|intent|content):/i.test(raw)) return { error: 'Only normal web links (https://) are allowed.' };
  if (/^http:\/\//i.test(raw)) return { error: 'Please use a secure link that starts with https://' };
  if (!/^https:\/\//i.test(raw)) raw = `https://${raw}`;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return { error: 'This does not look like a web link.' };
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (u.username || u.password) return { error: 'Links with a password in them are not allowed.' };
  if (!host.includes('.') || /^[\d.]+$/.test(host) || host.includes(':') || /(^|\.)(localhost|local|internal|lan|home|corp)$/.test(host))
    return { error: 'Please use a public website link.' };
  if (SHORTENERS.includes(host)) return { error: 'Short links hide where they go. Please paste the full link.' };
  if (u.port && u.port !== '443') return { error: 'Please use a normal website link.' };
  const label = LABELS[host] || Object.entries(LABELS).find(([d]) => host.endsWith(`.${d}`))?.[1] || host;
  return { url: u.toString().replace(/\/$/, ''), label };
}

export const MAX_LINKS = 3;
