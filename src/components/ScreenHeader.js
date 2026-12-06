/**
 * The one header for every pushed screen (owner 2026-12-05: "make sure the UI
 * is perfectly aligned"). Same height, same back arrow, same centred title
 * everywhere; the arrow lines up with the 20-pt page edge.
 *
 *   <ScreenHeader title="Settings" fallback="/" />
 *   fallback: where Back goes when there is no screen behind (lib/nav back()).
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { back } from '../lib/nav';
import { haptic } from './ui';
import { colors, font, icon, space } from '../theme';

export default function ScreenHeader({ title, fallback = '/', right = null }) {
  return (
    <View style={styles.bar}>
      <Pressable
        onPress={() => (haptic.tap(), back(fallback))}
        hitSlop={8}
        style={({ pressed }) => [styles.side, pressed && { opacity: 0.5 }]}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <Ionicons name="chevron-back" size={icon.nav} color={colors.text} />
      </Pressable>
      <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
        {title || ''}
      </Text>
      <View style={styles.side}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  // 44-pt touch targets; 8 + the arrow's own inset puts its tip on the 20-pt page edge
  bar: { height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.page - 12 },
  side: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: font.bold, fontSize: 17, color: colors.text },
});
