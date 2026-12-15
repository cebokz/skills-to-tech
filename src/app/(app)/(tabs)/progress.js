/**
 * "In progress" tab - your shortlisted jobs, then the skills you're chasing,
 * counting down.
 *
 * Jobs (owner spec 2026-12-05): each shortlisted job is a section
 * (components/progress/JobSection): "Role @ Company", then each course the
 * user added on the job card with a countdown and "Upload proof of
 * completion"; when all are done, "Generate my ATS-ready tailored CV", then
 * "rate the experience / how did the application go". Skills not tied to a
 * shortlisted job show below under OTHER SKILLS.
 * Notices at the top (also emailed): a job that closed / was withdrawn, and
 * "closes in 3 days - are you on track?" (see Notice below). A closed job's
 * courses stay under OTHER SKILLS marked "Was for: <job> (closed)".
 *
 * FEELING: momentum with healthy urgency - "I'm on my way, and I know exactly
 * how long I have."
 *
 * TECHNOLOGY
 *   - one card per skill (added on the Goal tab, or by shortlisting a
 *     job - then it shows the job and its verified free courses): a big days-left number
 *     (30... 20... 1), a simple bar, the closing date
 *   - "I've completed this skill" -> it joins your tech stack (Baseline,
 *     "Added by you", never auto-validated) - server/goal-routes.js
 *   - if the closing date passes without that tap, it drops off as if it
 *     never happened (server rule)
 *
 * Nothing in progress (with or without a CV): the shared NoCv step layout -
 * same as Baseline and Jobs, with this page's words (components/NoCv.js).
 * With a CV, steps 1-2 show as done and the button leads to Jobs.
 *
 * WOW
 *   - on open each number rolls DOWN from the full period to today's count
 *     while its bar fills
 *   - completing: the bar fills to the end, a tick springs in, success haptic,
 *     then the card lifts away and "Added to your tech stack" appears
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, LayoutAnimation, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { go, useTabTop } from '../../../lib/nav';
import { Ionicons } from '@expo/vector-icons';
import { useCv } from '../../../lib/cv-context';
import { useCertGoals } from '../../../lib/cert-goals';
import NoCv from '../../../components/NoCv';
import { dueInfo } from '../../../lib/chasing';
import { Message, haptic } from '../../../components/ui';
import { FadeInUp } from '../../../components/motion';
import PageHeader from '../../../components/PageHeader';
import NewsButtons from '../../../components/NewsButtons';
import { TAB_BAR_SPACE } from '../../../components/TabBar';
import JobSection from '../../../components/progress/JobSection';
import HuntHero, { priority } from '../../../components/progress/HuntHero';
import CalmProgress from '../../../components/progress/CalmProgress';
import { colors, font, shadow } from '../../../theme';

const DAY = 86400000;

function RollDown({ from, to, delay, style }) {
  const [n, setN] = useState(from);
  useEffect(() => {
    const v = new Animated.Value(from);
    const id = v.addListener(({ value }) => setN(Math.round(value)));
    Animated.timing(v, { toValue: to, delay, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => v.removeListener(id);
  }, [from, to, delay]);
  return <Text style={style}>{n}</Text>;
}

function ProgressCard({ item, delay, onComplete }) {
  const info = dueInfo(item);
  const total = Math.max(1, Math.round((new Date(`${item.dueDate}T23:59:59`).getTime() - (item.startedAt || Date.now())) / DAY));
  const fill = useRef(new Animated.Value(0)).current;
  const tick = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(0)).current;
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Animated.timing(fill, { toValue: info.pct, delay: 200 + delay, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [fill, info.pct, delay]);

  async function complete() {
    setBusy(true);
    haptic.tap();
    Animated.timing(fill, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    Animated.spring(tick, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 0 }).start();
    await new Promise((r) => setTimeout(r, 500));
    haptic.success();
    try {
      await new Promise((r) => Animated.timing(lift, { toValue: 1, duration: 380, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(r));
      await onComplete(item);
    } catch {
      haptic.error();
      fill.setValue(info.pct);
      tick.setValue(0);
      lift.setValue(0);
      setBusy(false);
    }
  }

  return (
    <Animated.View
      style={[
        styles.card,
        shadow.card,
        {
          opacity: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [
            { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, -24] }) },
            { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) },
          ],
        },
      ]}
    >
      <View style={styles.cardTop}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{item.name}</Text>
          {item.closedJob ? (
            <Text
              style={[styles.forJob, { color: colors.muted }]}
              numberOfLines={3}
            >{`Was for: ${item.closedJob} (closed). Keep going - similar jobs need this.`}</Text>
          ) : item.forJob ? (
            <Text style={styles.forJob} numberOfLines={2}>{`For: ${item.forJob}`}</Text>
          ) : null}
          <Text style={styles.closes}>{`Closes ${info.date}`}</Text>
        </View>
        <View style={styles.daysBox}>
          <RollDown from={total} to={info.daysLeft} delay={200 + delay} style={[styles.days, info.urgent && { color: '#B54708' }]} />
          <Text style={styles.daysLabel}>{info.daysLeft === 1 ? 'day left' : 'days left'}</Text>
        </View>
        <Animated.View style={[styles.tick, { opacity: tick, transform: [{ scale: tick }] }]}>
          <Ionicons name="checkmark" size={14} color="#fff" />
        </Animated.View>
      </View>

      <View style={styles.track}>
        <Animated.View style={[styles.fill, info.urgent && { backgroundColor: '#F79009' }, { transform: [{ scaleX: fill }] }]} />
      </View>

      {item.resources?.length ? (
        <View style={styles.resources}>
          {item.resources.map((r) => (
            <Pressable key={r.url} onPress={() => Linking.openURL(r.url).catch(() => {})} style={styles.res} hitSlop={4}>
              <Ionicons name="play-circle-outline" size={18} color={colors.primary} />
              <Text style={styles.resText} numberOfLines={1}>{`${r.title} · ${r.provider}`}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Pressable onPress={complete} disabled={busy} style={({ pressed }) => [styles.done, pressed && { opacity: 0.75 }]}>
        {busy ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="checkmark-done" size={18} color="#fff" />}
        <Text style={styles.doneText}>I've completed this skill</Text>
      </Pressable>
    </Animated.View>
  );
}

/**
 * Notices at the top of In progress (server: users/{uid}.notices):
 *   job_closed   - a job closed / was withdrawn (opportunity/closures.js, also
 *                  emailed); its courses were kept under Other skills
 *   closing_soon - a job closes in 3 days or less: "are you on track?"
 *                  (opportunity/daily-alerts.js, also emailed)
 */
