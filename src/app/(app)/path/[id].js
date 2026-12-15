/**
 * Your path to a job - PREVIEW builds only (opened from components/jobs/CalmJobs.js).
 * Owner 2026-12-13: "not clear what happens next" -> every job is three steps, and only the step
 * you're on is open:
 *
 *   1  What you already have      done ✓ (tap to see the list)
 *   2  Learn what's missing       free courses, hours, finish before the date -> ONE button:
 *                                 "Add these courses to my plan" (the existing Shortlist: they go on
 *                                 your countdown in In progress). Optional "stand out" extras below.
 *                                 Things to confirm / certificates are listed plainly here too.
 *   3  Apply                      "Apply on the job site" - or, for a recruiter job,
 *                                 "Tell the recruiter I'm interested" (consent asked first).
 *
 * FEELING: calm certainty. WOW: adding courses makes step 2 tick over to done and step 3 light up,
 * with a success haptic and "Finish by <date>".
 * TECHNOLOGY: useCv().loadJob (full detail), shortlistJob, shortlist; RecruiterJobs.toggleInterest.
 */
import { shareJob } from '../../../lib/share-job';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../../components/ScreenHeader';
import { BigButton, Step } from '../../../components/jobs/Steps';
import StandOut from '../../../components/jobs/StandOut';
import { Message, haptic } from '../../../components/ui';
import { useAuth } from '../../../lib/auth-context';
import { useCv } from '../../../lib/cv-context';
import { loadRecruiterJobs, toggleInterest } from '../../../components/opportunity/RecruiterJobs';
import { colors, font } from '../../../theme';
import FinishLine from '../../../components/jobs/FinishLine';
import { showFutureCv } from '../../../lib/future-cv';

const fmt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) : '');
const city = (o) => o.location?.city || (typeof o.location === 'string' ? o.location : '');

