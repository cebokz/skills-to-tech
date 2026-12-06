/**
 * Forgot password, last step. Feeling: "a fresh start, and it's secure."
 * New password + confirm (with strength meter and a live match tick),
 * then back to Log in with the email filled in.
 */
import { useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../lib/api';
import { Screen, Field, Button, Message, Strength, haptic } from '../../components/ui';
import { colors } from '../../theme';

export default function NewPassword() {
  const { email, code } = useLocalSearchParams();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const confirmRef = useRef(null);
  const matches = confirm.length > 0 && confirm === password;

  async function onSave() {
    setError('');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (password !== confirm) return setError('The passwords do not match.');
    setLoading(true);
    try {
      await api('/auth/reset/verify', { body: { email, code, newPassword: password } });
      haptic.success();
      router.dismissTo({ pathname: '/login', params: { email, notice: 'Password updated. Log in with your new password.' } });
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen title="Create a new password" subtitle="Make it something only you would know.">
      <Message error={error} />
      <Field
        label="New password"
        icon="lock-closed-outline"
        secure
        value={password}
        onChangeText={setPassword}
        placeholder="At least 8 characters"
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        onSubmitEditing={() => confirmRef.current?.focus()}
      />
      <Strength password={password} />
      <Field
        ref={confirmRef}
        label="Confirm new password"
        icon="shield-checkmark-outline"
        secure
        value={confirm}
        onChangeText={setConfirm}
        placeholder="Type it again"
        autoCapitalize="none"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={onSave}
        hint={confirm ? (matches ? 'Passwords match' : "Doesn't match yet") : null}
        hintColor={matches ? colors.success : colors.faint}
        hintIcon={confirm ? (matches ? 'checkmark-circle' : 'ellipse-outline') : null}
      />
      <Button title="Save new password" onPress={onSave} loading={loading} />
    </Screen>
  );
}
