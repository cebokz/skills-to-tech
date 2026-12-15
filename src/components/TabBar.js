/**
 * The bottom navigation ribbon - Apple-standard, five tabs:
 *   My CV · Baseline · Jobs · In progress · Settings
 *
 * Feeling: "I always know where I am" - calm, never shouting.
 *   - every tab: icon over a short label, equal widths, 44+ pt touch area
 *   - there is no bar (owner 2026-12-14: "a glass house with no walls"): the page dissolves into the
 *     smoke and the icons stand in it
 *   - active: filled graphite icon over the line of light, which slides across; a light haptic
 *   - tap the tab you are on -> that page scrolls back to the top (iPhone)
 *   - a screen with options.tabBarBadge set gets a small red dot (Jobs: new jobs)
 *
 * Tabs come from src/app/(app)/(tabs)/_layout.js; each screen sets `title`
 * and `tabBarIcon` (an Ionicons "-outline" name; the filled one is derived).
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { haptic } from './ui';
import { LinearGradient } from 'expo-linear-gradient';
import { brand, colors, font, smoke } from '../theme';
import { tabTop } from '../lib/nav';

/** Bottom padding screens need: pages run underneath the menu and dissolve into the smoke. */
export const TAB_BAR_SPACE = 116;
const PILL_W = 24; // the line of light
const PILL_H = 28;
const TOP = 34; // where the page fades out, above the icons

function Tab({ label, icon, active, dot, onPress }) {
  const color = active ? colors.text : '#555C68';
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.tab, pressed && !active && { opacity: 0.6 }]}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={dot ? `${label}, new` : label}
    >
      <View style={styles.iconBox}>
        <Ionicons name={active ? icon.replace(/-outline$/, '') : icon} size={23} color={color} />
        {dot ? <View style={styles.dot} /> : null}
      </View>
      <Text style={[styles.label, { color }, active && styles.labelActive]} numberOfLines={1} maxFontSizeMultiplier={1.1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Props differ between versions: Expo Router 58 passes `emitter` +
 * `navigateToTab(routeKey)`; older React Navigation passed `navigation`.
 * Both are supported.
 */
export default function TabBar({ state, descriptors, navigation, emitter, navigateToTab }) {
  const goTo = (route, active) => {
    const events = emitter || navigation;
    const event = events?.emit?.({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (active) return tabTop(route.name); // already here: back to the top, as on iPhone
    if (event?.defaultPrevented) return;
    haptic.select();
    if (navigateToTab) navigateToTab(route.key);
    else navigation?.navigate(route.name, route.params);
  };
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(state.index)).current;
  const count = state.routes.length;
  const tabW = width / count;

  useEffect(() => {
    Animated.timing(x, { toValue: state.index, duration: 180, useNativeDriver: true }).start();
  }, [state.index, x]);

  return (
    <View pointerEvents="box-none" style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) + 8 }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <LinearGradient pointerEvents="none" colors={[smoke.baseClear, '#C7CDD5', smoke.base]} locations={[0, 0.36, 1]} style={StyleSheet.absoluteFill} />
      {width ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.pill,
            { bottom: Math.max(insets.bottom, 8) },
            {
              transform: [
                {
                  translateX: x.interpolate({
                    inputRange: [0, Math.max(count - 1, 1)],
                    outputRange: [tabW / 2 - PILL_W / 2, tabW * Math.max(count - 1, 1) + tabW / 2 - PILL_W / 2],
                  }),
                },
              ],
            },
          ]}
        >
          <LinearGradient colors={[brand.deep, brand.blue, '#35B4FF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : null}
      {state.routes.map((route, i) => {
        const { options } = descriptors[route.key];
        const active = state.index === i;
        return (
          <Tab
            key={route.key}
            label={options.title}
            icon={options.tabBarIcon}
            active={active}
            dot={options.tabBarBadge !== undefined}
            onPress={() => goTo(route, active)}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    paddingTop: TOP,
  },
  pill: { position: 'absolute', left: 0, width: PILL_W, height: 3, borderRadius: 2, overflow: 'hidden' },
  tab: { flex: 1, alignItems: 'center', minHeight: 50, paddingHorizontal: 2 },
  iconBox: { height: PILL_H, width: 48, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: font.medium, fontSize: 11, letterSpacing: 0, marginTop: 4 },
  labelActive: { fontFamily: font.bold },
  dot: {
    position: 'absolute',
    top: 1,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.error,
  },
});
