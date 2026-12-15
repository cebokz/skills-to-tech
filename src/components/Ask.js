/**
 * The app's own pop-up card, in place of the phone's alert box (owner 2026-12-15: the permission pop-ups,
 * e.g. "Share my CV with recruiters", "look awful"). Same call as Alert.alert, so swapping is one word:
 *
 *   ask(title, message, [{ text, style?: 'cancel' | 'destructive', onPress? }])
 *
 * DESIGN (glass house): a white card in the middle of a dimmed screen, title, plain words, and the
 * buttons stacked full width so long labels never squash:
 *   - the main choice (the last plain button)  solid brand blue
 *   - other plain buttons                      soft grey
 *   - destructive                              red words on a soft red - shape and words, not colour alone
 *   - cancel                                   plain text at the bottom
 * Tap outside or Android back = cancel (only when there is a cancel, or a single OK).
 * <AskHost /> is mounted once in app/_layout.js; before it mounts, ask() falls back to Alert.alert.
 */
import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BlueFill } from './brand';
import { haptic } from './ui';
import { colors, font, radius } from '../theme';

let push = null;

export function ask(title, message, buttons = [{ text: 'OK' }]) {
  if (!push) return Alert.alert(title, message, buttons);
  push({ title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] });
}

export function AskHost() {
  const [queue, setQueue] = useState([]);
  const cur = queue[0] || null;
  const [pop] = useState(() => new Animated.Value(0));
  const busy = useRef(false);

  useEffect(() => {
    push = (item) => setQueue((q) => [...q, item]);
    return () => {
      push = null;
    };
  }, []);

  useEffect(() => {
    if (!cur) return;
    busy.current = false;
    pop.setValue(0);
    Animated.timing(pop, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [cur, pop]);

  if (!cur) return null;
  const btns = cur.buttons;
  const cancel = btns.find((b) => b.style === 'cancel');
  const others = btns.filter((b) => b !== cancel);
  const plain = others.filter((b) => b.style !== 'destructive');
  const main = plain[plain.length - 1];
  // main choice first, then the rest, destructive after, cancel last
  const order = [...(main ? [main] : []), ...plain.filter((b) => b !== main), ...others.filter((b) => b.style === 'destructive')];
  const dismissable = !!cancel || btns.length === 1;

  const choose = (b) => {
    if (busy.current) return;
    busy.current = true;
    haptic.tap();
    Animated.timing(pop, { toValue: 0, duration: 140, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => {
      setQueue((q) => q.slice(1));
      b?.onPress?.();
    });
  };
  const close = () => dismissable && choose(cancel || btns[0]);

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={close}>
      <Animated.View style={[styles.dim, { opacity: pop }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel={dismissable ? 'Close' : undefined} />
        <Animated.View
          style={[styles.card, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }]}
          accessibilityViewIsModal
          accessibilityRole="alert"
        >
          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ paddingBottom: 4 }} showsVerticalScrollIndicator={false} bounces={false}>
            {cur.title ? <Text style={styles.title}>{cur.title}</Text> : null}
            {cur.message ? <Text style={styles.message}>{cur.message}</Text> : null}
          </ScrollView>
          <View style={styles.btns}>
            {order.map((b, i) => {
              const isMain = b === main;
              const bad = b.style === 'destructive';
              return (
                <Pressable
                  key={`${b.text}-${i}`}
                  onPress={() => choose(b)}
                  style={({ pressed }) => [styles.btn, isMain ? styles.btnMain : bad ? styles.btnBad : styles.btnSoft, pressed && { opacity: 0.8 }]}
                  accessibilityRole="button"
                >
                  {isMain ? <BlueFill /> : null}
                  <Text style={[styles.btnText, isMain && { color: '#fff' }, bad && { color: '#B42318' }]}>{b.text}</Text>
                </Pressable>
              );
            })}
            {cancel ? (
              <Pressable onPress={() => choose(cancel)} style={({ pressed }) => [styles.cancel, pressed && { opacity: 0.6 }]} accessibilityRole="button">
                <Text style={styles.cancelText}>{cancel.text}</Text>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: { flex: 1, backgroundColor: 'rgba(12,16,24,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 400, backgroundColor: '#fff', borderRadius: 20, padding: 22, paddingBottom: 14 },
  title: { fontFamily: font.semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.4, color: colors.text },
  message: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: '#475467', marginTop: 8 },
  btns: { marginTop: 18, gap: 8 },
  btn: { minHeight: 48, borderRadius: radius.control, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  btnMain: { backgroundColor: colors.primary },
  btnSoft: { backgroundColor: 'rgba(23,26,32,0.06)' },
  btnBad: { backgroundColor: '#FEF3F2' },
  btnText: { fontFamily: font.semibold, fontSize: 15, color: colors.text, textAlign: 'center' },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontFamily: font.medium, fontSize: 15, color: colors.muted },
});
