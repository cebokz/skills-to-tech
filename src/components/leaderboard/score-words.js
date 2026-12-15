/**
 * What an accepted upload did on the leaderboard, in plain words - from the server's
 * { points, why, from } (server/leaderboard-routes.js pointsFor). Owner 2026-12-15: only
 * certificates completed during the competition count; older ones go on the CV with 0 points.
 */
const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long' });

export function scoreWords(score) {
  if (!score) return '';
  if (score.points > 0) return `+${score.points} points on the leaderboard.`;
  if (score.why === 'too_old') return `It was completed before the competition started${score.from ? ` on ${day(score.from)}` : ''}, so it doesn't score. Only new ones count.`;
  if (score.why === 'closed') return `The competition closed${score.to ? ` on ${day(score.to)}` : ''}, so it doesn't score. It's still on your CV.`;
  if (score.why === 'no_date') return "We couldn't see a completion date on it, so it doesn't score.";
  return '';
}
