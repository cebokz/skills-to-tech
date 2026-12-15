/**
 * The Terms and Conditions agreement (owner 2026-12-05): shown at sign-up
 * ((auth)/terms.js) and once to accounts made before it existed (TermsGate).
 *
 *   KEY POINTS (plain words) + links to the full Terms and Privacy Policy
 *   [ ] I agree to the Terms and Conditions and Privacy Policy   REQUIRED
 *   clause 5: [ ] Yes, share my CV with recruiters  OPTIONAL, revocable in Settings
 *
 * Employer sharing is never ticked for the user and never required - POPIA
 * and Apple both say consent must be free. It can be turned off in Settings.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { haptic } from './ui';
import { legalUrl } from '../config';
import { colors, font } from '../theme';

const open = (page) => WebBrowser.openBrowserAsync(legalUrl(page)).catch(() => {});

// the main clauses, in plain words (full text: server account-routes.js /legal/terms)
const POINTS = [
  ['briefcase-outline', 'We help you find tech jobs and courses. We cannot promise you a job.'],
  ['sparkles-outline', 'AI helps read your CV and can make mistakes. Check your CV before you send it.'],
  ['shield-checkmark-outline', 'Only upload your own, true CV and certificates.'],
  ['lock-closed-outline', 'You can delete your account any time.'],
];

function Check({ on, onPress, children, label }) {
  return (
    <Pressable
      onPress={() => (haptic.select(), onPress())}
      style={({ pressed }) => [styles.check, on && styles.checkOn, pressed && { opacity: 0.85 }]}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
    >
      <View style={[styles.box, on && styles.boxOn]}>{on ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}</View>
      <View style={{ flex: 1 }}>{children}</View>
    </Pressable>
  );
}

export default function TermsConsent({ agree, onAgree, share, onShare }) {
  return (
    <View>
      {/* the Terms, with the recruiter-sharing choice built in as clause 5 */}
      <View style={styles.terms}>
        <Text style={styles.termsEyebrow}>TERMS AND CONDITIONS · THE MAIN POINTS</Text>
        {POINTS.map(([icon, text], i) => (
          <View key={text} style={styles.point}>
            <View style={styles.num}>
              <Text style={styles.numText}>{i + 1}</Text>
            </View>
            <Text style={styles.pointText}>{text}</Text>
          </View>
        ))}

        <View style={styles.point}>
          <View style={styles.num}>
            <Text style={styles.numText}>{POINTS.length + 1}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.pointText}>
              <Text style={styles.strong}>Sharing your CV with recruiters is your choice. </Text>
              If you say yes, recruiters and employers we invite can find you, see your skills and the courses you&apos;re doing, and open your CV with
              your name, email and phone, and they may contact you. An AI helps them rank people, without your contact details.
            </Text>
            <Pressable
              onPress={() => (haptic.select(), onShare(!share))}
              style={({ pressed }) => [styles.shareRow, share && styles.shareRowOn, pressed && { opacity: 0.85 }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: share }}
              accessibilityLabel="Yes, share my CV with recruiters. Optional."
            >
              <View style={[styles.box, share && styles.boxOn]}>{share ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}</View>
              <Text style={styles.shareText}>Yes, share my CV with recruiters</Text>
              <Text style={styles.optional}>Optional</Text>
            </Pressable>
            <Text style={styles.revoke}>You can take this back any time: Settings → Share my CV with recruiters.</Text>
          </View>
        </View>

        <View style={styles.links}>
          <Text style={styles.link} onPress={() => open('terms')}>
            Read the full Terms and Conditions
          </Text>
          <Text style={styles.link} onPress={() => open('privacy')}>
            Read the Privacy Policy
          </Text>
        </View>
      </View>

      <Check on={agree} onPress={() => onAgree(!agree)} label="I agree to the Terms and Conditions and Privacy Policy. Required.">
        <Text style={styles.checkTitle}>I agree to the Terms and Conditions and Privacy Policy</Text>
        <Text style={styles.tag}>Required</Text>
      </Check>
    </View>
  );
}

const styles = StyleSheet.create({
  terms: { backgroundColor: colors.canvas, borderRadius: 12, padding: 16, gap: 14, marginBottom: 16 },
  termsEyebrow: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.1, color: colors.accent },
  point: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  num: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: font.bold, fontSize: 12, color: colors.primary },
  pointText: { flex: 1, fontFamily: font.medium, fontSize: 14, lineHeight: 21, color: colors.text },
  strong: { fontFamily: font.bold },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 12,
    backgroundColor: colors.bg,
  },
  shareRowOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  shareText: { flex: 1, fontFamily: font.bold, fontSize: 14, lineHeight: 20, color: colors.text },
  optional: { fontFamily: font.bold, fontSize: 11, letterSpacing: 0.6, color: colors.muted, textTransform: 'uppercase' },
  revoke: { fontFamily: font.medium, fontSize: 13, lineHeight: 19, color: colors.muted, marginTop: 6 },
  links: { gap: 4, paddingLeft: 36 },
  link: { fontFamily: font.bold, fontSize: 14, color: colors.primary, paddingVertical: 6 },
  check: {
    flexDirection: 'row',
    gap: 12,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 14,
    marginBottom: 16,
    backgroundColor: colors.bg,
  },
  checkOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkTitle: { fontFamily: font.bold, fontSize: 14, lineHeight: 20, color: colors.text },
  tag: { alignSelf: 'flex-start', marginTop: 6, fontFamily: font.bold, fontSize: 11, letterSpacing: 0.6, color: colors.error, textTransform: 'uppercase' },
});
