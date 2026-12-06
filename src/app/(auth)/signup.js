/**
 * Sign-up step 1 of 3. Feeling: "this is easy - I'm already moving forward."
 * Name, surname, username (suggested from the name, checked live with a
 * haptic tick when it's free), email, password with a strength meter.
 * Continue -> /terms (step 2: Terms and Conditions, employer sharing) ->
 * the server emails a 6-digit code -> /verify (step 3).
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { api, pendingSignup } from '../../lib/api';
import { Screen, Field, Button, Message, Strength, haptic } from '../../components/ui';
import { colors } from '../../theme';

const suggest = (first, last) =>
  `${first}${last ? '.' + last : ''}`
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 20);

export default function Signup() {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nameStatus, setNameStatus] = useState(null); // null | checking | ok | taken | invalid
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const editedUsername = useRef(false);
  const refs = { last: useRef(null), user: useRef(null), email: useRef(null), pw: useRef(null) };

  // Suggest a username from the name until the user types their own.
  useEffect(() => {
    if (!editedUsername.current) setUsername(suggest(firstName.trim(), lastName.trim()));
  }, [firstName, lastName]);

  // Check the username with the server, 400ms after typing stops.
  useEffect(() => {
    if (!username) return setNameStatus(null);
    setNameStatus('checking');
    const t = setTimeout(async () => {
      try {
        const r = await api(`/auth/username-available?username=${encodeURIComponent(username)}`, { method: 'GET' });
        const next = !r.valid ? 'invalid' : r.available ? 'ok' : 'taken';
        if (next === 'ok') haptic.select();
        setNameStatus(next);
      } catch {
        setNameStatus(null);
      }
    }, 400);
    return () => clearTimeout(t);
  }, [username]);

  const hint = {
    checking: ['Checking...', colors.faint, 'time-outline'],
    ok: [`@${username} is yours`, colors.success, 'checkmark-circle'],
    taken: ['Taken - try another', colors.error, 'close-circle'],
    invalid: ['3-20 letters, numbers, _ or .', colors.error, 'alert-circle'],
  }[nameStatus] || ['3-20 letters, numbers, _ or .', colors.faint, null];

  async function onContinue() {
    setError('');
    if (!firstName.trim() || !lastName.trim()) return setError('Please enter your name and surname.');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Please enter a valid email address.');
    // the server checks these (and sends the code) after the Terms step
    pendingSignup.details = { firstName, lastName, username, email };
    pendingSignup.email = email.trim().toLowerCase();
    pendingSignup.password = password;
    router.push('/terms');
  }

  return (
    <Screen step={1} steps={3} title="Let's get you started" subtitle="Your journey into tech begins with a few details.">
      <Message error={error} />
      <View style={styles.row}>
        <Field
          label="Name"
          style={styles.half}
          value={firstName}
          onChangeText={setFirstName}
          placeholder="Name"
          autoComplete="given-name"
          textContentType="givenName"
          returnKeyType="next"
          onSubmitEditing={() => refs.last.current?.focus()}
        />
        <Field
          ref={refs.last}
          label="Surname"
          style={styles.half}
          value={lastName}
          onChangeText={setLastName}
          placeholder="Surname"
          autoComplete="family-name"
          textContentType="familyName"
          returnKeyType="next"
          onSubmitEditing={() => refs.user.current?.focus()}
        />
      </View>
      <Field
        ref={refs.user}
        label="Username"
        icon="at"
        value={username}
        onChangeText={(v) => {
          editedUsername.current = true;
          setUsername(v.toLowerCase().replace(/\s/g, ''));
        }}
        placeholder="username"
        autoCapitalize="none"
        textContentType="username"
        hint={hint[0]}
        hintColor={hint[1]}
        hintIcon={hint[2]}
        returnKeyType="next"
        onSubmitEditing={() => refs.email.current?.focus()}
      />
      <Field
        ref={refs.email}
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
        onSubmitEditing={() => refs.pw.current?.focus()}
      />
      <Field
        ref={refs.pw}
        label="Password"
        icon="lock-closed-outline"
        secure
        value={password}
        onChangeText={setPassword}
        placeholder="At least 8 characters"
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={onContinue}
      />
      <Strength password={password} />
      <Button title="Continue" icon="arrow-forward" onPress={onContinue} loading={loading} disabled={nameStatus === 'taken'} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
});
