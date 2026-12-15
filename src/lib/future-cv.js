/**
 * The courses someone is working on, and the CV they will have when they finish
 * (owner 2026-12-15: "the moment a user adds a course it must show them what
 * their CV would look like when they have finished - locked - and the first
 * thing we show them is a preview of that CV").
 *
 *   const working = useWorkingOn();   // [{ key, name, course, provider, url, by?, vacancyId?, job?,
 *                                     //    employer?, met?, total?, daysLeft?, hours? }]
 *   showFutureCv(name)                // open the locked future CV (after "Add course")
 *
 * "Working on" = a course on a job on In progress (no accepted certificate yet)
 * or a goal skill, whose skill isn't on the baseline yet. "Edge" extras are
 * left out: they don't change the job match. Soonest deadline first.
 */
import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { useCv, viewSkills } from './cv-context';

// same key as the server (engine/baseline slug), so a course and a skill can be matched
export const keyOf = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[‘’“”"'`]/g, '')
    .replace(/[^a-z0-9+#%.]+/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60);

export const showFutureCv = (just) => router.push({ pathname: '/future-cv', params: just ? { just } : {} });

export function useWorkingOn() {
  const { baseline, shortlist, chasing } = useCv();
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  return useMemo(() => {
    const have = new Set(viewSkills(baseline).established.map((s) => keyOf(s.displayName)));
    const out = new Map();
    for (const j of shortlist || [])
      for (const n of j.plan?.need || []) {
        const key = n.key || keyOf(n.name);
        if (n.edge || !(n.status === 'needed' || n.status === 'rejected') || have.has(key) || out.has(key)) continue;
        const r = (n.resources || [])[0];
        out.set(key, {
          key,
          name: n.name,
          course: r?.title || `${n.name} course`,
          provider: r?.provider || '',
          url: r?.url || '',
          vacancyId: j.vacancyId,
          job: j.plan.job?.title || j.title,
          employer: j.plan.job?.employer || j.employer,
          met: j.plan.ats?.met,
          total: j.plan.ats?.total,
          daysLeft: j.plan.daysLeft,
          by: j.plan.job?.learningDeadline || null,
          hours: n.hours,
        });
      }
    for (const c of chasing || []) {
      const key = keyOf(c.name);
      if (have.has(key) || out.has(key)) continue;
      out.set(key, {
        key,
        name: c.name,
        course: `${c.name} course`,
        provider: '',
        url: '',
        vacancyId: c.vacancyId,
        by: c.dueDate || null,
        daysLeft: c.dueDate ? Math.max(0, Math.ceil((new Date(`${c.dueDate}T23:59:59`) - new Date(`${today}T00:00:00`)) / 86400000) - 1) : null,
      });
    }
    return [...out.values()].sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));
  }, [baseline, shortlist, chasing, today]);
}
