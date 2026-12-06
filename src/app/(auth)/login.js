/**
 * Log in. Feeling: "welcome home - I belong here."
 * Brand sky (Hero) on top, a white sheet rises over it with the form.
 * Login itself goes straight to Firebase Auth (email + password).
 */
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth, friendlyAuthError } from '../../lib/firebase';
import { Screen, Field, Button, Message, haptic } from '../../components/ui';
import Hero from '../../components/Hero';
import { APP_NAME, TAGLINE } from '../../config';
import { colors, font } from '../../theme';

export default function Login() {
  // After sign-up or a password reset we arrive here with the email filled in.
  const params = useLocalSearchParams();
  const [email, setEmail] = useState(params.email || '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef(null);

  async function onLogin() {
    setError('');
    if (!email.trim() || !password) return setError('Please enter your email and password.');
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      haptic.success();
      // The root layout sees the new user and switches to the home screen.
    } catch (e) {
      haptic.error();
      setError(friendlyAuthError(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen header={<Hero height={300} title={APP_NAME} tagline={TAGLINE} />} title="Welcome back" subtitle="Pick up right where you left off.">
      <Message success={params.notice} error={error} />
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
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <Field
        ref={passwordRef}
        label="Password"
        icon="lock-closed-outline"
        secure
        value={password}
        onChangeText={setPassword}
        placeholder="Your password"
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={onLogin}
        style={{ marginBottom: 6 }}
      />
      <Pressable onPress={() => router.push({ pathname: '/forgot', params: { email } })} hitSlop={10} style={styles.forgot}>
        <Text style={styles.forgotText}>Forgot password?</Text>
      </Pressable>

      <Button title="Log in" icon="arrow-forward" onPress={onLogin} loading={loading} />

      <View style={styles.divider}>
        <View style={styles.line} />
        <Text style={styles.or}>New here?</Text>
        <View style={styles.line} />
      </View>
      <Button title="Create your account" variant="secondary" onPress={() => router.push('/signup')} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  forgot: { alignSelf: 'flex-end', paddingVertical: 8, marginBottom: 16 },
  forgotText: { fontFamily: font.semibold, color: colors.primary, fontSize: 14 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 22 },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { fontFamily: font.medium, color: colors.faint, fontSize: 13 },
});
