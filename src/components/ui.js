/**
 * Shared UI for Skills to Tech. Every piece is designed feeling-first:
 *
 *   Screen      calm white page; title + subtitle rise in; optional step dots
 *               ("I can see how far I am").
 *   Field       input that glows brand-blue when focused ("it's listening"),
 *               leading icon, Show/Hide eye, hint or live status line.
 *   Button      pill (primary = glowing brand gradient / ink black / secondary / ghost) that springs under the finger + light haptic
 *               ("it responded to me").
 *   Message     error/success banner that slides in, with icon.
 *   CodeInput   6 boxes, auto-advance, paste + SMS/email autofill; shakes and
 *               buzzes on a wrong code, ripples green on a right one.
 *   Strength    4-segment password strength meter.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { colors, font, radius, shadow } from '../theme';
import { FadeInUp } from './motion';
import { BlueFill } from './brand';

export const haptic = {
  tap: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  select: () => Haptics.selectionAsync().catch(() => {}),
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  error: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}),
};

// ------------------------------------------------------------------ Screen --
export function Screen({ title, subtitle, step, steps, icon, children, header }) {
  return (
    <SafeAreaView style={s.safe} edges={header ? ['bottom'] : ['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[s.scroll, header && { paddingTop: 0, paddingHorizontal: 0 }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          {header}
          <View style={header ? s.sheet : null}>
            {steps ? (
              <FadeInUp style={s.steps}>
                {Array.from({ length: steps }, (_, i) => (
                  <View key={i} style={[s.stepDot, i < step && s.stepDone, i === step - 1 && s.stepNow]} />
                ))}
                <Text style={s.stepText}>{`Step ${step} of ${steps}`}</Text>
              </FadeInUp>
            ) : null}
            {icon ? (
              <FadeInUp style={s.iconBadge}>
                <Ionicons name={icon} size={28} color={colors.primary} />
              </FadeInUp>
            ) : null}
            {title ? (
              <FadeInUp delay={60}>
                <Text style={s.title}>{title}</Text>
              </FadeInUp>
            ) : null}
            {subtitle ? (
              <FadeInUp delay={120}>
                <Text style={s.subtitle}>{subtitle}</Text>
              </FadeInUp>
            ) : null}
            <FadeInUp delay={200}>{children}</FadeInUp>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ------------------------------------------------------------------- Field --
export const Field = forwardRef(function Field({ label, icon, secure, hint, hintColor, hintIcon, style, ...props }, ref) {
  const [hidden, setHidden] = useState(true);
  const focus = useRef(new Animated.Value(0)).current;
  const input = useRef(null);
  useImperativeHandle(ref, () => input.current);

  const to = (v) => Animated.timing(focus, { toValue: v, duration: 180, useNativeDriver: false }).start();

  return (
    <View style={[s.field, style]}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <Animated.View
        style={[
          s.inputRow,
          {
            borderColor: focus.interpolate({ inputRange: [0, 1], outputRange: [colors.border, colors.primary] }),
            backgroundColor: focus.interpolate({ inputRange: [0, 1], outputRange: [colors.field, colors.bg] }),
            shadowOpacity: focus.interpolate({ inputRange: [0, 1], outputRange: [0, 0.18] }),
          },
        ]}
      >
        {icon ? <Ionicons name={icon} size={20} color={colors.faint} style={{ marginLeft: 14 }} /> : null}
        <TextInput
          ref={input}
          style={s.input}
          placeholderTextColor={colors.faint}
          secureTextEntry={secure && hidden}
          autoCorrect={false}
          selectionColor={colors.primary}
          onFocus={() => to(1)}
          onBlur={() => to(0)}
          {...props}
        />
        {secure ? (
          <Pressable
            onPress={() => {
              haptic.select();
              setHidden((h) => !h);
            }}
            hitSlop={10}
            style={s.eye}
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
          >
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </Animated.View>
      {hint ? (
        <View style={s.hintRow}>
          {hintIcon ? <Ionicons name={hintIcon} size={14} color={hintColor || colors.muted} /> : null}
          <Text style={[s.hint, hintColor && { color: hintColor }]}>{hint}</Text>
        </View>
      ) : null}
    </View>
  );
});

// ------------------------------------------------------------------ Button --
export function Button({ title, onPress, loading, disabled, variant = 'primary', icon }) {
  const scale = useRef(new Animated.Value(1)).current;
  const spring = (v) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 50, bounciness: 0 }).start();
  const primary = variant === 'primary';
  const ghost = variant === 'ghost';
  const ink = variant === 'ink'; // solid black, no glow - the premium-minimal main button
  const off = disabled && !loading; // a solid grey button, never a see-through one
  const onDark = (primary || ink) && !off;

  const content = loading ? (
    <ActivityIndicator color={onDark ? colors.onPrimary : colors.primary} />
  ) : (
    <View style={s.btnRow}>
      <Text style={[s.btnText, { color: off ? colors.muted : onDark ? colors.onPrimary : ghost ? colors.text : colors.primary }]}>{title}</Text>
      {icon ? <Ionicons name={icon} size={18} color={off ? colors.muted : onDark ? colors.onPrimary : colors.primary} /> : null}
    </View>
  );

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={onPress}
        disabled={loading || disabled}
        onPressIn={() => {
          haptic.tap();
          spring(0.98);
        }}
        onPressOut={() => spring(1)}
        accessibilityRole="button"
      >
        <View style={[s.btnLift, primary && !off && s.primary]}>
          <View style={[s.btn, off ? s.off : ink ? s.ink : ghost ? s.ghost : primary ? null : s.secondary]}>
            {primary && !off ? <BlueFill /> : null}
            {content}
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

export function LinkText({ children, onPress, muted }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={s.link} disabled={!onPress}>
      <Text style={[s.linkText, (muted || !onPress) && { color: colors.muted }]}>{children}</Text>
    </Pressable>
  );
}

// ----------------------------------------------------------------- Message --
export function Message({ error, success }) {
  const text = error || success;
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (text) {
      v.setValue(0);
      Animated.spring(v, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 0 }).start();
    }
  }, [text, v]);
  if (!text) return null;
  return (
    <Animated.View
      style={[
        s.msg,
        { backgroundColor: error ? colors.errorSoft : colors.successSoft },
        { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }] },
      ]}
    >
      <Ionicons name={error ? 'alert-circle' : 'checkmark-circle'} size={20} color={error ? colors.error : colors.success} />
      <Text style={[s.msgText, { color: error ? colors.error : colors.success }]}>{text}</Text>
    </Animated.View>
  );
}

// --------------------------------------------------------------- CodeInput --
/**
 * status: 'idle' | 'error' | 'success'. Calls onComplete(code) at 6 digits.
 */
