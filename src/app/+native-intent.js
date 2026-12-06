/**
 * Incoming links (Expo Router "+native-intent").
 * A shared job link (skillstotech://opportunity/<id>) is parked and the app
 * starts at home; (app)/_layout.js opens the job once the person is signed
 * in - so it also works for someone who must sign up first.
 * Must never throw (Expo Router rule).
 */
import { jobIdFromPath, setSharedJob } from '../lib/shared-job-link';

export function redirectSystemPath({ path }) {
  try {
    const id = jobIdFromPath(path);
    if (id) {
      setSharedJob(id);
      return '/';
    }
    return path;
  } catch {
    return '/';
  }
}
