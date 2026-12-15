/**
 * Small motion helpers shared by screens.
 *   <FadeInUp delay={120}>  - content fades in on mount, quickly, without floating
 *                             (stagger delays to choreograph a screen).
 *   useTilt()               - phone tilt as Animated values (-1..1) for
 *                             parallax; smoothed with springs.
 *   <Sheen />               - a soft light beam that sweeps across its parent
 *                             every few seconds (parent needs overflow hidden).
 *   <Pulse />               - a ring that softly breathes out, for "you are here".
 */
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Accelerometer } from 'expo-sensors';

export function FadeInUp({ delay = 0, children, style }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      delay: Math.min(delay * 0.3, 120), // quick: the page is there, it doesn't drift in
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [delay, v]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

export function useTilt() {
  const x = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let sub;
    Accelerometer.isAvailableAsync()
      .then((ok) => {
        if (!ok) return;
        Accelerometer.setUpdateInterval(60);
        sub = Accelerometer.addListener((a) => {
          const clamp = (n) => Math.max(-1, Math.min(1, n));
          Animated.spring(x, { toValue: clamp(a.x * 1.6), useNativeDriver: true, speed: 4, bounciness: 0 }).start();
          Animated.spring(y, { toValue: clamp(a.y * 1.6 + 0.8), useNativeDriver: true, speed: 4, bounciness: 0 }).start();
        });
      })
      .catch(() => {});
    return () => sub?.remove();
  }, [x, y]);
  return { x, y };
}

export function Sheen({ width = 320, every = 4200, delay = 900 }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.delay(every),
        Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    const t = setTimeout(() => loop.start(), delay);
    return () => {
      clearTimeout(t);
      loop.stop();
    };
  }, [v, every, delay]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[s.sheen, { transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-140, width + 140] }) }, { rotate: '18deg' }] }]}
    >
      <LinearGradient
        colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.28)', 'rgba(255,255,255,0)']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

export function Pulse({ color, size = 14 }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        width: size,
        height: size,
        borderRadius: size,
        backgroundColor: color,
        opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }],
      }}
    />
  );
}

const s = StyleSheet.create({
  sheen: { position: 'absolute', top: -80, bottom: -80, width: 90 },
});
