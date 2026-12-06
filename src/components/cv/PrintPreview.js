/**
 * "Share my CV" preview - the CV prints out of the phone.
 *
 * Feeling: "it's real - a finished document, ready to hand over."
 * The screen dims; a printer slot appears near the bottom; the A4 page feeds
 * UP out of the slot (soft printer-feed haptic ticks), overshoots a touch and
 * settles (the page takes the space left above the buttons, so they never
 * overlap). The page can be scrolled to check it, then "Send PDF" opens the
 * phone's share sheet (WhatsApp, email...).
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button, haptic } from '../ui';
import CvDocument from './CvDocument';
import { colors, font } from '../../theme';

const { width: W } = Dimensions.get('window');

/**
 * solid: an opaque navy backdrop with a heading and a close button, so the
 * screen behind (e.g. In progress with its Apply buttons) never shows through.
 * Used for the tailored CV on In progress; My CV keeps the see-through dim.
 */
export default function PrintPreview({ visible, onClose, onSend, sending, doc, solid = false, heading = '' }) {
  const insets = useSafeAreaInsets();
  const feed = useRef(new Animated.Value(0)).current; // 0 = inside the printer, 1 = fully out
  const dim = useRef(new Animated.Value(0)).current;
  const PAGE_W = W - 40;
  // The page gets only the space left after the buttons below it (measured),
  // so the page and the buttons can never overlap on any phone size.
  const [PAGE_H, setPageH] = useState(0);

  useEffect(() => {
    if (!visible) return;
    feed.setValue(0);
    dim.setValue(0);
    Animated.timing(dim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    Animated.sequence([
      Animated.delay(180),
      Animated.timing(feed, { toValue: 1.04, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(feed, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 6 }),
    ]).start(() => haptic.success());
    // printer-feed ticks
    const ticks = [200, 420, 640, 860].map((ms) => setTimeout(() => haptic.select(), ms));
    return () => ticks.forEach(clearTimeout);
  }, [visible, feed, dim]);

  if (!doc) return null;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[styles.dim, solid && styles.solid, { opacity: dim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close preview" />
      </Animated.View>

      <View style={[styles.stage, { paddingTop: insets.top + 20 }]} pointerEvents="box-none">
        {solid ? (
          <View style={[styles.top, { width: PAGE_W }]}>
            <Text style={styles.heading} numberOfLines={2}>
              {heading || 'Your CV'}
            </Text>
            <Pressable onPress={onClose} style={styles.x} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={22} color="#fff" />
            </Pressable>
          </View>
        ) : null}
        {/* The page window: content above the slot is visible, the rest is "inside the printer" */}
        <View
          style={[styles.window, { width: PAGE_W, maxHeight: PAGE_W * 1.414 /* A4 */ }]}
          onLayout={(e) => setPageH(Math.round(e.nativeEvent.layout.height))}
        >
          <Animated.View
            style={[
              styles.page,
              {
                width: PAGE_W,
                height: PAGE_H,
                transform: [{ translateY: feed.interpolate({ inputRange: [0, 1], outputRange: [PAGE_H, 0] }) }],
              },
            ]}
          >
            <ScrollView contentContainerStyle={{ padding: 22 }} showsVerticalScrollIndicator={false}>
              <CvDocument {...doc} />
            </ScrollView>
          </Animated.View>
        </View>
        {/* The printer slot the page comes out of */}
        <Animated.View style={[styles.slot, { width: PAGE_W + 24, opacity: dim }]} />

        <Animated.View
          style={[
            styles.actions,
            { paddingBottom: Math.max(insets.bottom, 16), opacity: feed.interpolate({ inputRange: [0, 0.8, 1], outputRange: [0, 0, 1] }) },
          ]}
        >
          <Text style={styles.ready}>Your CV is ready to send</Text>
          <Button title="Send PDF" icon="paper-plane-outline" loading={sending} onPress={onSend} />
          <Pressable onPress={onClose} style={styles.close} hitSlop={8}>
            <Text style={styles.closeText}>Not now</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(11,11,15,0.55)' },
  solid: { backgroundColor: '#0B0F1E' },
  stage: { flex: 1, alignItems: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  heading: { flex: 1, fontFamily: font.bold, fontSize: 17, lineHeight: 22, color: '#fff' },
  x: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  window: { flex: 1, overflow: 'hidden', borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  page: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
  },
  slot: { height: 6, borderRadius: 3, backgroundColor: '#1D2939', marginTop: -1 },
  actions: { width: W - 40, marginTop: 18 },
  ready: { fontFamily: font.semibold, fontSize: 14, color: 'rgba(255,255,255,0.85)', textAlign: 'center', marginBottom: 14 },
  close: { alignItems: 'center', paddingVertical: 14 },
  closeText: { fontFamily: font.semibold, fontSize: 15, color: 'rgba(255,255,255,0.8)' },
});
