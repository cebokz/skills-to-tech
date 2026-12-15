/**
 * The top of In progress: ONE thing to do next (owner 2026-12-05: "the
 * ultimate value page"). Calm, dark, one button.
 *
 *   UP NEXT                                    ⏱ 5 days left
 *   Make your ATS-ready CV
 *   Data Analyst · Acme
 *   [            ✦ Make my CV            ]
 *   ─────────────────────────────────────────
 *   2 courses left  ·  1 CV ready  ·  0 applied
 *
 *   <HuntHero jobs={sortedShortlist} onMove={(job, stage) => ...} />
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { jobStage } from '../../lib/job-stage';
import { haptic } from '../ui';
import { NightCard } from '../brand';
import { brand, font, colors } from '../../theme';

/** Whole days until a closing date: 0 = it closes today. The same count the Jobs tab shows. */
export const daysTo = (date) => Math.max(0, Math.floor((new Date(`${date}T23:59:59`).getTime() - Date.now()) / 86400000));

// how urgent a job's next step is - lower first
export function priority(j) {
  const t = jobStage(j.plan);
  const order = { cv: 0, apply: 1, learning: 2, loading: 3, done: 4 }[t.stage] ?? 3;
  return order * 1000 + Math.min(999, daysTo(j.closingDate));
}

const MOVE = {
  // no button while learning: the job card below has the one Upload proof button (owner 2026-12-06: two would confuse)
  learning: (t) => [t.total - t.done === 1 ? 'Finish your last course' : 'Finish your courses', null, null],
  cv: () => ['Make your ATS-ready CV', 'sparkles', 'Make my CV'],
  apply: () => ['Apply for this job', 'paper-plane-outline', 'Apply now'],
};

export default function HuntHero({ jobs, onMove }) {
  const stages = jobs.map((j) => ({ j, t: jobStage(j.plan) }));
  const toFinish = stages.reduce((s, { t }) => s + (t.stage === 'learning' ? t.total - t.done : 0), 0);
  const cvs = stages.filter(({ j }) => j.plan?.cvGeneratedAt).length;
  const applied = stages.filter(({ t }) => t.stage === 'done' && t.outcome !== 'not_applied').length;
  const next = stages.find(({ t }) => MOVE[t.stage]);
  const [what, icon, go] = next ? MOVE[next.t.stage](next.t) : [];
  const nextCourse =
    next?.t.stage === 'learning' ? (next.j.plan?.need || []).find((n) => !n.edge && n.status !== 'certified' && n.status !== 'have')?.name : null;
  const d = next ? daysTo(next.j.closingDate) : 0;
  const urgent = d <= 3;

  return (
    <NightCard style={styles.hero}>
      {next ? (
        <>
          <View style={styles.top}>
            <Text style={styles.eyebrow}>UP NEXT</Text>
            <View style={[styles.when, urgent && styles.whenUrgent]}>
              <Ionicons name="time-outline" size={14} color={urgent ? '#FDB022' : 'rgba(255,255,255,0.7)'} />
              <Text style={[styles.whenText, urgent && { color: '#FDB022' }]}>{d === 0 ? 'Closes today' : d === 1 ? '1 day left' : `${d} days left`}</Text>
            </View>
          </View>
          <Text style={styles.what}>{what}</Text>
          {next.t.stage === 'learning' ? (
            <Text style={styles.detail}>{`${next.t.done} of ${next.t.total} done${nextCourse ? ` · Next: ${nextCourse}` : ''}`}</Text>
          ) : null}
          <Text style={styles.job} numberOfLines={1}>{`${next.j.title} · ${next.j.employer}`}</Text>

          {go ? (
            <Pressable
              onPress={() => (haptic.tap(), onMove(next.j, next.t.stage))}
              style={({ pressed }) => [styles.go, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}
              accessibilityRole="button"
              accessibilityLabel={`${go}: ${what} for ${next.j.title}`}
            >
              <Ionicons name={icon} size={18} color={brand.ink} />
              <Text style={styles.goText}>{go}</Text>
            </Pressable>
          ) : (
            <Text style={styles.hint}>When you finish, upload your proof on the job card below.</Text>
          )}
        </>
      ) : (
        <View style={styles.allSet}>
          <Ionicons name="checkmark-circle" size={22} color="#32D583" />
          <Text style={styles.allSetText}>You have applied everywhere. Find more jobs on the Jobs tab.</Text>
        </View>
      )}

      <View style={styles.stats}>
        <Stat n={toFinish} label={toFinish === 1 ? 'course left' : 'courses left'} />
        <View style={styles.sep} />
        <Stat n={cvs} label={cvs === 1 ? 'CV ready' : 'CVs ready'} />
        <View style={styles.sep} />
        <Stat n={applied} label="applied" />
      </View>
    </NightCard>
  );
}

function Stat({ n, label }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statN}>{n}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { marginTop: 20 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.4, color: colors.accentOnDark },
  when: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  whenUrgent: { backgroundColor: 'rgba(253,176,34,0.14)' },
  whenText: { fontFamily: font.semibold, fontSize: 12, color: 'rgba(255,255,255,0.7)' },
  what: { fontFamily: font.extrabold, fontSize: 21, lineHeight: 26, letterSpacing: -0.8, color: '#fff', marginTop: 14 },
  detail: { fontFamily: font.semibold, fontSize: 14, color: colors.accentOnDark, marginTop: 4 },
  job: { fontFamily: font.medium, fontSize: 14, color: 'rgba(255,255,255,0.7)', marginTop: 6 },
  go: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
    backgroundColor: brand.gold,
    borderRadius: 12,
    paddingVertical: 16,
  },
  hint: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.6)', marginTop: 14 },
  goText: { fontFamily: font.bold, fontSize: 15, color: brand.ink },
  allSet: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  allSetText: { flex: 1, fontFamily: font.semibold, fontSize: 14, lineHeight: 20, color: '#fff' },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.16)',
  },
  stat: { flex: 1, alignItems: 'center' },
  sep: { width: StyleSheet.hairlineWidth, height: 28, backgroundColor: 'rgba(255,255,255,0.16)' },
  statN: { fontFamily: font.extrabold, fontSize: 17, lineHeight: 20, color: '#fff' },
  statLabel: { fontFamily: font.medium, fontSize: 12, color: 'rgba(255,255,255,0.6)', marginTop: 2 },
});
