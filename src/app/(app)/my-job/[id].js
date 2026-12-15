/**
 * One job on In progress, calm - PREVIEW builds (opened from components/progress/CalmProgress).
 * Owner 2026-12-13: tapping a job must not show the old card. Same 3-step shape as
 * "Your path to this job" (app/(app)/path/[id].js), only the current step open:
 *
 *   finish line   "When you finish these courses you'll have X of Y" (components/jobs/FinishLine)
 *   1 Courses     each course: open it · Upload certificate (CalmProof) · done ticks
 *   2 Your CV     make the ATS-ready CV for this job (unlocks when courses are done)
 *   3 Apply       apply on the job site, then "how did it go" (Feedback / Outcome)
 *   Remove this job (quiet, at the bottom)
 *
 * WOW: an accepted certificate ticks its course green, the finish line moves, and the next step opens.
 * TECHNOLOGY: unchanged - useCv() shortlist/loadPlan/unshortlistJob, CalmProof, lib/job-stage.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ask } from '../../../components/Ask';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../../components/ScreenHeader';
import { BlueFill } from '../../../components/brand';
import CalmProof from '../../../components/progress/CalmProof';
import { Feedback, Outcome } from '../../../components/progress/JobSection';
import FinishLine from '../../../components/jobs/FinishLine';
import StandOut from '../../../components/jobs/StandOut';
import { BigButton, Step } from '../../../components/jobs/Steps';
import { planCounts } from '../../../components/progress/CalmProgress';
import { daysTo } from '../../../components/progress/HuntHero';
import { Message, haptic } from '../../../components/ui';
import { useCv } from '../../../lib/cv-context';
import { showFutureCv } from '../../../lib/future-cv';
import { jobStage } from '../../../lib/job-stage';
import { colors, font } from '../../../theme';

const isDone = (n) => n.status === 'certified' || n.status === 'have';
const fmt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) : '');

export default function MyJob() {
  const { id, proof } = useLocalSearchParams();
  const { shortlist, loadPlan, unshortlistJob, loadCourseOptions, addJobCourse } = useCv();
  const [options, setOptions] = useState([]); // stand-out courses not yet in the plan
  const job = (shortlist || []).find((j) => j.vacancyId === id);
  const [ownPlan, setOwnPlan] = useState(null);
  const plan = job?.plan || ownPlan;
  // undefined = closed, null = ask which course, key = that course
  const [proofFor, setProofFor] = useState(proof ? null : undefined);
  const [openStep, setOpenStep] = useState(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!job || job.plan) return;
    loadPlan(job.vacancyId)
      .then(setOwnPlan)
      .catch((e) => setError(e.message));
  }, [job, loadPlan]);

  useEffect(() => {
    if (!job) return;
    loadCourseOptions(job.vacancyId)
      .then((r) => setOptions(r?.edge || []))
      .catch(() => {});
    // reload when the plan's courses change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.vacancyId, (job?.plan?.need || []).length, loadCourseOptions]);

  if (!job) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScreenHeader title="Your job" fallback="/progress" />
        <Text style={styles.gone}>This job is no longer in your plan.</Text>
      </SafeAreaView>
    );
  }

  const t = jobStage(plan);
  const need = (plan?.need || []).filter((n) => !n.edge);
  const extras = (plan?.need || []).filter((n) => n.edge);
  const open = need.filter((n) => !isDone(n));
  const applyUrl = job.applyUrl || plan?.job?.applyUrl;
  const counts = planCounts(plan);
  // steps: 1 courses, 2 CV, 3 apply (and how it went)
  const current = t.stage === 'learning' ? 1 : t.stage === 'cv' ? 2 : 3;
  const stateOf = (n) => (t.stage === 'done' || n < current ? 'done' : n === current ? 'now' : 'later');
  const isOpen = (n) => (openStep ? openStep === n : n === current);
  const toggle = (n) => (haptic.select(), setOpenStep(isOpen(n) && openStep === n ? -1 : n));
  const closes = daysTo(job.closingDate);

  function remove() {
    ask('Remove this job?', 'Its courses come off In progress too.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          unshortlistJob(job.vacancyId)
            .then(() => router.back())
            .catch((e) => setError(e.message)),
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Your job" fallback="/progress" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{job.title}</Text>
        <Text style={styles.sub}>{job.employer}</Text>
        <Text style={[styles.close, closes <= 7 && { color: '#B42318' }]}>{`Closes ${fmt(job.closingDate)} · ${closes === 0 ? 'today' : closes === 1 ? '1 day left' : `${closes} days left`}`}</Text>

        {!plan ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : (
          <View style={{ marginTop: 20, gap: 12 }}>
            {counts?.of ? <FinishLine {...counts} /> : null}

            {/* 1 - courses */}
            <Step n={1} title="Do your courses" sub={need.length ? `${need.length - open.length} of ${need.length} done${plan.job?.learningDeadline ? ` · by ${fmt(plan.job.learningDeadline)}` : ''}` : 'Nothing to learn'} state={stateOf(1)} open={isOpen(1)} onToggle={() => toggle(1)}>
              {need.map((n, i) => {
                const r = (n.resources || [])[0];
                const done = isDone(n);
                return (
                  <View key={n.key} style={[styles.course, i > 0 && styles.line]}>
                    <Ionicons name={done ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={done ? colors.success : colors.faint} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.courseName, done && { color: colors.muted }]}>{n.name}</Text>
                      <Text style={styles.courseMeta}>
                        {done
                          ? n.status === 'certified'
                            ? 'Certificate accepted · on your CV'
                            : 'Already on your CV'
                          : n.status === 'rejected'
                            ? 'Certificate not accepted - try again'
                            : [r?.provider, r?.cost && /free/i.test(r.cost) ? 'Free' : r?.cost, n.hours?.expected && `about ${n.hours.expected} h`].filter(Boolean).join(' · ')}
                      </Text>
                      {!done ? (
                        <View style={styles.courseBtns}>
                          {r?.url ? (
                            <Pressable onPress={() => (haptic.tap(), Linking.openURL(r.url).catch(() => {}))} style={styles.btn} accessibilityRole="link">
                              <Text style={styles.btnText}>Open course</Text>
                            </Pressable>
                          ) : null}
                          <Pressable onPress={() => (haptic.tap(), setError(''), setProofFor(n.key))} style={[styles.btn, n === open[0] && styles.btnMain]} accessibilityRole="button">
                            {n === open[0] ? <BlueFill /> : null}
                            <Text style={[styles.btnText, n === open[0] && { color: '#fff' }]}>Upload proof</Text>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  </View>
                );
              })}
              {/* extras already added are real courses: open + upload like the rest */}
              {extras.filter((e) => !isDone(e)).map((n) => (
                <View key={n.key} style={[styles.course, styles.line]}>
                  <Ionicons name="star" size={20} color="#B54708" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.courseName}>{n.name}</Text>
                    <Text style={styles.courseMeta}>Extra · helps you stand out</Text>
                    <View style={styles.courseBtns}>
                      {n.resources?.[0]?.url ? (
                        <Pressable onPress={() => (haptic.tap(), Linking.openURL(n.resources[0].url).catch(() => {}))} style={styles.btn} accessibilityRole="link">
                          <Text style={styles.btnText}>Open course</Text>
                        </Pressable>
                      ) : null}
                      <Pressable onPress={() => (haptic.tap(), setError(''), setProofFor(n.key))} style={styles.btn} accessibilityRole="button">
                        <Text style={styles.btnText}>Upload proof</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ))}
              <StandOut
                items={options}
                added={new Set((plan?.need || []).map((n) => String(n.name).toLowerCase()))}
                onAdd={async (it) => {
                  setError('');
                  try {
                    await addJobCourse(job.vacancyId, it.name);
                    setMsg(`${it.name} is in your plan. Upload the certificate when you finish.`);
                    showFutureCv(it.name); // first, the CV it will give you (locked)
                  } catch (e) {
                    setError(e.message);
                    throw e;
                  }
                }}
              />
            </Step>

            {/* 2 - CV */}
            <Step n={2} title="Get your CV for this job" sub={plan.cvGeneratedAt ? 'Ready' : t.stage === 'learning' ? 'Opens when your courses are done' : 'ATS-ready, made for this job'} state={stateOf(2)} open={isOpen(2)} onToggle={() => toggle(2)}>
              {t.stage === 'learning' ? (
                <Text style={styles.body}>{`Finish your ${open.length === 1 ? 'last course' : `${open.length} courses`} first. Then we write a CV for this job, with your new certificates on it.`}</Text>
              ) : plan.cvGeneratedAt ? (
                <BigButton title="Open my CV" icon="document-text" onPress={() => (haptic.tap(), router.push(`/job-cv/${job.vacancyId}`))} />
              ) : (
                <BigButton title="Make my ATS-ready CV" icon="sparkles" onPress={() => (haptic.tap(), router.push(`/job-cv/${job.vacancyId}?make=1`))} />
              )}
            </Step>

            {/* 3 - apply, then how it went */}
            <Step n={3} title="Apply" sub={t.stage === 'done' ? t.label : applyUrl ? 'On the job site' : 'When you’re ready'} state={stateOf(3)} open={isOpen(3)} onToggle={() => toggle(3)}>
              {t.stage === 'learning' || t.stage === 'cv' ? <Text style={styles.body}>Your CV comes first: you’ll have a much better chance.</Text> : null}
              {t.stage === 'apply' && applyUrl ? <BigButton title="Apply now" icon="paper-plane" onPress={() => (haptic.tap(), Linking.openURL(applyUrl).catch(() => {}))} /> : null}
              {t.stage === 'apply' ? <Feedback vacancyId={job.vacancyId} /> : null}
              {t.stage === 'done' ? <Outcome vacancyId={job.vacancyId} employer={job.employer} outcome={plan.feedback?.outcome} /> : null}
            </Step>
          </View>
        )}

        <Message error={error} success={msg} />
        <Pressable onPress={remove} style={styles.remove} accessibilityRole="button">
          <Text style={styles.removeText}>Remove this job</Text>
        </Pressable>
      </ScrollView>

      {plan ? (
        <CalmProof
          visible={proofFor !== undefined}
          job={job}
          courses={[...open, ...extras.filter((e) => !isDone(e))]}
          start={proofFor}
          onClose={() => setProofFor(undefined)}
          onDone={() => setOpenStep(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 16, paddingBottom: 60 },
  gone: { fontFamily: font.medium, fontSize: 14, color: colors.muted, textAlign: 'center', marginTop: 40 },
  title: { fontFamily: font.extrabold, fontSize: 20, lineHeight: 24, color: colors.text, letterSpacing: -0.5 },
  sub: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4 },
  close: { fontFamily: font.semibold, fontSize: 14, color: colors.text, marginTop: 8 },
  body: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.text },
  course: { flexDirection: 'row', gap: 12, paddingVertical: 12, alignItems: 'flex-start' },
  line: {},
  courseName: { fontFamily: font.bold, fontSize: 14, color: colors.text },
  courseMeta: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 2 },
  courseBtns: { flexDirection: 'row', gap: 8, marginTop: 12 },
  btn: { flex: 1, minHeight: 48, borderRadius: 12, overflow: 'hidden', backgroundColor: 'rgba(23,26,32,0.06)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  btnMain: { backgroundColor: colors.primary },
  btnText: { fontFamily: font.medium, fontSize: 14, color: colors.text },
  extras: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  miniHead: { fontFamily: font.extrabold, fontSize: 11, letterSpacing: 1.2, color: colors.muted, marginBottom: 4 },
  extraRow: { flexDirection: 'row', gap: 10, paddingVertical: 6, alignItems: 'center' },
  extraText: { fontFamily: font.medium, fontSize: 14, color: colors.text, flex: 1 },
  remove: { alignItems: 'center', paddingVertical: 18, marginTop: 10 },
  removeText: { fontFamily: font.semibold, fontSize: 14, color: colors.error },
});
