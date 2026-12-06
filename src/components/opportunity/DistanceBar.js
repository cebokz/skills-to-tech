/**
 * "Distance to this job" - the counterfactual, made visible.
 *   ink segment  = mandatory requirements you meet today (Profile A)
 *   blue segment = what learning the missing skills would add (Profile B)
 *   grey rest    = still outstanding (e.g. a requirement to confirm)
 * Wow: ink fills first, then the blue segment grows after it, with a light
 * haptic - you literally watch the job come within reach.
 */
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { haptic } from '../ui';
import { colors, font } from '../../theme';

export default function DistanceBar({ current, projected, total, delay = 0, showLegend, onDone, height = 8 }) {
  const a = useRef(new Animated.Value(0)).current;
  const b = useRef(new Animated.Value(0)).current;
  const t = Math.max(total, 1);
  const now = current / t;
  const later = Math.max(0, (projected - current) / t);

  useEffect(() => {
    Animated.sequence([
      Animated.timing(a, { toValue: 1, delay, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(b, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (finished && showLegend) haptic.tap();
      if (finished) onDone?.();
    });
  }, [a, b, delay, showLegend, onDone]);

  return (
    <View>
      <View style={[styles.track, { height, borderRadius: height / 2 }]}>
        {now > 0 ? (
          <View style={{ flex: now }}>
            <Animated.View style={[styles.seg, { backgroundColor: colors.text, transform: [{ scaleX: a }] }]} />
          </View>
        ) : null}
        {later > 0 ? (
          <View style={{ flex: later }}>
            <Animated.View style={[styles.seg, { backgroundColor: colors.primary, transform: [{ scaleX: b }] }]} />
          </View>
        ) : null}
        {1 - now - later > 0.001 ? <View style={{ flex: 1 - now - later }} /> : null}
      </View>
      {showLegend ? (
        <View style={styles.legend}>
          <View style={styles.item}>
            <View style={[styles.dot, { backgroundColor: colors.text }]} />
            <Text style={styles.text}>{`You meet ${current} of ${total} today`}</Text>
          </View>
          {projected > current ? (
            <View style={styles.item}>
              <View style={[styles.dot, { backgroundColor: colors.primary }]} />
              <Text style={styles.text}>{`${projected} of ${total} after learning`}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', backgroundColor: colors.field, overflow: 'hidden', gap: 2 },
  seg: { flex: 1, transformOrigin: 'left' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
});
