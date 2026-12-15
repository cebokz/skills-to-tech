/**
 * Baseline tab - a read-only dashboard of the skills you already have.
 *
 * Owner (2026-12-05): ZERO effort from the user. Many users read English as a
 * second language, so the page must be understood in one look:
 *   - no questions, no buttons, no filters, no pop-up sheets, no layered cards
 *   - one number, then each group (icon + plain name + count) with its skills
 *     as simple chips - everything visible at once, nothing to tap
 *   - only skills we're sure of are shown: the CV states them, they come from
 *     the person's work, or they were added by a course/certificate. Skills
 *     the CV only hints at ("Requires confirmation") are left out rather than
 *     asking the user about them.
 *   - right after a CV is read (UploadCv / Profile open this page with
 *     ?fresh=1) the title says "Your CV is ready - these are the skills we
 *     will use to find you jobs"
 *   - a jobs notice leads to the Jobs tab: "Finding jobs for you..." while
 *     the ranking runs, then "N jobs match your skills · See jobs" (with a red
 *     dot when they're new). Tapping it is optional - nothing is required.
 * States: no CV -> the shared NoCv layout (also while a first CV is read) ·
 * reading a replacement CV (live steps) · load failed.
 * Owner (2026-12-15, final): "Baseline is useless - make the future CV page
 * the Baseline as a whole: they see their CV as is - the skills, certifications,
 * education etc. you have - and when you gain more skills, your CV section will
 * become this and that." So the page is components/cv/CvGrowth: the CV in
 * tap-to-open sections (Profile, Key skills, Certifications, Experience &
 * projects, Education), each showing today and, with a course or free cert on
 * the way, what it becomes - with its date.
 * Owner, same day: no jobs notice (they know where Jobs is), no course
 * buttons here, "exceptionally cheap" (nothing here calls the server), and a
 * story on top that works as an end-of-year wrapped: components/cv/YourYear.
 */
import { useCallback, useEffect, useState, useRef } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCv } from '../../../lib/cv-context';
import { Button, Message } from '../../../components/ui';
import { FadeInUp } from '../../../components/motion';
import PageHeader from '../../../components/PageHeader';
import NewsButtons from '../../../components/NewsButtons';
import { TAB_BAR_SPACE } from '../../../components/TabBar';
import ReadingCv from '../../../components/cv/ReadingCv';
import NoCv from '../../../components/NoCv';
import CvGrowth from '../../../components/cv/CvGrowth';
import { colors, font } from '../../../theme';
import { useTabTop } from '../../../lib/nav';

export default function Baseline() {
  const scroller = useRef(null);
  useTabTop('baseline', scroller);
  const { baseline, job, loading, error: loadError, refresh } = useCv();
  // Just read a CV? Say "here is your baseline" until the user leaves the page.
  const { fresh } = useLocalSearchParams();
  const [welcome, setWelcome] = useState(false);
  useEffect(() => {
    if (fresh) {
      setWelcome(true);
      router.setParams({ fresh: undefined });
    }
  }, [fresh]);
  useFocusEffect(useCallback(() => () => setWelcome(false), []));
  let body;
  if (job?.state === 'processing' && baseline) {
    body = <ReadingCv fileName={job.fileName} step={job.step} />;
  } else if (loading && baseline === undefined && job?.state !== 'processing') {
    body = <ActivityIndicator color={colors.primary} style={{ marginTop: 140 }} />;
  } else if (loadError && baseline === undefined) {
    // Couldn't load (e.g. no connection) - say so, don't pretend there's no CV.
    body = (
      <View style={{ paddingTop: 60 }}>
        <Message error={loadError} />
        <Button title="Try again" onPress={refresh} />
      </View>
    );
  } else if (!baseline) {
    body = <NoCv step={1} line="The skills you already have will show here." />;
  } else {
    body = (
      <>
        {welcome ? (
          <FadeInUp>
            <View style={styles.readyRow}>
              <Ionicons name="checkmark-circle" size={20} color={colors.success} />
              <Text style={styles.readyText}>Your CV is ready</Text>
            </View>
            <Text style={styles.sub}>These are the skills we will use to find you jobs.</Text>
          </FadeInUp>
        ) : null}
        {/* Your year (components/cv/YourYear) is hidden for now - owner 2026-12-15: "they don't need that yet". Put <YourYear /> back here for the year-end wrapped. */}
        <CvGrowth />
      </>
    );
  }

  return (
    <View style={styles.safe}>
      <PageHeader title="Your skills" sub="Your CV today, and what it becomes" right={<NewsButtons />} />
      <ScrollView ref={scroller} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {body}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 16, paddingBottom: TAB_BAR_SPACE, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingTop: 40 },
  waitIcon: { width: 88, height: 88, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  waitInner: { width: 88, height: 88, borderRadius: 44, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  waitTitle: { fontFamily: font.extrabold, fontSize: 20, color: colors.text, letterSpacing: -0.5, textAlign: 'center' },
  waitBody: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.muted, textAlign: 'center', marginTop: 8 },

  sub: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.muted, marginTop: 4 },

  readyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  readyText: { fontFamily: font.bold, fontSize: 15, color: '#067647' },
});
