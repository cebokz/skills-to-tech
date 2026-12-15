/**
 * Glass - the app's look. Owner 2026-12-14: "futuristic minimalism, like a car door with no handle...
 * smoky whitish-grey, glossy... a stroke of greatness, like a glass house with no walls".
 *
 *   <Smoke />                 the whole page: pearl light at the top falling into smoke. First child of a
 *                             full-screen View (PageHeader and ScreenHeader already include it).
 *   <Glass style={...}>       a clear pane: no border, no shadow, only light catching its top.
 *   <LightLine value={0..1} />  THE signature: one thin line of brand light. It switches on from the left
 *                             and stops at how close you are. Blue is kept for this, and for the one
 *                             thing to do next - that is what makes it glow.
 *
 * Rules: nothing is boxed if space can separate it; one blue button per card at most; big quiet numbers.
 */
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { brand, radius, smoke } from '../theme';

export function Smoke() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={[smoke.top, smoke.top, smoke.mid, smoke.base]} locations={[0, 0.24, 0.6, 1]} style={StyleSheet.absoluteFill} />
      {/* gloss: one band of light crossing the page. It starts below the header, so the top is one even
          colour and what scrolls under the title dissolves without a seam (PageHeader Dissolve) */}
      <LinearGradient colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.6)', 'rgba(255,255,255,0)']} start={{ x: 0.42, y: 0.24 }} end={{ x: 0.62, y: 0.95 }} style={StyleSheet.absoluteFill} />
    </View>
  );
}

export function Glass({ style, children }) {
  return (
    <View style={[styles.glass, style]}>
      <LinearGradient pointerEvents="none" colors={['rgba(255,255,255,0.98)', 'rgba(255,255,255,0.62)']} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />
      {children}
    </View>
  );
}

export function LightLine({ value = 0, style }) {
  const [on] = useState(() => new Animated.Value(0));
  const v = Math.max(0, Math.min(1, value || 0));
  useEffect(() => {
    Animated.timing(on, { toValue: 1, duration: 700, delay: 120, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [on]);
  return (
    <View style={[styles.track, style]}>
      {v ? (
        <Animated.View style={[styles.light, { width: `${v * 100}%`, transform: [{ scaleX: on }] }]}>
          <LinearGradient colors={[brand.deep, brand.blue, '#35B4FF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  glass: { borderRadius: radius.card, overflow: 'hidden' },
  track: { height: 3, borderRadius: 2, backgroundColor: 'rgba(23,26,32,0.09)', overflow: 'hidden' },
  light: { height: 3, borderRadius: 2, overflow: 'hidden', transformOrigin: 'left' },
});
