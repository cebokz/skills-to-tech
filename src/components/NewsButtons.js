/**
 * Top right of the main tabs: Free certs and Competitions, each with a red number when something is
 * new (lib/news.js). Owner 2026-12-15: "a badge as a button on the top right, as well as competitions".
 *
 *   <NewsButtons />                      on any tab's PageHeader `right`
 *   <NewsButtons onCompete={() => ...} /> My CV: opens its own Competitions page instead of navigating
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useNews } from '../lib/news';
import { haptic } from './ui';
import { brand, colors, font } from '../theme';

function Btn({ icon, color, count, label, onPress }) {
  return (
    <Pressable
      onPress={() => (haptic.tap(), onPress())}
      hitSlop={6}
      style={({ pressed }) => [styles.btn, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={count ? `${label}, ${count} new` : label}
    >
      <Ionicons name={icon} size={23} color={color} />
      {count ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{count > 9 ? '9+' : count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export default function NewsButtons({ onCompete }) {
  const { certs, comp, compActive } = useNews();
  return (
    <View style={styles.row}>
      <Btn icon="ribbon-outline" color={colors.text} count={certs} label="Free certs" onPress={() => router.navigate('/certs')} />
      <Btn
        icon={compActive ? 'trophy' : 'trophy-outline'}
        color={compActive ? brand.gold : colors.text}
        count={comp}
        label={compActive ? 'Competition: win R1000' : 'Competitions'}
        onPress={onCompete || (() => router.navigate({ pathname: '/', params: { page: 'leaderboard' } }))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 2, marginRight: -8 },
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, right: 3, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.error, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: font.semibold, fontSize: 11, lineHeight: 14, color: '#fff' },
});
