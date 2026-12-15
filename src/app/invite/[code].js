/**
 * "xyz has invited you to be their accountability partner" - for EVERYONE,
 * signed in or not (owner 2026-12-10).
 *
 * How people get here: an invite link (/i/<code>, server/partner-routes.js)
 * -> skillstotech://invite/<code> -> +native-intent.js -> here. Or, when the
 * app was installed from the link on Android, the first open brings them here
 * after they tap the link again once installed.
 *
 *   signed out -> "Create my free profile" / "Log in" park the invite;
 *                 (app)/_layout accepts it as soon as they're signed in and
 *                 opens My friends (swipe left from My CV).
 *   signed in  -> "Accept" links the two of you, then My friends.
 *
 * FEELING: "someone I know wants us to do this together."
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { setPendingInvite } from '../../lib/invite';
import { Button, LinkText, Message, haptic } from '../../components/ui';
import { FadeInUp } from '../../components/motion';
import { NightCard, PageGlow } from '../../components/brand';
import ScreenHeader from '../../components/ScreenHeader';
import { brand, colors, font, shadow } from '../../theme';

const POINTS = [
  ['briefcase-outline', (n) => `See the tech jobs ${n} is going for`],
  ['school-outline', () => 'See the courses they still need to finish'],
  ['hourglass-outline', () => 'Count down the days to each closing date'],
  ['people-outline', (n) => `${n} sees yours too - keep each other going`],
];

export default function Invite() {
  const code = String(useLocalSearchParams().code || '').toUpperCase();
  const { user } = useAuth();
  const [name, setName] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const parked = useRef(false);

  useEffect(() => {
    if (!code) return;
    api(`/i/${encodeURIComponent(code)}/info`, { method: 'GET' })
      .then((r) => setName(r.name))
      .catch((e) => setError(e.message));
  }, [code]);

  // Signed in after tapping "Create my free profile" here: (app)/_layout accepts.
  useEffect(() => {
    if (user && parked.current) router.replace('/');
  }, [user]);

  const join = (to) => {
    haptic.tap();
    parked.current = true;
    setPendingInvite(code);
    router.push(to);
  };

  async function accept() {
    setBusy(true);
    setError('');
    try {
      await api('/partners/accept', { body: { code }, token: await user.getIdToken() });
      haptic.success();
      router.replace('/?page=friends');
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  const who = name || 'Your friend';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <PageGlow />
      <ScreenHeader title="Invite" fallback={user ? '/' : '/login'} />
      {name === null && !error ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 60 }} />
      ) : name === null ? (
        <View style={{ padding: 20, gap: 16 }}>
          <Message error={error} />
          <Button title={user ? 'Go to my profile' : 'Create my free profile'} onPress={() => router.replace(user ? '/' : '/signup')} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <FadeInUp>
            <NightCard style={shadow.night}>
              <View style={styles.badge}>
                <Ionicons name="people" size={26} color={brand.gold} />
              </View>
              <Text style={styles.eyebrow}>ACCOUNTABILITY PARTNER</Text>
              <Text style={styles.title}>
                {`${who} has invited you to be their `}
                <Text style={{ color: brand.gold }}>accountability partner.</Text>
              </Text>
              <Text style={styles.sub}>Keep each other going on the way to a tech job.</Text>
            </NightCard>
          </FadeInUp>

          <FadeInUp delay={80}>
            <View style={[styles.card, shadow.card]}>
              {POINTS.map(([icon, text]) => (
                <View key={icon} style={styles.row}>
                  <Ionicons name={icon} size={20} color={colors.primary} />
                  <Text style={styles.item}>{text(who)}</Text>
                </View>
              ))}
            </View>
          </FadeInUp>

          <FadeInUp delay={140}>
            <View style={[styles.card, styles.cta, shadow.card]}>
              <Message error={error} />
              {user ? (
                <Button title={`Accept - be ${who}'s partner`} onPress={accept} loading={busy} />
              ) : (
                <>
                  <Text style={styles.ctaText}>Create your free profile to accept. It takes a minute.</Text>
                  <Button title="Create my free profile" onPress={() => join('/signup')} />
                  <LinkText onPress={() => join('/login')}>I already have an account - Log in</LinkText>
                </>
              )}
            </View>
          </FadeInUp>

          <FadeInUp delay={200}>
            <View style={styles.footer}>
              <Ionicons name="lock-closed-outline" size={16} color={colors.muted} />
              <Text style={styles.footerText}>Partners only see job titles, courses and closing dates - never your CV or contact details. You can remove a partner at any time.</Text>
            </View>
          </FadeInUp>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 16, paddingBottom: 48, gap: 14 },
  badge: {
    width: 52,
    height: 52,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    marginBottom: 16,
  },
  eyebrow: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.6, color: colors.accentOnDark },
  title: { fontFamily: font.extrabold, fontSize: 21, lineHeight: 26, color: '#fff', letterSpacing: -0.8, marginTop: 10 },
  sub: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.78)', marginTop: 10 },
  card: { backgroundColor: colors.bg, borderRadius: 12, padding: 20, gap: 14 },
  cta: { gap: 12, borderWidth: 1, borderColor: brand.gold },
  ctaText: { fontFamily: font.regular, fontSize: 14, lineHeight: 21, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  item: { flex: 1, fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: colors.text },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  footerText: { flex: 1, fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.muted },
});