export default function JobPath() {
  const { id, rj, focus } = useLocalSearchParams();
  const { user } = useAuth();
  const { loadJob, shortlist, shortlistJob, chasing, addChase, addJobCourse } = useCv();
  const [o, setO] = useState(null);
  const [rjob, setRjob] = useState(null);
  const [consent, setConsent] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [openStep, setOpenStep] = useState(null); // null = the current step

  useFocusEffect(
    useCallback(() => {
      let on = true;
      loadJob(id)
        .then((x) => on && setO(x))
        .catch((e) => on && setError(e.message));
      if (rj && user) {
        loadRecruiterJobs(user)
          .then((r) => {
            if (!on) return;
            setConsent(r.consent || '');
            setRjob((r.jobs || []).find((j) => j.id === rj) || null);
          })
          .catch(() => {});
      }
      return () => {
        on = false;
      };
    }, [id, rj, user, loadJob]),
  );

  if (!o) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScreenHeader title="Your path to this job" fallback="/goal" />
        {error ? <Message error={error} /> : <ActivityIndicator color={colors.primary} style={{ marginTop: 60 }} />}
      </SafeAreaView>
    );
  }

  const entry = (shortlist || []).find((j) => j.vacancyId === o.vacancyId);
  const inPlan = !!entry;
  const addedExtras = new Set((entry?.plan?.need || []).map((n) => String(n.name).toLowerCase()));
  async function addExtra(e) {
    setError('');
    try {
      if (!inPlan) await shortlistJob(o.vacancyId); // the job goes on In progress with its courses
      await addJobCourse(o.vacancyId, e.name);
      setSavedMsg(`${e.name} is in your plan for this job.`);
      showFutureCv(e.name); // first, the CV it will give you (locked)
    } catch (err) {
      setError(err.message);
      throw err;
    }
  }
  const learn = o.toLearn || [];
  const check = [...(o.outstandingMandatory || []), ...(o.toConfirm || [])];
  const extras = (o.edge || []).slice(0, 4);
  const have = o.existing || [];
  const nothingToLearn = !learn.length;
  // where they are: 2 until the courses are in their plan (or there's nothing to learn), then 3
  const current = o.basic ? 2 : inPlan || (nothingToLearn && !check.length) ? 3 : 2;
  const stateOf = (n) => (n < current ? 'done' : n === current ? 'now' : 'later');
  const isOpen = (n) => (openStep ? openStep === n : n === current || (focus === 'apply' && n === 3));
  const toggle = (n) => {
    haptic.select();
    setOpenStep(isOpen(n) && openStep === n ? -1 : n);
  };

  async function addToPlan() {
    setError('');
    setBusy(true);
    try {
      const r = await shortlistJob(o.vacancyId);
      haptic.success();
      setSavedMsg(r?.learningDeadline ? `Added to your plan. Finish by ${fmt(r.learningDeadline)}, then apply.` : 'Added to your plan.');
      setOpenStep(3);
      if (r?.courses) showFutureCv(); // courses were added: first, the CV they will give you (locked)
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function interest() {
    setBusy(true);
    try {
      // "Shortlist it first": the unlock course for a not-yet-match, else the job with its courses
      const shortlistFirst = unlock ? (unlockOn ? null : startUnlock) : inPlan ? null : addToPlan;
      const v = await toggleInterest(user, rjob, consent, shortlistFirst ? { onShortlist: shortlistFirst } : {});
      if (v !== rjob.interested) {
        haptic.success();
        setRjob({ ...rjob, interested: v });
      }
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const totalHours = (o.applyEffort || o.effort)?.expected || 0;
  // "one course to a match": a certificate clears the requirement that rules this job out
  const unlock = o.basic && o.unlock?.length ? o.unlock : null;
  const unlockOn = unlock && unlock.every((u) => (chasing || []).some((c) => c.name.toLowerCase() === u.name.toLowerCase()));
  async function startUnlock() {
    setError('');
    setBusy(true);
    try {
      const dueDate = String(o.closingDate).slice(0, 10);
      for (const u of unlock) if (!(chasing || []).some((c) => c.name.toLowerCase() === u.name.toLowerCase())) await addChase({ name: u.name, dueDate });
      haptic.success();
      setSavedMsg(`On your plan. Finish by ${fmt(o.closingDate)}, tick it off in In progress, and this job becomes a match.`);
      showFutureCv(unlock[0]?.name); // first, the CV it will give you (locked)
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Your path to this job" fallback="/goal" right={<Pressable onPress={() => shareJob(o)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Share this job"><Ionicons name="share-social-outline" size={22} color={colors.primary} /></Pressable>} />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* the job, in one breath */}
        {rj ? <Text style={styles.tag}>RECRUITER JOB</Text> : null}
        <Text style={styles.title}>{o.title}</Text>
        <Text style={styles.sub}>{[o.employer, city(o)].filter(Boolean).join(' · ')}</Text>
        {o.closingDate ? <Text style={styles.close}>{`Closes ${fmt(o.closingDate)}${o.daysRemaining != null ? ` · ${o.daysRemaining} days left` : ''}`}</Text> : null}

        <View style={{ marginTop: 22, gap: 12 }}>
          {/* 1 - what you have */}
          <Step n={1} title="What you already have" sub={unlock ? 'Most of it - one thing is missing' : o.basic ? 'Upload or update your CV to see this' : `${o.current?.satisfied ?? have.length} of ${o.current?.mandatory ?? '?'} must-haves`} state={o.basic ? 'later' : stateOf(1)} open={isOpen(1)} onToggle={() => toggle(1)}>
            {have.length ? (
              have.map((h) => (
                <View key={h.requirement} style={styles.line}>
                  <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                  <Text style={styles.lineText}>{h.requirement}</Text>
                </View>
              ))
            ) : (
              <Text style={styles.muted}>Nothing on your CV matches this job yet.</Text>
            )}
          </Step>

          {/* 2 - learn what's missing */}
          <Step
            n={2}
            title={unlock ? 'Become a match' : o.basic ? 'Why it isn’t a match yet' : nothingToLearn ? (check.length ? 'Check a few things' : 'Nothing to learn') : 'Learn what’s missing'}
            sub={unlock ? `${unlock.length === 1 ? 'One course' : `${unlock.length} courses`} gets you there` : o.basic ? '' : nothingToLearn ? (check.length ? `${check.length} thing${check.length === 1 ? '' : 's'} to confirm` : 'Your CV covers it') : `${learn.length} course${learn.length === 1 ? '' : 's'}${totalHours ? ` · about ${totalHours} hours` : ''}${o.learningDeadline ? ` · by ${fmt(o.learningDeadline)}` : ''}`}
            state={stateOf(2)}
            open={isOpen(2)}
            onToggle={() => toggle(2)}
          >
            {unlock ? (
              <View>
                <Text style={styles.body}>{`This job asks for ${unlock.map((u) => u.requirement).join('; ')}. You don’t have it yet - but you can get it.`}</Text>
                {unlock.map((u) => {
                  const r = u.resources?.[0];
                  return (
                    <View key={u.name} style={styles.unlock}>
                      <Ionicons name="key" size={20} color={colors.primary} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.courseName}>{u.name}</Text>
                        {r ? <Text style={styles.courseMeta}>{`${r.title} · ${r.provider}${/free/i.test(r.cost || '') ? ` · ${r.cost.replace(/^free content/i, 'free to learn').replace(/paid certificate/i, 'the exam is paid')}` : ''}`}</Text> : null}
                      </View>
                      {r?.url ? (
                        <Pressable onPress={() => Linking.openURL(r.url).catch(() => {})} hitSlop={8} accessibilityRole="link" accessibilityLabel={`Open the ${u.name} course`}>
                          <Ionicons name="open-outline" size={20} color={colors.primary} />
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
                <View style={styles.cheerRow}>
                  <Text style={styles.cheer}>{`This is how people get into IT: one certificate and you’re in the running. ${o.daysRemaining != null ? `You have ${o.daysRemaining} days.` : ''}`}</Text>
                </View>
                <View style={{ marginTop: 16 }}>
                  <BigButton title={unlockOn ? 'On your plan ✓' : 'Add it to my plan'} icon={unlockOn ? 'checkmark-circle' : 'add-circle'} onPress={unlockOn ? () => router.navigate('/progress') : startUnlock} loading={busy} done={unlockOn} />
                  <Text style={styles.hint}>{unlockOn ? 'Tap to open In progress.' : 'It goes on In progress with a countdown to the closing date.'}</Text>
                </View>
              </View>
            ) : o.basic ? (
              <Text style={styles.body}>{o.summary || 'Open the full advert to see what it asks for.'}</Text>
            ) : null}
            {!o.basic && o.current?.mandatory ? (
              <FinishLine now={o.current.satisfied} will={o.projected?.satisfied ?? o.current.satisfied} of={o.current.mandatory} courses={learn.length} outOfReach={check.map((c) => c.requirement)} />
            ) : null}
            {learn.map((t, i) => {
              const r = (t.resources || [])[0];
              const free = r && /^free/i.test(r.cost || '');
              return (
                <View key={t.name} style={[styles.course, i > 0 && styles.courseLine]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.courseName}>{t.name}</Text>
                    <Text style={styles.courseMeta}>{[free ? 'Free' : r?.cost, t.hours?.expected && `about ${t.hours.expected} hours`, r?.provider].filter(Boolean).join(' · ')}</Text>
                  </View>
                  {r?.url ? (
                    <Pressable onPress={() => Linking.openURL(r.url).catch(() => {})} hitSlop={8} accessibilityRole="link" accessibilityLabel={`Open the ${t.name} course`}>
                      <Ionicons name="open-outline" size={20} color={colors.primary} />
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
            {check.length ? (
              <View style={{ marginTop: learn.length ? 14 : 0 }}>
                {learn.length ? <Text style={styles.miniHead}>ALSO CHECK</Text> : null}
                {check.map((c) => (
                  <View key={c.requirement} style={styles.line}>
                    <Ionicons name="help-circle" size={18} color="#B54708" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.lineText}>{c.requirement}</Text>
                      {c.why ? <Text style={styles.lineWhy}>{c.why}</Text> : null}
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
            {learn.length && !o.basic ? (
              <View style={{ marginTop: 16 }}>
                <BigButton title={inPlan ? 'In your plan ✓' : 'Add these courses to my plan'} icon={inPlan ? 'checkmark-circle' : 'add-circle'} onPress={inPlan ? () => router.navigate('/progress') : addToPlan} loading={busy} done={inPlan} />
                <Text style={styles.hint}>{inPlan ? 'Tap to open In progress, where you tick courses off.' : 'They go on your countdown in In progress, so you finish before the job closes.'}</Text>
              </View>
            ) : null}
            {extras.length && !o.basic ? <StandOut items={extras.map((e) => (typeof e === 'string' ? { name: e } : e))} added={addedExtras} onAdd={addExtra} /> : null}
          </Step>

          {/* 3 - apply / tell the recruiter */}
          <Step n={3} title={rj ? 'Tell the recruiter' : 'Apply'} sub={rj ? (rjob?.interested ? 'Applied ✓ The recruiter has your CV' : 'When you’re ready') : o.applyUrl ? 'On the job site' : 'When you’re ready'} state={rjob?.interested ? 'done' : stateOf(3)} open={isOpen(3)} onToggle={() => toggle(3)}>
            {rj ? (
              rjob ? (
                <>
                  <Text style={styles.body}>{rjob.interested ? 'You applied. The recruiter has your CV, name and email for this job, and will contact you if it’s a fit.' : consent}</Text>
                  <View style={{ marginTop: 14 }}>
                    <BigButton title={rjob.interested ? 'Applied ✓' : 'I’m interested'} icon={rjob.interested ? 'checkmark-circle' : 'hand-left'} onPress={rjob.interested ? undefined : interest} loading={busy} done={rjob.interested} />
                  </View>
                </>
              ) : (
                <ActivityIndicator color={colors.primary} />
              )
            ) : (
              <>
                <Text style={styles.body}>{inPlan || nothingToLearn ? 'When your courses are done, make a CV for this job in In progress, then apply on the job site.' : 'Add the courses first: you’ll have a much better chance.'}</Text>
                <View style={{ marginTop: 14, gap: 10 }}>
                  {inPlan ? <BigButton title="Open In progress" icon="play" onPress={() => router.navigate('/progress')} /> : null}
                  {o.applyUrl ? (
                    <Pressable onPress={() => Linking.openURL(o.applyUrl).catch(() => {})} style={styles.ghost} accessibilityRole="link">
                      <Text style={styles.ghostText}>Open the job advert</Text>
                      <Ionicons name="open-outline" size={16} color={colors.text} />
                    </Pressable>
                  ) : null}
                </View>
              </>
            )}
          </Step>
        </View>

        {savedMsg ? <Message success={savedMsg} /> : null}
        <Message error={error} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 16, paddingBottom: 60 },
  tag: { fontFamily: font.extrabold, fontSize: 11, letterSpacing: 1.2, color: colors.primary, marginBottom: 6 },
  title: { fontFamily: font.extrabold, fontSize: 20, lineHeight: 24, color: colors.text, letterSpacing: -0.5 },
  sub: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4 },
  close: { fontFamily: font.semibold, fontSize: 14, color: colors.text, marginTop: 8 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 7 },
  lineText: { fontFamily: font.medium, fontSize: 14, lineHeight: 19, color: colors.text, flex: 1 },
  lineWhy: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 2 },
  muted: { fontFamily: font.regular, fontSize: 14, color: colors.muted },
  body: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.text },
  course: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  courseLine: {},
  courseName: { fontFamily: font.bold, fontSize: 14, color: colors.text },
  courseMeta: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 2 },
  miniHead: { fontFamily: font.extrabold, fontSize: 11, letterSpacing: 1.2, color: colors.muted, marginBottom: 4 },
  extras: { marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border },
  unlock: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.field },
  cheerRow: { flexDirection: 'row', gap: 8, marginTop: 14, alignItems: 'flex-start' },
  cheer: { flex: 1, fontFamily: font.semibold, fontSize: 14, lineHeight: 20, color: colors.text },
  hint: { fontFamily: font.regular, fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 8 },
  ghost: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, backgroundColor: 'rgba(23,26,32,0.06)', minHeight: 50 },
  ghostText: { fontFamily: font.medium, fontSize: 15, color: colors.text },
});
