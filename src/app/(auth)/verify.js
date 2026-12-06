/**
 * Enter the 6-digit email code. Feeling: "almost there."
 * Six boxes; submits by itself on the 6th digit. Wrong code -> boxes shake
 * and the phone buzzes. Right code -> boxes ripple green + success haptic.
 *   mode=signup -> account is created, then back to Log in.
 *   mode=reset  -> on to /new-password.
 * "Send a new code" unlocks after 45 seconds (matches the server).
 */
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { api, pendingSignup } from '../../lib/api';
import { Screen, Button, LinkText, Message, CodeInput } from '../../components/ui';
import { colors, font } from '../../theme';

const RESEND_SECONDS = 45;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export default function Verify() {
  const { mode, email } = useLocalSearchParams();
  const signup = mode === 'signup';
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [left, setLeft] = useState(RESEND_SECONDS);

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  async function onVerify(value = code) {
    if (loading) return;
    setError('');
    if (value.length !== 6) return setError('Please enter the 6-digit code.');
    setLoading(true);
    setStatus('idle');
    try {
      if (signup) {
        await api('/auth/signup/verify', {
          body: {
            email,
            code: value,
            password: pendingSignup.password,
            agreeTerms: pendingSignup.agreeTerms === true,
            shareWithEmployers: pendingSignup.shareWithEmployers === true,
          },
        });
        pendingSignup.password = '';
      } else {
        await api('/auth/reset/check', { body: { email, code: value } });
      }
      setStatus('success');
      await wait(750); // let the green ripple play
      if (signup) {
        router.dismissTo({ pathname: '/login', params: { email, notice: "You're in! Log in to begin your journey." } });
      } else {
        router.push({ pathname: '/new-password', params: { email, code: value } });
      }
    } catch (e) {
      setStatus('error');
      setError(e.message);
      setCode('');
    } finally {
      setLoading(false);
    }
  }

  async function onResend() {
    setError('');
    setNotice('');
    if (signup) return router.back(); // details are needed again to re-send
    try {
      await api('/auth/reset/start', { body: { email }, timeout: 45000 });
      setNotice('A new code is on its way.');
      setLeft(RESEND_SECONDS);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <Screen step={signup ? 3 : undefined} steps={signup ? 3 : undefined} title="Check your inbox" subtitle="We sent a 6-digit code to">
      <View style={styles.emailChip}>
        <Ionicons name="mail" size={16} color={colors.primary} />
        <Text style={styles.emailText} numberOfLines={1}>
          {email}
        </Text>
      </View>
      <Message error={error} success={notice} />
      <CodeInput
        value={code}
        onChange={(v) => {
          if (status !== 'idle') setStatus('idle');
          setCode(v);
        }}
        onComplete={onVerify}
        status={status}
      />
      <Button title={signup ? 'Create my account' : 'Continue'} onPress={() => onVerify()} loading={loading} disabled={code.length !== 6} />
      {left > 0 ? (
        <LinkText>{`Didn't get it? Send again in ${left}s`}</LinkText>
      ) : (
        <LinkText onPress={onResend}>{signup ? 'Send a new code (go back)' : 'Send a new code'}</LinkText>
      )}
      <Text style={styles.spam}>Can't see it? Check your spam folder.</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  emailChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    backgroundColor: colors.primarySoft,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: -16,
    marginBottom: 26,
    maxWidth: '100%',
  },
  emailText: { fontFamily: font.semibold, color: colors.primary, fontSize: 15, flexShrink: 1 },
  spam: { fontFamily: font.regular, color: colors.faint, fontSize: 13, textAlign: 'center' },
});
