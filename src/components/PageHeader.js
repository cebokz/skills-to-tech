/**
 * The top of every tab. There is no bar: the title stands in the light, and the page dissolves as it
 * scrolls up under it. Owner 2026-12-14: "like a glass house with no walls" (components/glass).
 *
 *   <PageHeader title="Jobs" sub="Closest match first" right={...} onBack={fn} />
 *
 * Must be the first child of the full-screen View: it also draws the page's background (Smoke).
 * Pushed pages use ScreenHeader (the same, with a back arrow).
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Smoke } from './glass';
import { colors, font, smoke, space } from '../theme';

/** What scrolls up fades out here instead of being cut off. Hangs below a header. */
export function Dissolve() {
  return <LinearGradient pointerEvents="none" colors={[smoke.top, smoke.topClear]} style={styles.dissolve} />;
}

export default function PageHeader({ title, sub, right = null, onBack }) {
  const insets = useSafeAreaInsets();
  return (
    <>
      <Smoke />
      <View style={[styles.head, { paddingTop: insets.top + 10 }]}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={10} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
            {title}
          </Text>
          {sub ? (
            <Text style={styles.sub} numberOfLines={1}>
              {sub}
            </Text>
          ) : null}
        </View>
        {right}
        <Dissolve />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  head: { zIndex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: space.page, paddingBottom: 4 },
  dissolve: { position: 'absolute', left: 0, right: 0, bottom: -18, height: 18 },
  back: { width: 44, height: 44, marginLeft: -12, marginRight: -8, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.semibold, fontSize: 24, lineHeight: 30, letterSpacing: -0.6, color: colors.text },
  sub: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 2 },
});
