/**
 * Settings - in the app's own look (owner 2026-12-05: "Apple ready, but it
 * doesn't have to look like an iPhone"). Brand cards, soft blue icons, plain
 * words. Everything the App Store and Play Store check for is here:
 *
 *   [ dark card ]  avatar · name · email
 *   YOUR OPPORTUNITIES  Share my CV with recruiters  (opt-in, asks first,
 *                       explained in place, the date you said yes)
 *   NOTIFICATIONS       Job emails
 *   PRIVACY             AI processing (what is sent, how to withdraw)
 *                       Privacy Policy · Terms and Conditions
 *   HELP                Help and questions · Email support
 *   ACCOUNT             Log out
 *                       Delete my account  - Apple 5.1.1(v): in-app deletion
 *   Skills to Tech · Version 1.0.0 (1)
 *
 * Pages: server account-routes.js (/account/legal/privacy|terms|support).
 */
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { ask } from '../../../components/Ask';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';
import { signOut } from 'firebase/auth';
import { auth } from '../../../lib/firebase';
import { useAuth } from '../../../lib/auth-context';
import { useCv } from '../../../lib/cv-context';
import { clearCache } from '../../../lib/disk-cache';
import { api } from '../../../lib/api';
import { Message, haptic } from '../../../components/ui';
import { FadeInUp } from '../../../components/motion';
import { APP_NAME, SUPPORT_EMAIL, legalUrl } from '../../../config';
import { colors, font } from '../../../theme';
import PageHeader from '../../../components/PageHeader';
import { TAB_BAR_SPACE } from '../../../components/TabBar';
import { useTabTop } from '../../../lib/nav';

const open = (page) => WebBrowser.openBrowserAsync(legalUrl(page), { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET }).catch(() => {});
const longDate = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

function Section({ title, note, children, delay = 0 }) {
  return (
    <FadeInUp delay={delay} style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View>{children}</View>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </FadeInUp>
  );
}

/** One line in a card. A row with a switch toggles when tapped anywhere. */
function Row({ icon, label, sub, value, onPress, toggle, danger, busy }) {
  const tone = danger ? colors.error : colors.text;
  const body = (
    <>
      <View style={styles.icon}>
        <Ionicons name={icon} size={22} color={tone} />
      </View>
      <View style={styles.rowText}>
        <Text style={[styles.label, danger && { color: colors.error }]}>{label}</Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
      {value ? <Text style={styles.value}>{value.text}</Text> : null}
      {busy ? (
        <ActivityIndicator size="small" color={colors.muted} />
      ) : toggle ? (
        <Switch
          value={toggle.on}
          onValueChange={toggle.onChange}
          disabled={toggle.disabled}
          trackColor={{ true: colors.primary, false: colors.border }}
          thumbColor="#fff"
          ios_backgroundColor={colors.border}
          accessibilityLabel={label}
        />
      ) : onPress && !danger ? (
        <Ionicons name="chevron-forward" size={18} color={colors.faint} />
      ) : null}
    </>
  );
  const press = toggle ? () => !toggle.disabled && toggle.onChange(!toggle.on) : onPress;
  return (
    <Pressable
      onPress={press ? () => (toggle ? null : haptic.tap(), press()) : undefined}
      disabled={!press || busy}
      style={({ pressed }) => [styles.row, pressed && press && { opacity: 0.5 }]}
      accessibilityRole={toggle ? 'switch' : 'button'}
      accessibilityState={toggle ? { checked: toggle.on } : undefined}
      accessibilityLabel={sub ? `${label}. ${sub}` : label}
    >
      {body}
    </Pressable>
  );
}

