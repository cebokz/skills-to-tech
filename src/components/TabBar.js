/**
 * The bottom navigation ribbon - Apple-standard, five tabs:
 *   My CV · Baseline · Jobs · In progress · Settings
 *
 * Feeling: "I always know where I am" - calm, never shouting.
 *   - every tab: icon over a short label, equal widths, 44+ pt touch area
 *   - inactive: quiet grey outline icon
 *   - active: sky-blue (the accent) filled icon and label, on a soft sky pill that
 *     glides between tabs on a spring (the one bit of motion), with a light
 *     selection haptic and a tiny icon "settle"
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
import { colors, font } from '../theme';
import { tabTop } from '../lib/nav';

/** Bottom padding screens need: the bar is docked, so only breathing room. */
export const TAB_BAR_SPACE = 32;
const PILL_W = 56;
const PILL_H = 30;
const TOP = 8; // space above the icons

function Tab({ label, icon, active, dot, onPress }) {
  const settle = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (active) {
      settle.setValue(0.85);
      Animated.spring(settle, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 12 }).start();
    }
  }, [active, settle]);
  const color = active ? colors.accent : '#8A94A6';
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.tab, pressed && !active && { opacity: 0.6 }]}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={dot ? `${label}, new` : label}
    >
      <Animated.View style={[styles.iconBox, { transform: [{ scale: settle }] }]}>
        <Ionicons name={active ? icon.replace(/-outline$/, '') : icon} size={22} color={color} />
        {dot ? <View style={styles.dot} /> : null}
      </Animated.View>
      <Text style={[styles.label, { color }, active && styles.labelActive]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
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
    Animated.spring(x, { toValue: state.index, useNativeDriver: true, speed: 16, bounciness: 5 }).start();
  }, [state.index, x]);

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.pill,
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
        />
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
    flexDirection: 'row',
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#D0D5DD',
    paddingTop: TOP,
  },
  pill: { position: 'absolute', top: TOP, left: 0, width: PILL_W, height: PILL_H, borderRadius: PILL_H / 2, backgroundColor: colors.accentSoft },
  tab: { flex: 1, alignItems: 'center', minHeight: 50, paddingHorizontal: 2 },
  iconBox: { height: PILL_H, width: PILL_W, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: font.medium, fontSize: 11, letterSpacing: 0.1, marginTop: 4 },
  labelActive: { fontFamily: font.bold },
  dot: {
    position: 'absolute',
    top: 3,
    right: 14,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.error,
    borderWidth: 2,
    borderColor: colors.bg,
  },
});
