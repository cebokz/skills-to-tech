/**
 * "Your plan for this job" - the shortlist layer again, now showing progress
 * (owner spec 2026-12-05). Shown at the top of the job page for a job that is
 * on In progress.
 *
 *   <PlanLayer plan={plan} />     plan: plan-routes view (via GET /goal)
 *
 *   "You have 20 days to get SQL and Python."
 *   ✓ green  You have this        - from your CV
 *   ✓ green  Done                 - proof accepted, on your CV
 *   ⏳ amber  Working on it        - course added, counting down
 *   ○ grey   Not added            - you didn't add a course for it
 * Same boxes and colours as the Shortlist panel, so it reads as the same list.
 */
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, font } from '../../theme';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (names) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export function planHeadline(plan) {
  const open = (plan?.need || []).filter((n) => !n.edge && n.status !== 'certified' && n.status !== 'have').map((n) => n.name);
  if (!open.length) return 'All done. Your CV is ready for this job.';
  return `You have ${plural(plan.daysLeft ?? 0, 'day', 'days')} to get ${list(open)}.`;
}

function Row({ kind, title, sub }) {
  const box =
    kind === 'done' ? (
      <View style={[styles.box, styles.boxOn]}>
        <Ionicons name="checkmark" size={16} color="#fff" />
      </View>
    ) : kind === 'working' ? (
      <View style={[styles.box, styles.boxPending]}>
        <Ionicons name="time" size={14} color="#B54708" />
      </View>
    ) : (
      <View style={styles.box} />
    );
  return (
    <View style={styles.row}>
      {box}
      <View style={{ flex: 1 }}>
        <Text style={[styles.name, kind === 'off' && { color: colors.muted }]}>{title}</Text>
        <Text style={[styles.sub, kind === 'working' && { color: '#B54708' }]}>{sub}</Text>
      </View>
    </View>
  );
}

export default function PlanLayer({ plan }) {
  if (!plan) return null;
  const days = plural(plan.daysLeft ?? 0, 'day', 'days');
  return (
    <View>
      <Text style={styles.headline}>{planHeadline(plan)}</Text>
      <View style={styles.list}>
        {plan.have.map((h, i) => (
          <Row key={`h${i}`} kind="done" title={h.requirement} sub="You have this" />
        ))}
        {plan.need.map((n) => {
          const done = n.status === 'certified' || n.status === 'have';
          return (
            <Row
              key={n.key}
              kind={done ? 'done' : 'working'}
              title={n.edge ? `${n.name} (extra)` : n.name}
              sub={
                done
                  ? n.status === 'certified'
                    ? 'Done · proof accepted, on your CV'
                    : 'Done · in your skills'
                  : n.status === 'rejected'
                    ? `Working on it · proof not accepted yet · ${days} left`
                    : `Working on it · ${days} left`
              }
            />
          );
        })}
        {(plan.skipped || []).map((name) => (
          <Row key={`s${name}`} kind="off" title={name} sub="Not added" />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headline: { fontFamily: font.extrabold, fontSize: 18, lineHeight: 24, color: colors.text, marginBottom: 14 },
  list: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: '#C8D0DC', alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.success, borderColor: colors.success },
  boxPending: { backgroundColor: '#FFF6E8', borderColor: '#F79009' },
  name: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: colors.text },
  sub: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 1 },
});