export default function Settings() {
  const { user } = useAuth();
  const { account, setEmailAlerts, setShareWithEmployers } = useCv();
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const scroller = useRef(null);
  useTabTop('settings', scroller);
  const name = user?.displayName || '';
  const initials =
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('') || '?';
  const version = Constants.expoConfig?.version || '1.0.0';
  const build = Constants.expoConfig?.ios?.buildNumber || Constants.expoConfig?.android?.versionCode;
  const emailsOn = account?.emailAlerts !== false;
  const consent = account?.aiConsentAt;
  const sharing = account?.shareWithEmployers === true;
  const [sharingBusy, setSharingBusy] = useState(false);

  async function toggleEmails(on) {
    setError('');
    haptic.select();
    try {
      await setEmailAlerts(on);
    } catch (e) {
      setError(e.message);
    }
  }

  async function saveSharing(on) {
    setError('');
    setSharingBusy(true);
    try {
      await setShareWithEmployers(on);
      haptic.success();
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setSharingBusy(false);
    }
  }

  // POPIA: opt-in must be informed - say exactly what is shared, then ask
  function toggleSharing(on) {
    haptic.select();
    if (!on) {
      return ask(
        'Stop sharing your CV?',
        'We will stop sharing your CV with recruiters from now on. Recruiters who already have it may still contact you.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Stop sharing', style: 'destructive', onPress: () => saveSharing(false) },
        ],
      );
    }
    ask(
      'Share your CV with recruiters?',
      "If you say yes, recruiters and employers we invite can find you, see your skills and the courses you're doing, and open your CV with your name, email and phone. They may contact you directly. An AI helps them rank people, without your contact details.\n\nThis is your choice. You can turn it off here at any time.",
      [
        { text: 'Read the terms', onPress: () => open('terms') },
        { text: 'Not now', style: 'cancel' },
        { text: 'Yes, share', onPress: () => saveSharing(true) },
      ],
    );
  }

  function aboutAi() {
    ask(
      'AI processing',
      consent
        ? `You agreed on ${new Date(consent).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}. We send the text of your CV and certificates to an AI service (DeepSeek) to find your skills, check certificates and tailor your CV.\n\nTo withdraw, delete your CV (My CV → Delete my CV) or your account.`
        : 'We ask before your first CV upload. Until you agree, nothing is sent to the AI service.',
      [
        { text: 'Privacy Policy', onPress: () => open('privacy') },
        { text: 'OK', style: 'cancel' },
      ],
    );
  }

  function emailSupport() {
    Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`${APP_NAME} help`)}`).catch(() =>
      ask('Email support', `Please email us at ${SUPPORT_EMAIL}`),
    );
  }

  function logOut() {
    ask('Log out?', 'You can log in again any time with your email and password.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => (clearCache(auth.currentUser?.uid), signOut(auth)) },
    ]);
  }

  function confirmDelete() {
    ask(
      'Delete your account?',
      'This permanently deletes your account and everything in it: your CV, skills, job plans, certificates and tailored CVs. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: deleteAccount },
      ],
    );
  }

  async function deleteAccount() {
    setError('');
    setDeleting(true);
    try {
      await api('/auth/delete-account', { token: await user.getIdToken() });
      await clearCache(auth.currentUser?.uid);
      await signOut(auth);
    } catch (e) {
      haptic.error();
      setError(e.message);
      setDeleting(false);
    }
  }

  return (
    <View style={styles.safe}>
      <PageHeader title="Settings" sub="Your account and privacy" />
      <ScrollView ref={scroller} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* who is signed in */}
        <FadeInUp delay={40} style={styles.me}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>
                {name || 'Your account'}
              </Text>
              <Text style={styles.email} numberOfLines={1}>
                {user?.email}
              </Text>
            </View>
        </FadeInUp>

        <Message error={error} />

        <Section
          title="Your opportunities"
          delay={80}
          note={
            sharing && account?.shareConsentAt
              ? `On since ${longDate(account.shareConsentAt)}. You can turn it off any time.`
              : 'Your choice. Off until you turn it on. You can turn it off any time.'
          }
        >
          <Row
            icon="briefcase-outline"
            label="Share my CV with recruiters"
            sub="Employers with jobs that suit you can see your CV and contact you."
            busy={sharingBusy}
            toggle={{ on: sharing, onChange: toggleSharing, disabled: !account || sharingBusy }}
          />
        </Section>

        <Section title="Notifications" delay={120}>
          <Row
            icon="mail-outline"
            label="Job emails"
            sub="New matching jobs, and a reminder 3 days before a job you are working on closes."
            toggle={{ on: emailsOn, onChange: toggleEmails, disabled: !account }}
          />
        </Section>

        <Section title="Privacy" delay={160}>
          <Row
            icon="sparkles-outline"
            label="AI processing"
            sub="What we send to AI, and how to stop it"
            value={{ text: consent ? 'Allowed' : 'Not yet', on: !!consent }}
            onPress={aboutAi}
          />
          <Row icon="shield-checkmark-outline" label="Privacy Policy" onPress={() => open('privacy')} />
          <Row icon="document-text-outline" label="Terms and Conditions" onPress={() => open('terms')} />
        </Section>

        <Section title="Help" delay={200}>
          <Row icon="help-circle-outline" label="Help and questions" onPress={() => open('support')} />
          <Row icon="chatbubble-ellipses-outline" label="Email support" sub={SUPPORT_EMAIL} onPress={emailSupport} />
        </Section>

        <Section title="Account" delay={240} note="Deleting your account removes your CV, skills, job plans and certificates for good.">
          <Row icon="log-out-outline" label="Log out" onPress={logOut} />
          <Row icon="trash-outline" label={deleting ? 'Deleting your account...' : 'Delete my account'} danger busy={deleting} onPress={confirmDelete} />
        </Section>

        <View style={styles.foot}>
          <Text style={styles.footName}>{APP_NAME}</Text>
          <Text style={styles.footVersion}>{`Version ${version}${build ? ` (${build})` : ''}`}</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: TAB_BAR_SPACE },

  me: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 8 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink },
  avatarText: { fontFamily: font.medium, fontSize: 16, color: '#fff' },
  name: { fontFamily: font.extrabold, fontSize: 16, lineHeight: 21, color: colors.text, letterSpacing: -0.3 },
  email: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 2 },

  section: { marginTop: 22 },
  sectionTitle: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginBottom: 4 },
  note: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 4 },

  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10, minHeight: 48 },
  icon: { width: 24, alignItems: 'center' },
  rowText: { flex: 1 },
  label: { fontFamily: font.medium, fontSize: 15, lineHeight: 20, letterSpacing: -0.2, color: colors.text },
  sub: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 2 },
  value: { fontFamily: font.regular, fontSize: 14, color: colors.muted },

  foot: { alignItems: 'center', marginTop: 32, gap: 2 },
  footName: { fontFamily: font.bold, fontSize: 13, color: colors.muted },
  footVersion: { fontFamily: font.medium, fontSize: 12, color: colors.faint },
});
