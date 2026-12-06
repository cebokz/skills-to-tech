/**
 * Shown while the server reads the CV (typically 30-90 seconds).
 * Feeling: anticipation and trust - "they're being careful with my story."
 * The checklist follows the server's REAL steps (cvJobs status), including
 * the independent double-check, so the wait reads as care, not loading.
 * Subtle wow: the arrow breathes inside a slowly orbiting ring; each step
 * lands with a soft haptic tick.
 */
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { haptic } from '../ui';
import { colors, font, gradient } from '../../theme';

const STEPS = [
  { keys: ['uploaded', 'reading'], label: 'Reading your CV' },
  { keys: ['extracting'], label: 'Finding the skills in your experience' },
  { keys: ['validating'], label: 'Double-checking every skill against your CV' },
  { keys: ['saving', 'done'], label: 'Building your baseline' },
];
const CHEVRON = require('../../../assets/brand/chevron.png');

export default function ReadingCv({ fileName, step }) {
  const current = Math.max(
    0,
    STEPS.findIndex((s) => s.keys.includes(step)),
  );
  const spin = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;
  const last = useRef(current);

  useEffect(() => {
    if (current !== last.current) haptic.select();
    last.current = current;
  }, [current]);

  useEffect(() => {
    const a = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 2600, easing: Easing.linear, useNativeDriver: true }));
    const b = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    a.start();
    b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [spin, breathe]);

  return (
    <View style={styles.wrap}>
      <View style={styles.orbit}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}
        >
          <LinearGradient {...gradient} style={styles.ring} />
          <View style={styles.ringCut} />
          <View style={styles.spark} />
        </Animated.View>
        <Animated.Image
          source={CHEVRON}
          style={[styles.mark, { transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.05] }) }] }]}
        />
      </View>
      <Text style={styles.title}>Reading your CV</Text>
      {fileName ? (
        <Text style={styles.file} numberOfLines={1}>
          {fileName}
        </Text>
      ) : null}
      <View style={styles.list}>
        {STEPS.map((s, i) => {
          const done = i < current;
          const now = i === current;
          return (
            <View key={s.label} style={styles.row}>
              <View style={[styles.tick, done && styles.tickDone, now && styles.tickNow]}>
                {done ? <Ionicons name="checkmark" size={14} color="#fff" /> : now ? <View style={styles.dot} /> : null}
              </View>
              <Text style={[styles.label, !done && !now && { color: colors.faint }, now && { fontFamily: font.semibold }]}>{s.label}</Text>
            </View>
          );
        })}
      </View>
      <Text style={styles.note}>Usually about a minute. You can leave this screen - we'll keep going.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingTop: 36, paddingHorizontal: 8 },
  orbit: { width: 120, height: 120, alignItems: 'center', justifyContent: 'center', marginBottom: 28 },
  ring: { ...StyleSheet.absoluteFillObject, borderRadius: 60, opacity: 0.9 },
  ringCut: { position: 'absolute', top: 2, left: 2, right: 2, bottom: 2, borderRadius: 58, backgroundColor: colors.canvas },
  spark: { position: 'absolute', top: -3, left: 57, width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary },
  mark: { width: 44, height: 44 * (338 / 295) },
  title: { fontFamily: font.extrabold, fontSize: 24, color: colors.text, letterSpacing: -0.4 },
  file: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4, maxWidth: '90%' },
  list: { alignSelf: 'stretch', marginTop: 30, gap: 16, paddingHorizontal: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tick: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  tickDone: { backgroundColor: colors.text, borderColor: colors.text },
  tickNow: { borderColor: colors.primary },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  label: { flex: 1, fontFamily: font.medium, fontSize: 15, color: colors.text },
  note: { fontFamily: font.regular, fontSize: 13, color: colors.faint, marginTop: 28, textAlign: 'center', lineHeight: 19 },
});
