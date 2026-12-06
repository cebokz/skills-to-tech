/**
 * Helpers for skills being chased (Goal tab -> shown on Baseline).
 * The progress bar is TIME: how much of the period from "started chasing"
 * to the closing date has passed. If the closing date passes without
 * "Completed course", the server drops the skill as if it never happened.
 */
const DAY = 86400000;

/** End of the closing day (local), as a timestamp. */
const endOf = (yyyyMmDd) => {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  return new Date(y, m - 1, d, 23, 59, 59).getTime();
};

export function dueInfo(item, now = Date.now()) {
  const end = endOf(item.dueDate);
  const start = item.startedAt || now;
  const pct = Math.max(0, Math.min(1, (now - start) / Math.max(end - start, 1)));
  const daysLeft = Math.max(0, Math.ceil((end - now) / DAY) - 1);
  const date = new Date(end).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const left = daysLeft === 0 ? 'Closes today' : daysLeft === 1 ? '1 day left' : `${daysLeft} days left`;
  return { pct, daysLeft, date, left, urgent: daysLeft <= 3 };
}

/** 'YYYY-MM-DD' for a Date (local). */
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const addDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d;
};
