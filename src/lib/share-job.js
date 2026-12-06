/**
 * Share a job to WhatsApp, SMS, email... (owner 2026-12-06: "I must also be
 * able to share a job by WhatsApp etc"). Uses the phone's own share sheet,
 * so every app the person has shows up - no extra permissions.
 *
 *   shareJob({ title, employer, location, closingDate, applyUrl, advertUrl })
 *
 * The link is our own page (/j/<id>): it opens the app, or sends people
 * without it to the App Store / Play Store.
 * Plain text with the link inside, so it reads the same in every app
 * (iOS would otherwise send the link twice in some apps).
 */
import { Share } from 'react-native';
import { haptic } from '../components/ui';

const API = (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, '');
const when = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long' }) : '');

export async function shareJob(job) {
  if (!job) return;
  haptic.tap();
  const place = [job.location?.city, job.location?.province].filter(Boolean).join(', ');
  // our link page: opens the app, or sends them to download it (server/share-routes.js)
  const link = job.vacancyId && API ? `${API}/j/${encodeURIComponent(job.vacancyId)}` : job.applyUrl || job.advertUrl || '';
  const message = [
    `${job.title}${job.employer ? ` at ${job.employer}` : ''}`,
    place,
    job.closingDate ? `Closes ${when(job.closingDate)}` : '',
    link ? `\nSee how close you are to this job: ${link}` : '',
    '\nFound on Skills to Tech',
  ]
    .filter(Boolean)
    .join('\n');
  try {
    await Share.share({ message, title: job.title }, { dialogTitle: 'Share this job', subject: `Job: ${job.title}` });
  } catch {
    // the person closed the share sheet - nothing to do
  }
}
