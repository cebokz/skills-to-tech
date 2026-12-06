/**
 * One skill being chased: name, closing date, and a simple progress bar
 * (time elapsed toward the closing date).
 *   editable  -> shows "Completed course" + remove (Goal tab)
 *   otherwise -> read-only (Baseline tab)
 * Wow: on mount the bar fills from empty to where you are today; on
 * "Completed course" it fills to the end, a tick springs in, success haptic.
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { dueInfo } from '../../lib/chasing';
import { haptic } from '../ui';
import { colors, font } from '../../theme';

export default function ChaseRow({ item, editable, onComplete, onRemove, delay = 0, last }) {
  const info = dueInfo(item);
  const fill = useRef(new Animated.Value(0)).current;
  const tick = useRef(new Animated.Value(0)).current;
  const [busy, setBusy] = useState('');

  useEffect(() => {
    Animated.timing(fill, { toValue: info.pct, delay: 250 + delay, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [fill, info.pct, delay]);

  async function complete() {
    setBusy('complete');
    haptic.tap();
    Animated.timing(fill, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    Animated.spring(tick, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 12 }).start();
    try {
      await new Promise((r) => setTimeout(r, 450)); // let the moment land
      haptic.success();
      await onComplete(item.id);
    } catch {
      haptic.error();
      fill.setValue(info.pct);
      tick.setValue(0);
    } finally {
      setBusy('');
    }
  }

  return (
    <View style={[styles.row, !last && styles.line]}>
      <View style={styles.top}>
        <Text style={styles.name} numberOfLines={2}>
          {item.name}
        </Text>
        <Animated.View style={[styles.tick, { opacity: tick, transform: [{ scale: tick }] }]}>
          <Ionicons name="checkmark" size={14} color="#fff" />
        </Animated.View>
        {editable && onRemove ? (
          <Pressable
            onPress={async () => {
              setBusy('remove');
              try {
                await onRemove(item.id);
              } finally {
                setBusy('');
              }
            }}
            hitSlop={10}
            accessibilityLabel={`Stop chasing ${item.name}`}
          >
            {busy === 'remove' ? <ActivityIndicator size="small" color={colors.faint} /> : <Ionicons name="close" size={18} color={colors.faint} />}
          </Pressable>
        ) : null}
      </View>

      <View style={styles.track}>
        <Animated.View style={[styles.fill, info.urgent && { backgroundColor: '#F79009' }, { transform: [{ scaleX: fill }] }]} />
      </View>
      <View style={styles.meta}>
        <Text style={styles.due}>{`Closes ${info.date}`}</Text>
        <Text style={[styles.left, info.urgent && { color: '#B54708' }]}>{info.left}</Text>
      </View>

      {editable && onComplete ? (
        <Pressable onPress={complete} disabled={!!busy} style={({ pressed }) => [styles.done, pressed && { opacity: 0.7 }]}>
          {busy === 'complete' ? <ActivityIndicator size="small" color={colors.text} /> : <Ionicons name="ribbon-outline" size={16} color={colors.text} />}
          <Text style={styles.doneText}>I've completed this skill</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: 16, paddingHorizontal: 16 },
  line: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  name: { flex: 1, fontFamily: font.bold, fontSize: 16, color: colors.text },
  tick: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.field, overflow: 'hidden' },
  fill: { height: 6, width: '100%', borderRadius: 3, backgroundColor: colors.primary, transformOrigin: 'left' },
  meta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  due: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  left: { fontFamily: font.semibold, fontSize: 13, color: colors.text },
  done: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingVertical: 12,
  },
  doneText: { fontFamily: font.bold, fontSize: 14, color: colors.text },
});
