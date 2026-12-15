/**
 * The one header for every pushed screen (owner 2026-12-05: "make sure the UI
 * is perfectly aligned"). Same height, same back arrow, same centred title
 * everywhere; the arrow lines up with the 20-pt page edge.
 *
 *   <ScreenHeader title="Settings" fallback="/" />
 *   fallback: where Back goes when there is no screen behind (lib/nav back()).
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { back } from '../lib/nav';
import { haptic } from './ui';
import { Smoke } from './glass';
import { Dissolve } from './PageHeader';
import { colors, font, icon, space } from '../theme';

export default function ScreenHeader({ title, fallback = '/', right = null }) {
  const { top } = useSafeAreaInsets();
  // the pages sit inside a SafeAreaView (top): the header reaches up behind the clock and battery
  return (
    <>
    <Smoke />
    <View style={[styles.bar, { marginTop: -top, paddingTop: top, height: 52 + top }]}>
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
      <Dissolve />
    </View>
    </>
  );
}

const styles = StyleSheet.create({
  // 44-pt touch targets; 8 + the arrow's own inset puts its tip on the 20-pt page edge
  bar: { zIndex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.page - 12 },
  side: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: font.bold, fontSize: 15, color: colors.text },
});