export function CodeInput({ value, onChange, onComplete, status = 'idle' }) {
  const input = useRef(null);
  const [focused, setFocused] = useState(true);
  const shake = useRef(new Animated.Value(0)).current;
  const pops = useRef(Array.from({ length: 6 }, () => new Animated.Value(0))).current;
  const caret = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(caret, { toValue: 0, duration: 500, useNativeDriver: true }),
        Animated.timing(caret, { toValue: 1, duration: 500, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [caret]);

  useEffect(() => {
    if (status === 'error') {
      haptic.error();
      Animated.sequence([10, -9, 7, -5, 3, 0].map((x) => Animated.timing(shake, { toValue: x, duration: 50, useNativeDriver: true }))).start();
    }
    if (status === 'success') {
      haptic.success();
      Animated.stagger(
        60,
        pops.map((p) =>
          Animated.sequence([
            Animated.timing(p, { toValue: 1, duration: 160, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.spring(p, { toValue: 0.0001, useNativeDriver: true, speed: 12 }),
          ]),
        ),
      ).start();
    }
  }, [status, shake, pops]);

  return (
    <Pressable onPress={() => input.current?.focus()}>
      <Animated.View style={[s.codeRow, { transform: [{ translateX: shake }] }]}>
        {Array.from({ length: 6 }, (_, i) => {
          const ch = value[i] || '';
          const active = focused && i === Math.min(value.length, 5) && status !== 'success';
          const border = status === 'error' ? colors.error : status === 'success' ? colors.success : active ? colors.primary : colors.border;
          return (
            <Animated.View
              key={i}
              style={[
                s.codeBox,
                { borderColor: border },
                active && { backgroundColor: colors.bg, ...shadow.card },
                status === 'success' && { backgroundColor: colors.successSoft },
                { transform: [{ scale: pops[i].interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }] },
              ]}
            >
              {ch ? (
                <Text style={[s.codeChar, status === 'success' && { color: colors.success }]}>{ch}</Text>
              ) : active ? (
                <Animated.View style={[s.caret, { opacity: caret }]} />
              ) : null}
            </Animated.View>
          );
        })}
      </Animated.View>
      <TextInput
        ref={input}
        value={value}
        onChangeText={(t) => {
          const clean = t.replace(/\D/g, '').slice(0, 6);
          if (clean.length > value.length) haptic.select();
          onChange(clean);
          if (clean.length === 6) onComplete?.(clean);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        autoFocus
        caretHidden
        style={s.hiddenInput}
      />
    </Pressable>
  );
}

// ---------------------------------------------------------------- Strength --
export function passwordScore(pw) {
  let n = 0;
  if (pw.length >= 8) n++;
  if (pw.length >= 12) n++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) n++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) n++;
  return pw.length < 8 ? Math.min(n, 1) : Math.max(n, 1);
}

export function Strength({ password }) {
  if (!password) return null;
  const score = passwordScore(password);
  const meta = [
    ['Too short', colors.error],
    ['Okay', '#F79009'],
    ['Good', '#2E90FA'],
    ['Strong', colors.success],
    ['Very strong', colors.success],
  ][password.length < 8 ? 0 : score];
  return (
    <View style={s.strength}>
      <View style={s.bars}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[s.bar, { backgroundColor: i < Math.max(score, 1) ? meta[1] : colors.border }]} />
        ))}
      </View>
      <Text style={[s.strengthText, { color: meta[1] }]}>{meta[0]}</Text>
    </View>
  );
}

