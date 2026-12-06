/**
 * Forgot password. Feeling: "no stress - this happens, we've got you."
 * Enter email -> server emails a code -> /verify (mode=reset).
 */
import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../lib/api';
import { Screen, Field, Button, Message, haptic } from '../../components/ui';

export default function Forgot() {
  const params = useLocalSearchParams();
  const [email, setEmail] = useState(params.email || '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSend() {
    setError('');
    const clean = email.trim().toLowerCase();
    if (!clean) return setError('Please enter your email.');
    setLoading(true);
    try {
      await api('/auth/reset/start', { body: { email: clean }, timeout: 45000 });
      router.push({ pathname: '/verify', params: { mode: 'reset', email: clean } });
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen icon="key-outline" title="Forgot your password?" subtitle="It happens to everyone. Enter your email and we'll send you a code to set a new one.">
      <Message error={error} />
      <Field
        label="Email"
        icon="mail-outline"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={onSend}
      />
      <View style={{ height: 8 }} />
      <Button title="Send me a code" icon="paper-plane-outline" onPress={onSend} loading={loading} />
    </Screen>
  );
}
