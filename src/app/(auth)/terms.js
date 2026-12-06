/**
 * Sign-up step 2 of 3: the Terms and Conditions (owner 2026-12-05: "they must
 * accept Ts and Cs there and share with employers is requested there").
 * Continue -> the server checks the details and emails a 6-digit code -> /verify.
 * The choices travel in pendingSignup and are saved when the account is made.
 */
import { useState } from 'react';
import { router } from 'expo-router';
import { api, pendingSignup } from '../../lib/api';
import { Screen, Button, Message, haptic } from '../../components/ui';
import TermsConsent from '../../components/TermsConsent';

export default function Terms() {
  const [agree, setAgree] = useState(false);
  const [share, setShare] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onContinue() {
    setError('');
    if (!agree) {
      haptic.error();
      return setError('Please tick "I agree" to continue.');
    }
    const d = pendingSignup.details;
    if (!d) return router.back();
    setLoading(true);
    try {
      await api('/auth/signup/start', { body: d, timeout: 45000 });
      pendingSignup.agreeTerms = true;
      pendingSignup.shareWithEmployers = share;
      router.push({ pathname: '/verify', params: { mode: 'signup', email: pendingSignup.email } });
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen step={2} steps={3} title="Terms and Conditions" subtitle="The main points, in plain words. Please read and agree to continue.">
      <Message error={error} />
      <TermsConsent agree={agree} onAgree={setAgree} share={share} onShare={setShare} />
      <Button title="Agree and continue" icon="arrow-forward" onPress={onContinue} loading={loading} disabled={!agree} />
    </Screen>
  );
}