// ------------------------------------------------------------------ styles --
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 64, paddingBottom: 32 },
  sheet: {
    flex: 1,
    backgroundColor: colors.bg,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    marginTop: -32,
    paddingHorizontal: 20,
    paddingTop: 30,
  },
  steps: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 18 },
  stepDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
  stepDone: { backgroundColor: colors.primary },
  stepNow: { width: 24 },
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  stepText: { fontFamily: font.semibold, fontSize: 13, color: colors.muted, marginLeft: 6 },
  title: { fontFamily: font.extrabold, color: colors.text, fontSize: 22, letterSpacing: -0.6, marginBottom: 6 },
  subtitle: { fontFamily: font.regular, color: colors.muted, fontSize: 15, lineHeight: 22, marginBottom: 26 },
  field: { marginBottom: 16 },
  label: { fontFamily: font.semibold, color: colors.text, fontSize: 14, marginBottom: 8 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 16,
    shadowColor: colors.primary,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  input: { flex: 1, fontFamily: font.medium, color: colors.text, fontSize: 15, paddingHorizontal: 12, paddingVertical: 16 },
  eye: { paddingHorizontal: 14 },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  hint: { fontFamily: font.medium, color: colors.muted, fontSize: 13 },
  btnLift: { borderRadius: radius.control },
  btn: { overflow: 'hidden', borderRadius: radius.control, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  primary: { backgroundColor: colors.primary, ...shadow.glow },
  btnRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  secondary: { backgroundColor: colors.primarySoft },
  off: { backgroundColor: '#DDE4EF' },
  ink: { backgroundColor: colors.text },
  ghost: { borderWidth: 1.5, borderColor: colors.border },
  btnText: { fontFamily: font.bold, fontSize: 15, letterSpacing: 0.2 },
  link: { alignItems: 'center', paddingVertical: 14 },
  linkText: { fontFamily: font.semibold, color: colors.primary, fontSize: 14 },
  msg: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, padding: 14, marginBottom: 16 },
  msgText: { flex: 1, fontFamily: font.semibold, fontSize: 14, lineHeight: 20 },
  codeRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 24 },
  codeBox: {
    width: 48,
    height: 60,
    borderRadius: 10,
    borderWidth: 1.5,
    backgroundColor: colors.field,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeChar: { fontFamily: font.bold, fontSize: 21, color: colors.text },
  caret: { width: 2, height: 26, borderRadius: 1, backgroundColor: colors.primary },
  hiddenInput: { position: 'absolute', opacity: 0, width: 1, height: 1 },
  strength: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: -6, marginBottom: 16 },
  bars: { flex: 1, flexDirection: 'row', gap: 6 },
  bar: { flex: 1, height: 5, borderRadius: 3 },
  strengthText: { fontFamily: font.semibold, fontSize: 13, minWidth: 74, textAlign: 'right' },
});
