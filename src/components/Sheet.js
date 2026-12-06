/**
 * Bottom sheet: a white card that slides up over a dimmed screen.
 * - Tap the dimmed area to close the sheet.
 * - The keyboard can always be dismissed: a "Done" button appears at the top
 *   while it's open, tapping empty space in the sheet hides it, and dragging
 *   the content down hides it.
 * - Keyboard: the sheet sits right on top of it, with no see-through gap.
 *   We lift it ourselves by exactly the part of the keyboard the window
 *   didn't already make room for (Android may resize the window, iOS
 *   doesn't), and the card's white continues below its bottom edge, so the
 *   page behind can never show between the sheet and the keyboard.
 */
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, font } from '../theme';

export default function Sheet({ visible, onClose, children }) {
  const insets = useSafeAreaInsets();
  const [kb, setKb] = useState(0); // keyboard height, 0 = hidden
  const keyboard = kb > 0;
  const full = useRef(0); // the sheet area's height with no keyboard
  const [areaH, setAreaH] = useState(0);
  // lift = keyboard height minus what the window already gave up for it
  const lift = keyboard ? Math.max(0, kb - Math.max(0, full.current - areaH)) : 0;

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => setKb(e.endCoordinates?.height || 0));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKb(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const close = () => {
    Keyboard.dismiss();
    onClose?.();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <View
        style={styles.root}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          // the tallest it has been = its height with no keyboard. (Android shrinks the
          // window BEFORE keyboardDidShow fires, so "no keyboard yet" is not reliable:
          // that made us lift by the whole keyboard again - a white gap above it.)
          if (!keyboard) full.current = Math.max(full.current, h);
          setAreaH(h);
        }}
      >
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close" />
        <View style={{ marginBottom: lift }}>
          {/* white below the card: nothing see-through between sheet and keyboard */}
          <View style={styles.under} pointerEvents="none" />
          <View
            style={[
              styles.card,
              { paddingBottom: keyboard ? 8 : Math.max(insets.bottom, 16) },
              areaH ? { maxHeight: Math.max(200, areaH - lift - insets.top - 12) } : null,
            ]}
          >
            <View style={styles.top}>
              <View style={styles.grabber} />
              {keyboard ? (
                <Pressable onPress={Keyboard.dismiss} hitSlop={12} style={styles.done} accessibilityLabel="Hide keyboard">
                  <Text style={styles.doneText}>Done</Text>
                </Pressable>
              ) : null}
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ padding: 22, paddingTop: 4 }}
            >
              {/* Tapping any empty space hides the keyboard */}
              <Pressable onPress={Keyboard.dismiss} accessible={false}>
                {children}
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(11,11,15,0.35)' },
  card: { backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '90%' },
  under: { position: 'absolute', left: 0, right: 0, top: 40, height: 2000, backgroundColor: colors.bg },
  top: { height: 34, alignItems: 'center', justifyContent: 'center' },
  grabber: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border },
  done: { position: 'absolute', right: 20, top: 6 },
  doneText: { fontFamily: font.bold, fontSize: 16, color: colors.primary },
});
