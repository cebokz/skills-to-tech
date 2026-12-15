/**
 * Incoming links (Expo Router "+native-intent").
 * A shared job link (skillstotech://opportunity/<id>) opens /job/<id>
 * (src/app/job/[id].js), which works signed in or not: signed-out people see
 * the public job and are asked to create a profile to act on it; signed-in
 * people go straight on to their own match view.
 * An invite link (skillstotech://invite/<code>) opens /invite/<code>
 * (src/app/invite/[code].js): "xyz has invited you to be their
 * accountability partner".
 * A "compete with me" link (skillstotech://leaderboard) opens the leaderboard;
 * a free certificate link (skillstotech://certs) opens Free certs as it is.
 * Must never throw (Expo Router rule).
 */
import { jobIdFromPath } from '../lib/shared-job-link';
import { inviteCodeFromPath } from '../lib/invite';

export function redirectSystemPath({ path }) {
  try {
    // a shared "compete with me" link (server share-pages.js) opens the leaderboard
    if (/^\/*leaderboard(?:[/?#]|$)/.test(String(path || ''))) return '/?page=leaderboard';
    const code = inviteCodeFromPath(path);
    if (code) return `/invite/${code}`;
    const id = jobIdFromPath(path);
    return id ? `/job/${id}` : path;
  } catch {
    return '/';
  }
}
