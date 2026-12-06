/**
 * The night sky at the top of the login screen - the splash's colours, so the
 * app continues the opening instead of cutting to a bright page.
 * Feeling: welcome home - calm, confident, premium.
 * Delivered by: the brand gradient, the white arrow mark floating gently,
 * tiny lights drifting upward, and a light sheen passing over every few seconds.
 * Subtle wow: the arrow and the lights move in parallax as you tilt the phone.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { setStatusBarStyle } from 'expo-status-bar';
import { brand, font } from '../theme';
import { Sheen, useTilt } from './motion';

const { width: W } = Dimensions.get('window');
const CHEVRON = require('../../assets/brand/chevron.png');

export default function Hero({ height = 300, title, tagline }) {
  const insets = useSafeAreaInsets();
  const tilt = useTilt();
  const float = useRef(new Animated.Value(0)).current;
  const lights = useMemo(
    () =>
      Array.from({ length: 14 }, () => ({
        x: Math.random() * W,
        size: 2 + Math.random() * 3,
        dur: 5000 + Math.random() * 5000,
        delay: Math.random() * 4000,
        v: new Animated.Value(0),
      })),
    [],
  );

  // white status bar text over the night, dark again on the white pages
  useEffect(() => {
    setStatusBarStyle('light');
    return () => setStatusBarStyle('dark');
  }, []);

  useEffect(() => {
    const bob = Animated.loop(
      Animated.sequence([
        Animated.timing(float, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(float, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    bob.start();
    const loops = lights.map((l) => {
      const loop = Animated.loop(
        Animated.sequence([Animated.delay(l.delay), Animated.timing(l.v, { toValue: 1, duration: l.dur, easing: Easing.linear, useNativeDriver: true })]),
      );
      loop.start();
      return loop;
    });
    return () => {
      bob.stop();
      loops.forEach((l) => l.stop());
    };
  }, [float, lights]);

  const H = height + insets.top;
  const par = (amount) => [
    { translateX: tilt.x.interpolate({ inputRange: [-1, 1], outputRange: [amount, -amount] }) },
    { translateY: tilt.y.interpolate({ inputRange: [-1, 1], outputRange: [-amount, amount] }) },
  ];

  return (
    <View style={{ height: H, overflow: 'hidden' }}>
      {/* the splash's night sky, so login feels like the next scene */}
      <LinearGradient colors={[brand.night, '#041033', '#06205f', '#0a2f86']} locations={[0, 0.4, 0.78, 1]} style={StyleSheet.absoluteFill} />

      {/* Drifting lights (far layer: moves the most with tilt) */}
      <Animated.View style={[StyleSheet.absoluteFill, { transform: par(14) }]}>
        {lights.map((l, i) => (
          <Animated.View
            key={i}
            style={{
              position: 'absolute',
              left: l.x,
              top: H,
              width: l.size,
              height: l.size,
              borderRadius: l.size,
              backgroundColor: '#fff',
              opacity: l.v.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 0.7, 0.7, 0] }),
              transform: [{ translateY: l.v.interpolate({ inputRange: [0, 1], outputRange: [0, -H * 0.9] }) }],
            }}
          />
        ))}
      </Animated.View>

      {/* Giant faint arrow in the background */}
      <Animated.Image source={CHEVRON} style={[styles.ghost, { height: H * 1.1, width: H * 1.1 * (295 / 338), transform: par(8) }]} />

      {/* The mark + words */}
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <Animated.Image
          source={CHEVRON}
          style={[
            styles.mark,
            {
              transform: [...par(-6), { translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }) }],
            },
          ]}
        />
        {title ? <Text style={styles.title}>{title}</Text> : null}
        {tagline ? <Text style={styles.tagline}>{tagline}</Text> : null}
      </View>

      <Sheen width={W} />
    </View>
  );
}

const styles = StyleSheet.create({
  ghost: { position: 'absolute', right: -W * 0.28, top: -20, tintColor: '#fff', opacity: 0.08 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 28 },
  mark: { width: 64, height: 64 * (338 / 295), tintColor: '#fff', marginBottom: 18 },
  title: { fontFamily: font.extrabold, color: '#fff', fontSize: 30, letterSpacing: -0.5 },
  tagline: { fontFamily: font.medium, color: 'rgba(255,255,255,0.82)', fontSize: 15, marginTop: 6 },
});
