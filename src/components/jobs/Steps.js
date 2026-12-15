/**
 * The numbered steps used by "Your path to this job" (app/(app)/path/[id].js) and a job on
 * In progress (app/(app)/my-job/[id].js): done (green tick), now (brand blue, open), later (grey).
 * One big button per step (BigButton).
 */
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlueFill } from '../brand';
import { colors, font, radius, shadow } from '../../theme';

export /** One numbered step: done (green tick), current (blue, open) or later (grey, tap to peek). */
function Step({ n, title, sub, state, open, onToggle, children }) {
  const done = state === 'done';
  const now = state === 'now';
  return (
    <View style={[styles.step, now && [styles.stepNow, shadow.card]]}>
      <Pressable onPress={onToggle} style={styles.stepHead} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={[styles.num, done && styles.numDone, now && styles.numNow]}>
          {now ? <BlueFill /> : null}
          {done ? <Ionicons name="checkmark" size={16} color="#fff" /> : <Text style={[styles.numText, now && { color: '#fff' }]}>{n}</Text>}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.stepTitle, state === 'later' && { color: colors.muted }]}>{title}</Text>
          {sub ? <Text style={styles.stepSub}>{sub}</Text> : null}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.faint} />
      </Pressable>
      {open ? <View style={styles.stepBody}>{children}</View> : null}
    </View>
  );
}

export function BigButton({ title, icon, onPress, loading, done }) {
  return (
    <Pressable onPress={onPress} disabled={loading} style={({ pressed }) => [styles.big, done && styles.bigDone, pressed && { opacity: 0.85 }]} accessibilityRole="button">
      {done ? null : <BlueFill />}
      {loading ? <ActivityIndicator color="#fff" /> : <Ionicons name={icon} size={18} color="#fff" />}
      <Text style={styles.bigText}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  step: { backgroundColor: 'rgba(255,255,255,0.5)', borderRadius: radius.card },
  stepNow: { backgroundColor: 'rgba(255,255,255,0.95)' },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(23,26,32,0.06)', overflow: 'hidden' },
  numNow: { backgroundColor: colors.primary },
  numDone: { backgroundColor: colors.text },
  numText: { fontFamily: font.extrabold, fontSize: 14, color: colors.muted },
  stepTitle: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  stepSub: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 2 },
  stepBody: { paddingHorizontal: 16, paddingBottom: 18, paddingTop: 2 },
  big: { minHeight: 48, borderRadius: radius.control, paddingVertical: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, overflow: 'hidden', backgroundColor: colors.text },
  bigDone: { backgroundColor: colors.success },
  bigText: { fontFamily: font.bold, fontSize: 15, color: '#fff' },
});
