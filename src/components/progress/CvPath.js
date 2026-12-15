/**
 * The way to a human reader, in three pictures (owner 2026-12-15: In progress
 * "needs to explain this in images and guide you quickly in a single view
 * with a very low learning curve - it's the most important page in the app").
 *
 *   1  book       Learn & prove      finish the course, upload your certificate
 *   2  document   Claim your CV      made for this job from your proven courses
 *   3  person     A person reads it  your CV gets past the ATS (the computer that sorts CVs)
 *
 *   <CvPath />                         the explainer at the top of In progress (big, with one sentence)
 *   <CvPath folded />                  the same, closed to one line until tapped
 *   <CvPath step={0..3} small sub />   one job's track: done = filled blue, now = ringed blue, later = grey
 *                                      (step 3 = all three done). sub: text under step 1 ("1 of 2 done")
 * Shape and words carry the meaning, never colour alone (owner: colour-blind or rushing):
 * done shows a tick, now has a ring.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { haptic } from '../ui';
import { Ionicons } from '@expo/vector-icons';
import { Glass } from '../glass';
import { brand, colors, font } from '../../theme';

export const PATH = [
  { icon: 'book', label: 'Learn & prove' },
  { icon: 'document-text', label: 'Claim your CV' },
  { icon: 'person', label: 'A person reads it' },
];

function Dot({ icon, state, size }) {
  const done = state === 'done';
  const now = state === 'now';
  const intro = state === 'intro'; // the explainer: every picture in brand blue, no ring
  return (
    <View
      style={[
        styles.dot,
        { width: size, height: size, borderRadius: size / 2 },
        done && { backgroundColor: brand.blue },
        now && { backgroundColor: '#E6EEFC', borderWidth: 2, borderColor: brand.blue },
      ]}
    >
      <Ionicons name={done ? 'checkmark' : `${icon}${now || intro ? '' : '-outline'}`} size={size * 0.46} color={done ? '#fff' : now || intro ? brand.blue : colors.muted} />
    </View>
  );
}

function Track({ step, size, sub }) {
  return (
    <View style={styles.track}>
      {PATH.map((p, i) => {
        const state = step == null ? 'now' : i < step ? 'done' : i === step ? 'now' : 'later';
        return (
          <View key={p.label} style={styles.stop}>
            {i ? <View style={[styles.join, { top: size / 2 }, step != null && i <= step && styles.joinOn]} /> : null}
            <Dot icon={p.icon} state={step == null ? 'intro' : state} size={size} />
            <Text style={[styles.label, size < 40 && styles.labelSmall, state === 'later' && step != null && { color: colors.muted }]} numberOfLines={2}>
              {p.label}
            </Text>
            {i === 0 && sub ? <Text style={styles.sub}>{sub}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

export default function CvPath({ step, small, sub, folded }) {
  const [open, setOpen] = useState(!folded);
  if (small) return <Track step={step} size={34} sub={sub} />;
  return (
    <Glass style={styles.card}>
      <Pressable
        disabled={!folded}
        onPress={() => (haptic.select(), setOpen((o) => !o))}
        style={({ pressed }) => [styles.head, pressed && { opacity: 0.6 }]}
        accessibilityRole={folded ? 'button' : undefined}
        accessibilityState={folded ? { expanded: open } : undefined}
      >
        <Ionicons name="help-circle-outline" size={18} color={colors.text} />
        <Text style={styles.title}>How you get seen</Text>
        {folded ? <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} /> : null}
      </Pressable>
      {open ? (
        <View style={styles.body}>
          <Track size={48} />
          <Text style={styles.why}>Most companies let a computer, called an ATS, sort CVs first. Your CV made for the job gets past it, so a person reads it.</Text>
        </View>
      ) : null}
    </Glass>
  );
}

const styles = StyleSheet.create({
  card: {},
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 14 },
  title: { flex: 1, fontFamily: font.semibold, fontSize: 16, letterSpacing: -0.3, color: colors.text },
  body: { paddingHorizontal: 16, paddingBottom: 16, paddingTop: 2 },
  track: { flexDirection: 'row' },
  stop: { flex: 1, alignItems: 'center' },
  join: { position: 'absolute', left: '-50%', right: '50%', height: 2, backgroundColor: 'rgba(23,26,32,0.12)' },
  joinOn: { backgroundColor: brand.blue },
  dot: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#E6EEFC' }, // opaque, so the joining line runs behind it
  label: { fontFamily: font.semibold, fontSize: 13, lineHeight: 17, color: colors.text, textAlign: 'center', marginTop: 8, paddingHorizontal: 2 },
  labelSmall: { fontSize: 12, lineHeight: 15, marginTop: 6 },
  sub: { fontFamily: font.medium, fontSize: 11, color: brand.blue, marginTop: 2 },
  why: { fontFamily: font.regular, fontSize: 13, lineHeight: 19, color: colors.muted, marginTop: 14, textAlign: 'center' },
});
