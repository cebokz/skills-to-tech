/**
 * Accounts made before sign-up asked for the Terms (owner 2026-12-05) see the
 * same agreement once, full screen, before using the app. Can't be skipped:
 * agree, or log out. Shown only once the server says it's missing, so an
 * older server (no /account) never blocks anyone.
 */
import { useState } from 'react';
import { Modal, Text } from 'react-native';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useCv } from '../lib/cv-context';
import { clearCache } from '../lib/disk-cache';
import { Screen, Button, Message, haptic } from './ui';
import TermsConsent from './TermsConsent';
import { colors, font } from '../theme';

export default function TermsGate() {
  const { account, acceptTerms } = useCv();
  const [agree, setAgree] = useState(false);
  const [share, setShare] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const show = !!account && 'termsAcceptedAt' in account && !account.termsAcceptedAt;

  async function onContinue() {
    setError('');
    setLoading(true);
    try {
      await acceptTerms(share);
      haptic.success();
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal visible={show} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => {}}>
      <Screen title="Our Terms and Conditions" subtitle="We've added Terms and Conditions. Please read the main points and agree to keep using the app.">
        <Message error={error} />
        <TermsConsent agree={agree} onAgree={setAgree} share={share} onShare={setShare} />
        <Button title="Agree and continue" icon="arrow-forward" onPress={onContinue} loading={loading} disabled={!agree} />
        <Text
          onPress={() => (clearCache(auth.currentUser?.uid), signOut(auth))}
          style={{ fontFamily: font.semibold, fontSize: 14, color: colors.muted, textAlign: 'center', marginTop: 18, padding: 6 }}
        >
          {"I don't agree - log out"}
        </Text>
      </Screen>
    </Modal>
  );
}
