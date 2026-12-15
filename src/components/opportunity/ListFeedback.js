/**
 * "Do these jobs look right for you?" - one light question under the job
 * cards (owner 2026-12-09: find out how satisfied people are).
 *
 * FEELING: "they care whether this is working for me" - never a chore.
 *   - asked ONCE: after an answer it thanks them and never shows again
 *     (saved on the server: users/{uid}.listFeedback)
 *   - Yes / Not really, then a box for their own thoughts (owner
 *     2026-12-10: "they must also have a text box to add their thoughts")
 *     - Not really also offers quick reasons. Send, or Skip (just the vote).
 *   - the thank-you shows for a moment, then fades away for good (owner
 *     2026-12-10: "it must disappear after they respond")
 * Server: POST /opportunities/feedback (server/opportunity-routes.js).
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, Message, haptic } from '../ui';
import { FadeInUp } from '../motion';
import { colors, font } from '../../theme';

const REASONS = [
  ['too_senior', 'Need more experience than I have'],
  ['wrong_field', 'Not the kind of work I want'],
  ['too_few', 'Too few jobs'],
  ['too_far', 'Too far from where I live'],
  ['other', 'Something else'],
];

const THANKS_MS = 3000; // how long the thank-you stays before it fades away

export default function ListFeedback({ answered, onSend }) {
  const [step, setStep] = useState('ask'); // ask | more | thanks | gone
  const [vote, setVote] = useState(null); // 'up' | 'down'
  const [reasons, setReasons] = useState([]);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [fade] = useState(() => new Animated.Value(1));
  const alive = useRef(true);
  useEffect(() => () => (alive.current = false), []);

  // the thank-you: a moment, then fade out and remove
  useEffect(() => {
    if (step !== 'thanks') return undefined;
    const t = setTimeout(() => {
      Animated.timing(fade, { toValue: 0, duration: 450, useNativeDriver: true }).start(() => alive.current && setStep('gone'));
    }, THANKS_MS);
    return () => clearTimeout(t);
  }, [step, fade]);

  // answered (here or on another phone): only the thank-you, then nothing
  if (step === 'gone' || (answered && step !== 'thanks')) return null;

  const choose = (v) => {
    haptic.tap();
    setVote(v);
    setStep('more');
  };

  const send = async (answer) => {
    setSending(true);
    setError('');
    try {
      await onSend(answer);
      haptic.success();
      setStep('thanks');
    } catch (e) {
      setError(e.message || 'Could not send. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const toggle = (code) => {
    haptic.select();
    setReasons((r) => (r.includes(code) ? r.filter((x) => x !== code) : [...r, code]));
  };

  if (step === 'thanks')
    return (
      <FadeInUp>
        <Animated.View style={[styles.card, styles.row, { opacity: fade }]}>
          <Ionicons name="heart" size={20} color={colors.primary} />
          <Text style={styles.thanks}>Thank you - this helps us find better jobs for you.</Text>
        </Animated.View>
      </FadeInUp>
    );

  return (
    <View style={styles.card}>
      <Text style={styles.q}>Do these jobs look right for you?</Text>
      {step === 'ask' ? (
        <View style={styles.thumbs}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Yes, these jobs look right"
            disabled={sending}
            onPress={() => choose('up')}
            style={({ pressed }) => [styles.thumb, pressed && styles.pressed]}
          >
            <Ionicons name="thumbs-up-outline" size={20} color={colors.text} />
            <Text style={styles.thumbText}>Yes</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="No, these jobs don't look right"
            disabled={sending}
            onPress={() => choose('down')}
            style={({ pressed }) => [styles.thumb, pressed && styles.pressed]}
          >
            <Ionicons name="thumbs-down-outline" size={20} color={colors.text} />
            <Text style={styles.thumbText}>Not really</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {vote === 'down' ? (
            <>
              <Text style={styles.sub}>{"What's wrong? Tap any that fit (optional)."}</Text>
              <View style={styles.chips}>
                {REASONS.map(([code, label]) => {
                  const on = reasons.includes(code);
                  return (
                    <Pressable
                      key={code}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      onPress={() => toggle(code)}
                      style={[styles.chip, on && styles.chipOn]}
                    >
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : (
            <Text style={styles.sub}>Great to hear! Anything you would like to tell us? (optional)</Text>
          )}
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder={vote === 'down' ? 'Tell us more - what jobs would suit you better?' : 'Your thoughts...'}
            placeholderTextColor={colors.muted}
            multiline
            maxLength={500}
            style={styles.input}
            accessibilityLabel="Your thoughts (optional)"
          />
          <Button title="Send" loading={sending} onPress={() => send({ vote, reasons: vote === 'down' ? reasons : [], comment })} />
          <Pressable onPress={() => send({ vote })} disabled={sending} hitSlop={8}>
            <Text style={styles.skip}>Skip</Text>
          </Pressable>
        </View>
      )}
      <Message error={error} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.bg, borderRadius: 12, padding: 18, borderWidth: 1, borderColor: colors.border, gap: 12, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  q: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  sub: { fontFamily: font.regular, fontSize: 14, color: colors.muted },
  thumbs: { flexDirection: 'row', gap: 10 },
  thumb: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingVertical: 12,
  },
  pressed: { opacity: 0.6 },
  thumbText: { fontFamily: font.semibold, fontSize: 14, color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9 },
  chipOn: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { fontFamily: font.semibold, fontSize: 13, color: '#344054' },
  chipTextOn: { color: '#fff' },
  input: {
    minHeight: 72,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 12,
    fontFamily: font.regular,
    fontSize: 14,
    color: colors.text,
    textAlignVertical: 'top',
  },
  skip: { fontFamily: font.semibold, fontSize: 14, color: colors.muted, textAlign: 'center', paddingVertical: 4 },
  thanks: { flex: 1, fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: colors.text },
});
