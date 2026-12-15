/**
 * My CV, before there is a CV (none uploaded yet, or it was deleted).
 * Owner 2026-12-05: "Apple standard - a Tesla Model S with a touch of premium
 * minimalism".
 *
 * FEELING: "add my CV and I'll see how far I am from a tech job."
 *
 *   Good evening, Thandi
 *   Your CV is where
 *   your tech career starts.
 *   one line: skills you have -> jobs you're close to -> free courses
 *   ┌ one clean sheet with YOUR name and empty lines - tap it ┐
 *   [            Upload your CV            ]   solid black
 *   PDF, Word or a photo · private to you
 *   HOW IT WORKS  01 Your skills  02 Jobs you are close to  03 Free courses  04 Your ATS-ready CV
 *
 * Restraint is the design: black, white, one blue accent, hairlines, no
 * tilting, bobbing or shine. The only motion is the fade-in.
 * While reading, shows ReadingCv with the server's real steps; when done we
 * move to the Baseline tab.
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCv } from '../../lib/cv-context';
import { useAuth } from '../../lib/auth-context';
import { Button, Message, haptic } from '../ui';
import { FadeInUp } from '../motion';
import Journey from '../Journey';
import ReadingCv from './ReadingCv';
import { pickCv } from './pickCv';
import { colors, font } from '../../theme';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

/** A soft grey line of text not written yet. */
const Bar = ({ w, h = 7, style }) => <View style={[styles.bar, { width: w, height: h }, style]} />;

/** One clean blank CV with the user's name on it. Tap it to upload. */
function BlankCv({ name, onPress }) {
  const press = useRef(new Animated.Value(1)).current;
  const spring = (v) => Animated.spring(press, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
  return (
    <Animated.View style={{ transform: [{ scale: press }] }}>
      <Pressable onPress={onPress} onPressIn={() => spring(0.985)} onPressOut={() => spring(1)} accessibilityRole="button" accessibilityLabel="Upload your CV">
        <View style={styles.sheet}>
          <View style={styles.sheetTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cvName} numberOfLines={1}>
                {name || 'Your name'}
              </Text>
              <Text style={styles.cvRole}>Your CV goes here</Text>
            </View>
            <View style={styles.plus}>
              <Ionicons name="add" size={22} color={colors.text} />
            </View>
          </View>
          <View style={styles.rule} />
          <Bar w="70%" />
          <Bar w="46%" style={styles.next} />
          <Bar w="62%" style={styles.gapTop} />
          <Bar w="38%" style={styles.next} />
          <View style={styles.chips}>
            {[52, 70, 44].map((w) => (
              <View key={w} style={[styles.chip, { width: w }]} />
            ))}
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

export default function UploadCv() {
  const { upload, job } = useCv();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Show the last failure (e.g. unreadable scan) when they come back here -
  // but only if it is recent (10 min), and say it was the LAST upload, so an
  // old failure never looks like a new one.
  useEffect(() => {
    const at = job?.finishedAt || job?.updatedAt || 0;
    if (job?.state === 'failed' && job.error && Date.now() - at < 10 * 60 * 1000) {
      setError(`Your last upload didn't finish. ${job.error}`);
    }
  }, [job]);

  async function go(getAsset) {
    setError('');
    try {
      const asset = await getAsset();
      if (!asset) return;
      setBusy(true);
      await upload(asset);
      haptic.success();
      router.navigate({ pathname: '/baseline', params: { fresh: '1' } }); // "here is your baseline"
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const insets = useSafeAreaInsets();

  if (busy || job?.state === 'processing')
    return (
      <View style={{ padding: 20, paddingTop: insets.top + 20 }}>
        <ReadingCv fileName={job?.fileName} step={job?.step} />
      </View>
    );

  const pickFile = () => {
    haptic.tap();
    go(pickCv);
  };

  const first = (user?.displayName || '').split(' ')[0];

  return (
    <View>
      <FadeInUp style={[styles.intro, { paddingTop: insets.top + 20 }]}>
          <Text style={styles.hello}>{first ? `${greeting()}, ${first}` : greeting()}</Text>
          <Text style={styles.statement}>Your CV is where your tech career starts.</Text>
          <Text style={styles.body}>See the skills you already have, the tech jobs you are close to, and the free courses that get you there.</Text>
      </FadeInUp>

      <View style={styles.page}>
        <FadeInUp delay={120}>
          <BlankCv name={user?.displayName || ''} onPress={pickFile} />
        </FadeInUp>

        <Message error={error} />

        <FadeInUp delay={200} style={styles.actions}>
          <Button title="Upload your CV" icon="arrow-up" onPress={pickFile} />
          <View style={styles.meta}>
            <Ionicons name="lock-closed" size={12} color={colors.faint} />
            <Text style={styles.metaText}>PDF, Word or a photo · Private to you</Text>
          </View>
        </FadeInUp>

        <FadeInUp delay={280} style={styles.how}>
          <Text style={styles.howTitle}>How it works</Text>
          <Journey />
        </FadeInUp>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { paddingHorizontal: 16 },
  hello: { fontFamily: font.medium, fontSize: 14, color: colors.muted },
  statement: { fontFamily: font.extrabold, fontSize: 26, lineHeight: 30, color: colors.text, letterSpacing: -0.7, marginTop: 10 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.muted, marginTop: 12 },
  page: { paddingHorizontal: 16, marginTop: 20 },

  sheet: {
    backgroundColor: colors.bg,
    borderRadius: 20,
    padding: 24,
  },
  sheetTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cvName: { fontFamily: font.extrabold, fontSize: 17, color: colors.text, letterSpacing: -0.4 },
  cvRole: { fontFamily: font.medium, fontSize: 13, color: colors.faint, marginTop: 2 },
  plus: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  rule: { height: 1, backgroundColor: colors.border, marginVertical: 20 },
  bar: { borderRadius: 4, backgroundColor: '#EEF1F6' },
  next: { marginTop: 8 },
  gapTop: { marginTop: 18 },
  chips: { flexDirection: 'row', gap: 8, marginTop: 22 },
  chip: { height: 20, borderRadius: 6, backgroundColor: '#EEF1F6' },

  actions: { marginTop: 24 },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 14 },
  metaText: { fontFamily: font.medium, fontSize: 13, color: colors.faint },

  how: { marginTop: 40 },
  howTitle: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginBottom: 4 },
});
