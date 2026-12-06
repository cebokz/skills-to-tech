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
 * WOW (quiet): the number counts up and the groups fade in one after another.
 */
import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCv, viewSkills } from '../../../lib/cv-context';
import { categoryIcon, categoryLabel } from '../../../lib/skills-format';
import { busy, useOpportunities } from '../../../lib/opportunities';
import { useJobAlerts } from '../../../lib/job-alerts';
import { Button, Message, haptic } from '../../../components/ui';
import { FadeInUp } from '../../../components/motion';
import { TAB_BAR_SPACE } from '../../../components/TabBar';
import ReadingCv from '../../../components/cv/ReadingCv';
import NoCv from '../../../components/NoCv';
import { colors, font } from '../../../theme';
import { useTabTop } from '../../../lib/nav';

const listWords = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

function CountUp({ to, style }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const v = new Animated.Value(0);
    const id = v.addListener(({ value }) => setN(Math.round(value)));
    Animated.timing(v, { toValue: to, duration: 800, delay: 200, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => v.removeListener(id);
  }, [to]);
  return <Text style={style}>{n}</Text>;
}

/** The way on to the Jobs tab - a notice, never a task. */
function JobsNotice() {
  const o = useOpportunities(); // starts the job search if it hasn't started yet, and follows it
  const { hasNew, report } = useJobAlerts();
  useEffect(() => {
    if (!o.loading) report(o.feed);
  }, [o.loading, o.feed, report]);
  if (o.loading) return null;

  const count = o.feed?.items?.length || 0;
  const searching = busy(o.job) && !count;
  const title = searching ? 'Finding jobs for you...' : count ? `We found ${count} ${count === 1 ? 'job' : 'jobs'} for you` : 'Find jobs for your skills';
  const sub = searching
    ? 'We are matching your skills to tech jobs.'
    : count
      ? 'See what you need to get each one.'
      : 'See tech jobs that match what you know.';

  return (
    <FadeInUp delay={100}>
      <Pressable
        onPress={() => {
          haptic.tap();
          router.navigate('/goal');
        }}
        style={({ pressed }) => [styles.notice, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={`${hasNew ? 'New. ' : ''}${title}. Open Jobs.`}
      >
        <View style={styles.noticeIcon}>
          {searching ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="briefcase" size={20} color="#fff" />}
          {hasNew && !searching ? <View style={styles.noticeDot} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.noticeTitle}>{title}</Text>
          <Text style={styles.noticeSub}>{sub}</Text>
        </View>
        <View style={styles.noticeGo}>
          <Text style={styles.noticeGoText}>See jobs</Text>
          <Ionicons name="arrow-forward" size={16} color="#fff" />
        </View>
      </Pressable>
    </FadeInUp>
  );
}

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
  const v = useMemo(() => viewSkills(baseline), [baseline]);

  // Group the skills we're sure of; biggest group first.
  const groups = useMemo(() => {
    const g = {};
    for (const s of v.established) (g[s.displayCategory] ||= []).push(s.displayName);
    return Object.entries(g).sort((a, b) => b[1].length - a[1].length);
  }, [v]);
  const total = groups.reduce((n, [, list]) => n + list.length, 0);
  const strongest = groups.slice(0, 3).map(([, list]) => list[0]); // the top skill of each of your biggest groups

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
    body = <NoCv step={1} eyebrow="BASELINE" title="Your skills" line="The skills you already have will show here." />;
  } else {
    body = (
      <>
        <FadeInUp>
          {welcome ? (
            <>
              <View style={styles.readyRow}>
                <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                <Text style={styles.readyText}>Your CV is ready</Text>
              </View>
              <Text style={styles.title}>Your skills</Text>
              <Text style={styles.sub}>These are the skills we will use to find you jobs.</Text>
            </>
          ) : (
            <>
              <Text style={styles.title}>Your skills</Text>
              <Text style={styles.sub}>From your CV. We use them to find you jobs.</Text>
            </>
          )}
        </FadeInUp>

        {/* the reveal: "wow - you told me I have sales and analytical skills" */}
        {total ? (
          <FadeInUp delay={60} style={styles.reveal}>
            <Text style={styles.revealEyebrow}>YOU ALREADY HAVE</Text>
            <View style={styles.revealRow}>
              <CountUp to={total} style={styles.revealNum} />
              <Text style={styles.revealUnit}>{total === 1 ? 'skill' : 'skills'}</Text>
            </View>
            {strongest.length ? (
              <Text style={styles.revealLine}>
                {'Your strongest: '}
                <Text style={styles.revealStrong}>{listWords(strongest)}</Text>.
              </Text>
            ) : null}
            <Text style={styles.revealNote}>These skills count in tech. Now see how close you are to a tech job.</Text>
          </FadeInUp>
        ) : null}

        <JobsNotice />

        {total ? <Text style={styles.listTitle}>ALL YOUR SKILLS</Text> : null}

        {/* every group, all visible */}
        {groups.map(([cat, list], gi) => (
          <FadeInUp key={cat} delay={120 + gi * 70} style={styles.group}>
            <View style={styles.groupHead}>
              <View style={styles.groupIcon}>
                <Ionicons name={categoryIcon(cat)} size={18} color={colors.primary} />
              </View>
              <Text style={styles.groupTitle}>{categoryLabel(cat)}</Text>
              <Text style={styles.groupCount}>{list.length}</Text>
            </View>
            <View style={styles.chips}>
              {list.map((name, i) => (
                <Text key={`${name}${i}`} style={styles.chip}>
                  {name}
                </Text>
              ))}
            </View>
          </FadeInUp>
        ))}

        {!groups.length ? <Text style={styles.empty}>We could not find skills in your CV yet. Try uploading a newer CV.</Text> : null}
      </>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView ref={scroller} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 20, paddingBottom: TAB_BAR_SPACE, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, paddingTop: 40 },
  waitIcon: { width: 88, height: 88, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  waitInner: { width: 88, height: 88, borderRadius: 44, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  waitTitle: { fontFamily: font.extrabold, fontSize: 24, color: colors.text, letterSpacing: -0.5, textAlign: 'center' },
  waitBody: { fontFamily: font.regular, fontSize: 17, lineHeight: 25, color: colors.muted, textAlign: 'center', marginTop: 8 },

  title: { fontFamily: font.extrabold, fontSize: 34, lineHeight: 40, color: colors.text, letterSpacing: -1, marginTop: 12 },
  sub: { fontFamily: font.regular, fontSize: 17, lineHeight: 25, color: colors.muted, marginTop: 4 },

  reveal: { marginTop: 20, backgroundColor: '#0B0F1E', borderRadius: 24, padding: 22 },
  revealEyebrow: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.4, color: colors.accentOnDark },
  revealRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 6 },
  revealNum: { fontFamily: font.extrabold, fontSize: 52, lineHeight: 58, color: '#fff', letterSpacing: -2 },
  revealUnit: { fontFamily: font.bold, fontSize: 22, color: '#fff' },
  revealLine: { fontFamily: font.medium, fontSize: 16, lineHeight: 23, color: 'rgba(255,255,255,0.8)', marginTop: 8 },
  revealStrong: { fontFamily: font.bold, color: '#fff' },
  revealNote: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: colors.accentOnDark, marginTop: 12 },
  listTitle: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.2, color: colors.muted, marginTop: 28, marginBottom: -2 },

  group: {
    marginTop: 14,
    backgroundColor: colors.card,
    borderRadius: 20,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  groupIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  groupTitle: { flex: 1, fontFamily: font.bold, fontSize: 17, color: colors.text },
  groupCount: { fontFamily: font.bold, fontSize: 16, color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    fontFamily: font.semibold,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.field,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    overflow: 'hidden',
  },
  empty: { fontFamily: font.medium, fontSize: 16, lineHeight: 24, color: colors.muted, marginTop: 24 },

  readyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  readyText: { fontFamily: font.bold, fontSize: 16, color: '#067647' },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 18,
    backgroundColor: colors.text,
    borderRadius: 20,
    padding: 14,
  },
  noticeIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  noticeDot: {
    position: 'absolute',
    top: -1,
    right: -1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.error,
    borderWidth: 2,
    borderColor: colors.text,
  },
  noticeTitle: { fontFamily: font.bold, fontSize: 16, color: '#fff' },
  noticeSub: { fontFamily: font.medium, fontSize: 14, color: 'rgba(255,255,255,0.72)', marginTop: 2 },
  noticeGo: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  noticeGoText: { fontFamily: font.bold, fontSize: 14, color: '#fff' },
});
