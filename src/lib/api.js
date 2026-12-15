/**
 * Tiny client for the server (see server/index.js and server/cv.js).
 * Throws an Error whose message is safe to show to the user.
 *
 *   api(path, { method, body, token, timeout })
 *     body: a plain object (sent as JSON), FormData, or raw bytes (Uint8Array/ArrayBuffer)
 *     headers: extra request headers
 *     nextBuild: this route isn't deployed yet (see config.js apiBaseUrl)
 *     timeout: ms, default 20s (CV reading passes a longer one)
 */
import { apiBaseUrl } from '../config';

export async function api(path, { method = 'POST', body, token, timeout = 20000, headers: extra = {}, nextBuild = false } = {}) {
  const base = apiBaseUrl({ nextBuild });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const isRaw = body instanceof ArrayBuffer || ArrayBuffer.isView(body);
  let res;
  try {
    res = await fetch(`${base}${path}`, {
      method,
      cache: 'no-store', // always fresh: this is live, per-user data
      headers: {
        'Cache-Control': 'no-cache',
        ...(isForm || isRaw ? {} : { 'Content-Type': 'application/json' }),
        ...extra,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? (isForm || isRaw ? body : JSON.stringify(body)) : undefined,
      signal: controller.signal,
    });
  } catch (e) {
    // In development, say exactly which address failed so it can be fixed.
    if (__DEV__) console.warn(`[api] ${method} ${path} failed to send:`, e?.message || e);
    const where = __DEV__ ? ` (${base}${path}: ${e?.name === 'AbortError' ? 'timed out' : e?.message || 'failed'})` : '';
    throw new Error(`Could not reach the server. Check your internet and try again.${where}`);
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (__DEV__) console.warn(`[api] ${method} ${path} -> ${res.status}:`, data.error || '(no message)');
    throw new Error(data.error || 'Something went wrong. Please try again.');
  }
  if (method === 'GET' && Object.keys(data).length === 0) {
    // An empty answer would leave screens waiting forever - treat it as an error instead.
    throw new Error('The server sent an empty reply. Please try again.');
  }
  return data;
}

/**
 * Holds the sign-up password in memory only while the user types the code,
 * so it is never put in a URL, saved to disk, or kept on the server.
 */
// sign-up in progress: details (step 1), Terms choices (step 2), used by /verify (step 3)
export const pendingSignup = { email: '', password: '', details: null, agreeTerms: false, shareWithEmployers: false };