function Notice({ n, onDismiss }) {
  const what = `${n.title} @ ${n.employer}`;
  const soon = n.type === 'closing_soon';
  const when = n.days <= 1 ? 'tomorrow' : `in ${n.days} days`;
  const title = soon ? `Closes ${when}. Are you on track?` : n.reason === 'withdrawn' ? 'This job is no longer available' : 'This job has closed';
  const body = soon
    ? n.total
      ? n.done === n.total
        ? 'All courses done. Make your tailored CV and apply before it closes.'
        : `${n.done} of ${n.total} courses done. Upload your proof as soon as you finish, then apply.`
      : 'Make your tailored CV and apply before it closes.'
    : n.courses
      ? `We kept your ${n.courses === 1 ? 'course' : `${n.courses} courses`}. Keep going: similar jobs often need the same skills, so you will be closer when one appears.`
      : 'Similar jobs appear often. We will keep matching new jobs to your skills.';
  return (
    <FadeInUp style={styles.notice}>
      <View style={styles.noticeTop}>
        <Ionicons name={soon ? 'time' : 'alert-circle'} size={20} color="#B54708" />
        <Text style={styles.noticeTitle}>{title}</Text>
      </View>
      <Text style={styles.noticeJob}>{what}</Text>
      <Text style={styles.noticeText}>{body}</Text>
      <View style={styles.noticeBtns}>
        {soon && n.vacancyId ? (
          <Pressable onPress={() => go(`/opportunity/${n.vacancyId}`)} style={[styles.noticeBtn, styles.noticeBtnGhost]} hitSlop={6} accessibilityRole="button">
            <Text style={[styles.noticeBtnText, { color: colors.text }]}>Open job</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={onDismiss} style={styles.noticeBtn} hitSlop={6} accessibilityRole="button">
          <Text style={styles.noticeBtnText}>OK</Text>
        </Pressable>
      </View>
    </FadeInUp>
  );
}

export default function Progress() {
  const { chasing, shortlist, loading, completeChase, baseline, notices, dismissNotice } = useCv();
  // Nothing here yet -> the shared step layout (same as Baseline and Jobs).
  const { goals } = useCertGoals(); // free certs they're going for show here too (CalmProgress)
  const empty = !loading && baseline !== undefined && !chasing.length && !shortlist.length && !goals.length;
  // Courses for a shortlisted job live in that job's section; the rest show below.
  const otherSkills = chasing.filter((c) => !c.vacancyId || !shortlist.some((j) => j.vacancyId === c.vacancyId));
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  // jobs that need you now first: make CV, apply, then learning by closing date, finished last
  const jobs = [...shortlist].sort((a, b) => priority(a) - priority(b));
  const [signal, setSignal] = useState(null); // hero "next move" -> that job
  const scroller = useRef(null);
  useTabTop('progress', scroller);
  const tops = useRef({});

  function onMove(job, stage) {
    if (stage === 'cv') return go(`/job-cv/${job.vacancyId}?make=1`);
    const url = job.applyUrl || job.plan?.job?.applyUrl;
    if (stage === 'apply' && url) return Linking.openURL(url).catch(() => {});
    setSignal({ vacancyId: job.vacancyId, n: Date.now() });
    const y = tops.current[job.vacancyId]; // inside the list
    if (y != null) scroller.current?.scrollTo({ y: Math.max(0, (tops.current.__list || 0) + y - 12), animated: true });
  }

  async function onComplete(item) {
    setError('');
    try {
      const achieved = await completeChase(item.id);
      LayoutAnimation.configureNext(LayoutAnimation.create(280, 'easeInEaseOut', 'opacity'));
      setNotice(achieved?.addedToBaseline ? `${item.name} is now in your tech stack.` : `${item.name} completed. Upload your CV to start your tech stack.`);
    } catch (e) {
      setError(e.message);
      throw e;
    }
  }

  return (
    <View style={styles.safe}>
      <PageHeader title="In progress" sub="Finish your courses, then get your CV" right={<NewsButtons />} />
      <ScrollView ref={scroller} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {notices.map((n) => (
          <Notice key={n.id} n={n} onDismiss={() => dismissNotice(n.id).catch(() => {})} />
        ))}
        {empty ? (
          <NoCv
            step={3}
            line="The jobs you choose, and the skills to learn for them, will show here."
            {...(baseline ? { done: 2, cardTitle: 'Choose a job first', action: { title: 'See your jobs', icon: 'arrow-forward', href: '/goal' } } : {})}
          />
        ) : !loading ? (
          // the calm page for everyone (owner 2026-12-15, before the build): one card per job, chevron course rows
          <CalmProgress />
        ) : (
          <>
            <FadeInUp>
              <Text style={styles.sub}>
                {shortlist.length
                  ? `${shortlist.length === 1 ? '1 job' : `${shortlist.length} jobs`} on the go. Learn, get your ATS-ready CV, apply.`
                  : 'Learn the skills, get your ATS-ready CV, apply.'}
              </Text>
            </FadeInUp>
            {jobs.length && !loading ? (
              <FadeInUp delay={40}>
                <HuntHero jobs={jobs} onMove={onMove} />
              </FadeInUp>
            ) : null}

            <Message error={error} success={notice} />

            {loading ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 60 }} />
            ) : (
              <>
                {shortlist.length ? (
                  <>
                    <FadeInUp delay={60} style={styles.headRow}>
                      <Text style={styles.h2}>YOUR JOBS</Text>
                      <Text style={styles.count}>{shortlist.length}</Text>
                    </FadeInUp>
                    <View style={{ gap: 16 }} onLayout={(e) => (tops.current.__list = e.nativeEvent.layout.y)}>
                      {jobs.map((j, i) => (
                        <View key={j.vacancyId} onLayout={(e) => (tops.current[j.vacancyId] = e.nativeEvent.layout.y)}>
                          <FadeInUp delay={80 + i * 90}>
                            <JobSection job={j} signal={signal} />
                          </FadeInUp>
                        </View>
                      ))}
                    </View>
                  </>
                ) : null}
                {otherSkills.length ? (
                  <>
                    <FadeInUp delay={120} style={styles.headRow}>
                      <Text style={styles.h2}>OTHER SKILLS</Text>
                      <Text style={styles.count}>{otherSkills.length}</Text>
                    </FadeInUp>
                    <View style={{ gap: 14 }}>
                      {otherSkills.map((c, i) => (
                        <FadeInUp key={c.id} delay={160 + i * 90}>
                          <ProgressCard item={c} delay={i * 120} onComplete={onComplete} />
                        </FadeInUp>
                      ))}
                    </View>
                  </>
                ) : null}
              </>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 16, paddingBottom: TAB_BAR_SPACE, flexGrow: 1 },
  sub: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.muted, marginTop: 8 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 32, marginBottom: 12 },
  h2: { fontFamily: font.bold, fontSize: 12, letterSpacing: 1.2, color: colors.muted },
  count: { fontFamily: font.bold, fontSize: 12, color: colors.accent },
  card: { backgroundColor: colors.bg, borderRadius: 12, padding: 20, borderWidth: 1, borderColor: colors.border },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  name: { fontFamily: font.extrabold, fontSize: 16, color: colors.text, lineHeight: 20 },
  notice: { backgroundColor: '#FFF6E8', borderRadius: 12, padding: 16, marginTop: 12, borderWidth: 1, borderColor: '#FEDF89' },
  noticeTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noticeTitle: { flex: 1, fontFamily: font.bold, fontSize: 15, color: '#B54708' },
  noticeJob: { fontFamily: font.bold, fontSize: 14, color: colors.text, marginTop: 8 },
  noticeText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: '#344054', marginTop: 4 },
  noticeBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 10 },
  noticeBtnGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#FEDF89' },
  noticeBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8, backgroundColor: colors.text },
  noticeBtnText: { fontFamily: font.bold, fontSize: 14, color: '#fff' },
  forJob: { fontFamily: font.semibold, fontSize: 13, color: colors.primary, marginTop: 4 },
  resources: { marginTop: 14, gap: 8 },
  res: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  resText: { flex: 1, fontFamily: font.semibold, fontSize: 14, color: colors.primary },
  closes: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 4 },
  daysBox: { alignItems: 'flex-end' },
  days: { fontFamily: font.extrabold, fontSize: 30, lineHeight: 33, color: colors.text, letterSpacing: -1.5 },
  daysLabel: { fontFamily: font.semibold, fontSize: 12, color: colors.muted, marginTop: -2 },
  tick: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.field, overflow: 'hidden', marginTop: 18 },
  fill: { height: 8, width: '100%', borderRadius: 4, backgroundColor: colors.primary, transformOrigin: 'left' },
  done: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
    backgroundColor: colors.text,
    borderRadius: 8,
    paddingVertical: 14,
  },
  doneText: { fontFamily: font.bold, fontSize: 14, color: '#fff' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 50, paddingHorizontal: 12 },
  emptyIcon: { width: 80, height: 80, alignItems: 'center', justifyContent: 'center', marginBottom: 22 },
  emptyInner: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: font.extrabold, fontSize: 20, color: colors.text, textAlign: 'center' },
  emptyBody: { fontFamily: font.regular, fontSize: 14, lineHeight: 21, color: colors.muted, textAlign: 'center', marginTop: 8 },
});
