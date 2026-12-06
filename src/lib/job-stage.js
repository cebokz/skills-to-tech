/**
 * Where a job on In progress is - one definition shared by the In progress
 * card (components/progress/JobSection) and the job card on Jobs
 * (components/opportunity/OpportunityCard), so both show the same tracker.
 *
 *   const t = jobStage(plan)   plan: plan-routes view (shortlist entry .plan)
 *   t.stage   'loading' | 'learning' | 'cv' | 'apply' | 'done'
 *   t.step    0 courses · 1 CV · 2 apply · 3 result  (the current step)
 *   t.label   short status text, e.g. "Learning · 2 of 3 done", "Interview"
 *   t.bg/t.fg pill colours
 *   t.done / t.total   courses done / added
 */
import { colors } from '../theme';

export const OUTCOME_LABEL = {
  applied: 'Applied · waiting to hear',
  interview: 'Interview',
  offer: 'Got the job',
  rejected: 'Not successful',
  not_applied: 'Did not apply',
};

export const TRACK = ['Courses', 'CV', 'Apply', 'Result'];

const GREEN = { bg: colors.successSoft, fg: '#067647' };

export function jobStage(plan) {
  if (!plan) return { stage: 'loading', step: 0, label: 'Loading...', bg: colors.field, fg: colors.muted, done: 0, total: 0 };
  const need = (plan.need || []).filter((n) => !n.edge); // edge courses are extra, not counted
  const done = need.filter((n) => n.status === 'certified' || n.status === 'have').length;
  const total = need.length;
  const outcome = plan.feedback?.outcome;
  if (!plan.allDone)
    return { stage: 'learning', step: 0, label: `Learning · ${done} of ${total} done`, bg: colors.primarySoft, fg: colors.primary, done, total };
  if (!plan.cvGeneratedAt) return { stage: 'cv', step: 1, label: 'Courses done · make your CV', ...GREEN, done, total };
  if (!plan.feedback) return { stage: 'apply', step: 2, label: 'Ready to apply', ...GREEN, done, total };
  const tone = outcome === 'rejected' ? { bg: colors.errorSoft, fg: colors.error } : outcome === 'not_applied' ? { bg: colors.field, fg: colors.muted } : GREEN;
  return { stage: 'done', step: 3, label: OUTCOME_LABEL[outcome] || 'Applied', ...tone, done, total, outcome };
}
