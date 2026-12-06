/**
 * Cinematic opening for Skills to Tech (~5.5s, tap anywhere to skip).
 *
 * Scene by scene (times from launch):
 *   0.0s  Fade up from black into a deep-blue night; stars ignite and twinkle.
 *   0.4s  A sky-blue comet streaks in from the top-right, shedding sparks.
 *   1.3s  The two halves of the arrow fly in from off-screen (with motion-blur
 *         ghosts) while the comet dives toward the same point.
 *   1.9s  IMPACT: comet + both halves meet. White flash on the arrow, a shock-
 *         wave ring bursts outward, the scene shakes slightly.
 *   2.1s  "Skills to Tech" slides out from behind the arrow, as if the arrow
 *         launched it.
 *   3.2s  A beam of light sweeps across the wordmark; the tagline fades in.
 *   4.4s  A white light bursts out of the arrow and fills the screen while the
 *         logo turns to its real black-and-blue colours...
 *   5.0s  ...and the intro dissolves into the (white) app.
 *
 * Uses only the real logo pieces (assets/brand, cut by tools/make_brand_assets.py),
 * React Native's Animated API and expo-linear-gradient, so it works in Expo Go,
 * and every animation runs on the native driver for smooth 60fps.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, Easing, Image, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { TAGLINE } from '../config';
import { brand } from '../theme';

const IMG = {
  top: require('../../assets/brand/chevron-top.png'),
  bottom: require('../../assets/brand/chevron-bottom.png'),
  chevron: require('../../assets/brand/chevron.png'),
  wordLight: require('../../assets/brand/wordmark-light.png'),
  logo: require('../../assets/brand/logo.png'),
};

const { width: W, height: H } = Dimensions.get('window');

// ---- Logo geometry (pixel sizes of the source logo, scaled to the screen) --
const SRC = { w: 2111, h: 338, chevW: 295, wordX: 318, wordY: 36, wordW: 1793, wordH: 268 };
const k = (W * 0.84) / SRC.w; // scale factor
const L = {
  w: SRC.w * k,
  h: SRC.h * k,
  left: (W - SRC.w * k) / 2,
  top: H * 0.44 - (SRC.h * k) / 2,
};
const CHEV = { w: SRC.chevW * k, h: SRC.h * k };
const WORD = { x: SRC.wordX * k, y: SRC.wordY * k, w: SRC.wordW * k, h: SRC.wordH * k };
const IMPACT = { x: L.left + CHEV.w * 0.55, y: L.top + CHEV.h / 2 }; // arrow centre on screen

// ---- Timeline (ms) ---------------------------------------------------------
const T = { comet: 400, halves: 1300, impact: 1900, word: 2100, beam: 3200, tagline: 3400, burst: 4400, end: 5000 };

// ---- Comet path: top-right, swooping down into the arrow ------------------
const P0 = { x: W + 30, y: H * 0.12 };
const P1 = { x: W * 0.35, y: H * 0.08 };
const P2 = IMPACT;
const pathAt = (t) => ({
  x: (1 - t) ** 2 * P0.x + 2 * (1 - t) * t * P1.x + t ** 2 * P2.x,
  y: (1 - t) ** 2 * P0.y + 2 * (1 - t) * t * P1.y + t ** 2 * P2.y,
});
const STEPS = Array.from({ length: 25 }, (_, i) => i / 24);
const PX = STEPS.map((t) => pathAt(t).x);
const PY = STEPS.map((t) => pathAt(t).y);

const STAR_COUNT = 70;
const TRAIL = 14;
const DUST = 22;
const GHOSTS = [0, 1, 2, 3]; // 0 = the real piece, 1-3 = motion-blur copies
const rand = (a, b) => a + Math.random() * (b - a);
const N = { useNativeDriver: true };

export default function SplashIntro({ onReady, onFinish }) {
  const v = useRef({
    scene: new Animated.Value(1),
    sky: new Animated.Value(0),
    push: new Animated.Value(1),
    flash: new Animated.Value(0),
    ring: new Animated.Value(0),
    shake: new Animated.Value(0),
    word: new Animated.Value(0),
    beam: new Animated.Value(0),
    tagline: new Animated.Value(0),
    burst: new Animated.Value(0),
    halves: GHOSTS.map(() => new Animated.Value(0)),
  }).current;
  const finished = useRef(false);

  const stars = useMemo(
    () =>
      Array.from({ length: STAR_COUNT }, () => ({
        x: rand(0, W),
        y: rand(0, H),
        size: rand(1, 2.6),
        delay: rand(0, 1400),
        speed: rand(900, 2200),
        v: new Animated.Value(0),
      })),
    [],
  );
  const trail = useMemo(() => Array.from({ length: TRAIL }, () => new Animated.Value(0)), []);
  const dust = useMemo(
    () =>
      Array.from({ length: DUST }, () => {
        const t = rand(0.05, 0.85);
        return { ...pathAt(t), t, drift: rand(30, 120), size: rand(2, 4), v: new Animated.Value(0) };
      }),
    [],
  );

  function finish() {
    if (finished.current) return;
    finished.current = true;
    Animated.timing(v.scene, { toValue: 0, duration: 450, easing: Easing.out(Easing.quad), ...N }).start(() => onFinish?.());
  }

  useEffect(() => {
    const t = (value, toValue, delay, duration, easing = Easing.out(Easing.cubic)) => Animated.timing(value, { toValue, delay, duration, easing, ...N });

    // Atmosphere
    t(v.sky, 1, 0, 900, Easing.out(Easing.quad)).start();
    t(v.push, 1.07, 0, T.burst, Easing.linear).start();
    stars.forEach((s) =>
      Animated.sequence([
        Animated.delay(s.delay),
        t(s.v, 1, 0, 500),
        Animated.loop(Animated.sequence([t(s.v, 0.25, 0, s.speed, Easing.inOut(Easing.sin)), t(s.v, 1, 0, s.speed, Easing.inOut(Easing.sin))])),
      ]).start(),
    );

    // Comet + trail + falling dust
    const flight = T.impact - T.comet;
    trail.forEach((tv, i) => t(tv, 1, T.comet + i * 28, flight, Easing.in(Easing.quad)).start());
    dust.forEach((d) => t(d.v, 1, T.comet + d.t * flight, rand(1300, 2200), Easing.out(Easing.quad)).start());

    // Arrow halves fly in; ghosts lag behind for motion blur
    v.halves.forEach((hv, i) => t(hv, 1, T.halves + i * 35, T.impact - T.halves, Easing.out(Easing.exp)).start());

    // Impact: flash, shockwave ring, small camera shake
    t(v.flash, 1, T.impact, 90, Easing.linear).start(() => t(v.flash, 0, 0, 500).start());
    t(v.ring, 1, T.impact, 900, Easing.out(Easing.cubic)).start();
    Animated.sequence([Animated.delay(T.impact), ...[6, -5, 4, -3, 2, 0].map((x) => t(v.shake, x, 0, 45, Easing.linear))]).start();

    // Wordmark, beam, tagline
    t(v.word, 1, T.word, 900, Easing.out(Easing.exp)).start();
    t(v.beam, 1, T.beam, 1000, Easing.inOut(Easing.quad)).start();
    t(v.tagline, 1, T.tagline, 800).start();

    // Finale: white light burst, logo turns to its real colours
    t(v.burst, 1, T.burst, 650, Easing.in(Easing.cubic)).start();

    const end = setTimeout(finish, T.end + 300);
    return () => clearTimeout(end);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Helpers -----------------------------------------------------------------
  const lerp = (val, from, to) => val.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  const fadeOut = (val) => val.interpolate({ inputRange: [0, 0.02, 0.9, 1], outputRange: [0, 1, 1, 0] });
  const ghostOpacity = [1, 0.35, 0.2, 0.1];
  const halfStyle = (hv, i, fromX, fromY, rot) => ({
    position: 'absolute',
    left: 0,
    top: 0,
    width: CHEV.w,
    height: CHEV.h,
    opacity:
      i === 0
        ? hv.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 1] })
        : hv.interpolate({ inputRange: [0, 0.15, 0.95, 1], outputRange: [0, ghostOpacity[i], ghostOpacity[i], 0] }),
    transform: [
      { translateX: lerp(hv, fromX, 0) },
      { translateY: lerp(hv, fromY, 0) },
      { rotate: hv.interpolate({ inputRange: [0, 1], outputRange: [rot, '0deg'] }) },
      { scale: lerp(hv, 1.6, 1) },
    ],
  });
  const BURST = Math.hypot(W, H) * 2.2; // big enough to cover the screen from the arrow

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: v.scene, zIndex: 100 }]} onLayout={onReady}>
      <Pressable style={StyleSheet.absoluteFill} onPress={finish}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]} />

        <Animated.View style={[StyleSheet.absoluteFill, { opacity: v.sky, transform: [{ scale: v.push }, { translateX: v.shake }] }]}>
          <LinearGradient colors={[brand.night, '#041033', '#06205f', '#0a2f86']} locations={[0, 0.45, 0.8, 1]} style={StyleSheet.absoluteFill} />

          {/* Stars */}
          {stars.map((s, i) => (
            <Animated.View key={`s${i}`} style={[styles.dot, { left: s.x, top: s.y, width: s.size, height: s.size, borderRadius: s.size, opacity: s.v }]} />
          ))}

          {/* Falling dust from the comet */}
          {dust.map((d, i) => (
            <Animated.View
              key={`d${i}`}
              style={[
                styles.spark,
                {
                  left: d.x,
                  top: d.y,
                  width: d.size,
                  height: d.size,
                  borderRadius: d.size,
                  opacity: d.v.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 1, 0] }),
                  transform: [{ translateY: lerp(d.v, 0, d.drift) }],
                },
              ]}
            />
          ))}

          {/* Comet (index 0 = bright head, the rest is its tail) */}
          {trail.map((tv, i) => {
            const size = i === 0 ? 14 : Math.max(2, 9 - i * 0.5);
            const fade = 1 - i / (TRAIL + 3);
            return (
              <Animated.View
                key={`t${i}`}
                style={[
                  styles.spark,
                  i === 0 && styles.head,
                  {
                    left: -size / 2,
                    top: -size / 2,
                    width: size,
                    height: size,
                    borderRadius: size,
                    opacity: tv.interpolate({ inputRange: [0, 0.02, 0.97, 1], outputRange: [0, fade, fade, 0] }),
                    transform: [
                      { translateX: tv.interpolate({ inputRange: STEPS, outputRange: PX }) },
                      { translateY: tv.interpolate({ inputRange: STEPS, outputRange: PY }) },
                    ],
                  },
                ]}
              />
            );
          })}

          {/* Shockwave ring */}
          <Animated.View
            style={[
              styles.ring,
              {
                left: IMPACT.x - 60,
                top: IMPACT.y - 60,
                opacity: v.ring.interpolate({ inputRange: [0, 0.05, 1], outputRange: [0, 0.9, 0] }),
                transform: [{ scale: lerp(v.ring, 0.2, 7) }],
              },
            ]}
          />

          {/* Logo, assembled in place */}
          <View style={{ position: 'absolute', left: L.left, top: L.top, width: L.w, height: L.h }}>
            {GHOSTS.slice()
              .reverse()
              .map((i) => (
                <Animated.Image key={`top${i}`} source={IMG.top} style={halfStyle(v.halves[i], i, -W * 0.7, -H * 0.35, '-35deg')} />
              ))}
            {GHOSTS.slice()
              .reverse()
              .map((i) => (
                <Animated.Image key={`bot${i}`} source={IMG.bottom} style={halfStyle(v.halves[i], i, -W * 0.7, H * 0.35, '35deg')} />
              ))}

            {/* White flash on the arrow at impact */}
            <Animated.Image source={IMG.chevron} style={{ position: 'absolute', width: CHEV.w, height: CHEV.h, tintColor: '#fff', opacity: v.flash }} />

            {/* Wordmark slides out from behind the arrow */}
            <View style={{ position: 'absolute', left: WORD.x, top: WORD.y, width: WORD.w, height: WORD.h, overflow: 'hidden' }}>
              <Animated.Image
                source={IMG.wordLight}
                style={{
                  width: WORD.w,
                  height: WORD.h,
                  opacity: v.word.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }),
                  transform: [{ translateX: lerp(v.word, -WORD.w, 0) }],
                }}
              />
              {/* Light beam sweeping over the wordmark */}
              <Animated.View
                style={[
                  styles.beam,
                  {
                    height: WORD.h * 3,
                    top: -WORD.h,
                    opacity: fadeOut(v.beam),
                    transform: [{ translateX: lerp(v.beam, -80, WORD.w + 40) }, { rotate: '20deg' }],
                  },
                ]}
              >
                <LinearGradient
                  colors={['rgba(255,255,255,0)', 'rgba(220,235,255,0.95)', 'rgba(255,255,255,0)']}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            </View>
          </View>

          <Animated.Text style={[styles.tagline, { top: L.top + L.h + 26, opacity: v.tagline, transform: [{ translateY: lerp(v.tagline, 10, 0) }] }]}>
            {TAGLINE}
          </Animated.Text>
        </Animated.View>

        {/* Finale: white light bursts out of the arrow... */}
        <Animated.View
          style={[
            styles.burst,
            {
              width: BURST,
              height: BURST,
              borderRadius: BURST / 2,
              left: IMPACT.x - BURST / 2,
              top: IMPACT.y - BURST / 2,
              transform: [{ scale: lerp(v.burst, 0.001, 1) }],
            },
          ]}
        />
        {/* ...revealing the logo in its real colours on white */}
        <Animated.Image
          source={IMG.logo}
          style={{
            position: 'absolute',
            left: L.left,
            top: L.top,
            width: L.w,
            height: L.h,
            opacity: v.burst.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 0, 1] }),
          }}
        />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dot: { position: 'absolute', backgroundColor: '#e8f0ff' },
  spark: {
    position: 'absolute',
    backgroundColor: '#5fb4ff',
    shadowColor: brand.sky,
    shadowOpacity: 1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  head: { backgroundColor: '#ffffff', shadowRadius: 18, elevation: 12 },
  ring: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 2,
    borderColor: '#9fd0ff',
  },
  beam: { position: 'absolute', width: 60 },
  tagline: {
    position: 'absolute',
    left: 0,
    right: 0,
    textAlign: 'center',
    color: '#cfe0ff',
    fontSize: 14,
    letterSpacing: 2.5,
    textTransform: 'uppercase',
  },
  burst: { position: 'absolute', backgroundColor: '#ffffff' },
});
