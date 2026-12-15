/**
 * Preview features: switched on in development builds only (Expo Go / `expo start`),
 * so they can be tested without affecting the store apps (owner 2026-12-13).
 *   - Jobs posted by recruiters on the web dashboard (Jobs tab, components/opportunity/RecruiterJobs)
 *   - Competitions shown as "Coming soon" instead of the live leaderboard
 * The server only returns recruiter jobs to requests that carry PREVIEW_HEADERS.
 */
// Owner 2026-12-15 (store release 1.1.0): "Yes, all of it" - the store app shows exactly what was
// reviewed in Expo Go (calm Jobs, job path, calm In progress and proof, recruiter jobs). On for everyone.
export const PREVIEW = true;
export const PREVIEW_HEADERS = PREVIEW ? { 'x-s2t-preview': '1' } : {};
