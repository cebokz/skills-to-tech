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
import { sharePoster } from '../components/PosterShare';

// Short, branded share address (Firebase Hosting site -> the same /j pages),
// so the Google server address never shows in a shared message.
const SHARE = (process.env.EXPO_PUBLIC_SHARE_URL || process.env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, '');
const when = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long' }) : '');

/** "2+ years experience" from the job's requirements, when the advert says so. */
function experienceOf(job) {
  const years = (job.lines || job.requirements || []).map((l) => Number(l.years)).filter((n) => n > 0);
  return years.length ? `${Math.max(...years)}+ years experience` : '';
}

export function shareJob(job) {
  if (!job) return;
  const place = [job.location?.city, job.location?.province].filter(Boolean).join(', ');
  // our link page: opens the app, or sends them to download it (server/share-routes.js)
  const link = job.vacancyId && SHARE ? `${SHARE}/j/${encodeURIComponent(job.vacancyId)}` : '';
  // Short, scannable, link LAST: WhatsApp / LinkedIn turn it into the big
  // branded preview card (server/share-card.js) under the text.
  const message = [
    `🚀 Tech job: ${job.title}`,
    [job.employer && `🏢 ${job.employer}`, place && `📍 ${place}`].filter(Boolean).join('  ·  '),
    job.closingDate ? `⏳ Closes ${when(job.closingDate)}` : '',
    link ? `\n👉 Tap to see the job and how close you are:\n${link}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  // the brand poster with this job's words: share the picture (Status...) or the link (components/PosterShare)
  sharePoster({
    tag: ['Tech job', job.location?.city].filter(Boolean).join(' · '),
    title: job.title,
    sub: job.employer || '',
    // the deadline is protected on the poster (never dropped); details give way first if space runs out
    key: job.closingDate ? `Apply by ${when(job.closingDate)}` : '',
    details: [experienceOf(job), job.employmentType, { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On site', 'on-site': 'On site' }[String(job.workMode || '').toLowerCase()]].filter(Boolean),
    cta: 'See how close you are',
    message,
    subject: `Job: ${job.title}`,
  });
}
