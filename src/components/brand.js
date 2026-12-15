/**
 * The brand surfaces, shared by every screen. Owner 2026-12-14: "premium and stable, not like a cloudy
 * toy", then "smoky, glossy... futuristic minimalism": see components/glass for the page itself.
 *
 *   <NightCard>...</NightCard>  a dark panel for the one main thing on a page.
 *   <BlueFill />             the line of light (components/glass), as a lacquered surface: behind a button / tile (the parent needs
 *                            overflow: 'hidden' and its own borderRadius)
 *   <PageGlow />             draws nothing now; kept so older screens keep working.
 */
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { brand, colors, radius } from '../theme';

export function PageGlow() {
  return null;
}

export function BlueFill() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={[brand.deep, brand.blue, '#1487FF']} locations={[0, 0.55, 1]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
      {/* gloss: light on the top half, like lacquer */}
      <LinearGradient colors={['rgba(255,255,255,0.18)', 'rgba(255,255,255,0)']} locations={[0, 0.55]} style={StyleSheet.absoluteFill} />
    </View>
  );
}

export function NightCard({ children, style, contentStyle }) {
  return (
    <View style={[styles.lift, style]}>
      <View style={[styles.card, contentStyle]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  lift: { borderRadius: radius.card, backgroundColor: colors.ink },
  card: { borderRadius: radius.card, padding: 20, overflow: 'hidden' },
});
