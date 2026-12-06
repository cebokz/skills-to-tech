/**
 * The splash's night sky, carried into the app (owner 2026-12-05: "it feels
 * like a let-down after the splash screen - the trailer is better than the
 * movie"). The same deep-blue night, the same stars and the logo's arrow, so
 * the first screen feels like the next scene, not a cut to white.
 *
 *   <NightSky>{white words}</NightSky>
 *
 * Calm, not busy: stars twinkle slowly (native driver), one faint giant arrow.
 * Fills the status bar area; children sit below the safe area.
 */
import { useEffect, useMemo } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { brand } from '../theme';

const { width: W } = Dimensions.get('window');
const CHEVRON = require('../../assets/brand/chevron.png');
const STARS = 34;

export default function NightSky({ children, style }) {
  const insets = useSafeAreaInsets();
  const stars = useMemo(
    () =>
      Array.from({ length: STARS }, () => ({
        x: Math.random() * W,
        y: Math.random(), // share of the height
        size: Math.random() < 0.15 ? 2.5 : 1.5,
        dur: 1800 + Math.random() * 2600,
        delay: Math.random() * 2000,
        v: new Animated.Value(Math.random()),
      })),
    [],
  );

  useEffect(() => {
    const loops = stars.map((s) => {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.delay(s.delay),
          Animated.timing(s.v, { toValue: 1, duration: s.dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(s.v, { toValue: 0.15, duration: s.dur, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      );
      loop.start();
      return loop;
    });
    return () => loops.forEach((l) => l.stop());
  }, [stars]);

  return (
    <View style={[styles.sky, { paddingTop: insets.top }, style]}>
      {/* the splash's night: black-blue at the top, deep brand blue at the bottom */}
      <LinearGradient colors={[brand.night, '#041033', '#06205f', '#0a2f86']} locations={[0, 0.4, 0.78, 1]} style={StyleSheet.absoluteFill} />
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {stars.map((s, i) => (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              left: s.x,
              top: `${s.y * 100}%`,
              width: s.size,
              height: s.size,
              borderRadius: s.size,
              backgroundColor: '#fff',
              opacity: s.v,
            }}
          />
        ))}
      </View>
      <Animated.Image source={CHEVRON} style={styles.ghost} pointerEvents="none" />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  sky: { overflow: 'hidden' },
  ghost: { position: 'absolute', right: -W * 0.3, bottom: -40, width: W * 0.9, height: W * 0.9 * (338 / 295), tintColor: '#fff', opacity: 0.06 },
});
