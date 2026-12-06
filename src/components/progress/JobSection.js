/**
 * One shortlisted job on In progress (redesign, owner 2026-12-05: "completely
 * redesign it so Jobs would be proud of it"). One card, one next step.
 *
 *   ┌──────────────────────────────────────────────┐
 *   │ [A]  Data Analyst                      5     │
 *   │      Acme · closes 12 Jan          days left │
 *   │                                              │
 *   │  ●━━━━━━━◉───────○───────○                   │
 *   │ Courses   CV     Apply   Result              │
 *   │                                              │
 *   │  CV match ▓▓▓▓▓▓▓░░░  67%                     │
 *   │  [        ⇪ Upload proof of completion     ]  │
 *   │             Show courses ⌄                    │
 *   └──────────────────────────────────────────────┘
 *   open: the courses (tick list), recommended courses, your CV, how it
 *   went, the advert and Remove.
 *
 * Proof is checked by the server (plan-routes: certificate of completion that
 * covers the skill and carries the user's name).
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, LayoutAnimation, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { go } from '../../lib/nav';
import { useCv } from '../../lib/cv-context';
import { Button, Message, haptic } from '../ui';
import ProofSheet from './ProofSheet';
import RecommendedCourses from './RecommendedCourses';
import { TRACK, jobStage } from '../../lib/job-stage';
import { colors, font, shadow } from '../../theme';

const fmt = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// a steady colour per employer for its letter tile
const TINTS = ['#005BEB', '#7A5AF8', '#0E9384', '#DD2590', '#E62E05', '#1570EF', '#4E5BA6', '#099250'];
const tint = (name = '') => TINTS[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TINTS.length];
const AMBER = '#B54708';

const OUTCOMES = [
  ['applied', 'I applied'],
  ['interview', 'I got an interview'],
  ['offer', 'I got the job'],
  ['rejected', 'Not successful'],
  ['not_applied', 'I did not apply'],
];

/** Courses -> CV -> Apply -> Result, as dots on one line. */
function Stepper({ step, finished }) {
  return (
    <View style={styles.stepper} accessibilityLabel={`Step ${Math.min(step + 1, TRACK.length)} of ${TRACK.length}: ${TRACK[Math.min(step, TRACK.length - 1)]}`}>
      {TRACK.map((name, i) => {
        const done = finished || i < step;
        const now = !finished && i === step;
        return (
          <View key={name} style={styles.stepCol}>
            <View style={styles.stepLineRow}>
              <View style={[styles.stepLine, i === 0 && styles.hidden, (done || now) && styles.stepLineOn]} />
              <View style={[styles.stepDot, done && styles.stepDotDone, now && styles.stepDotNow]}>
                {done ? <Ionicons name="checkmark" size={12} color="#fff" /> : now ? <View style={styles.stepDotInner} /> : null}
              </View>
              <View style={[styles.stepLine, i === TRACK.length - 1 && styles.hidden, done && styles.stepLineOn]} />
            </View>
            <Text style={[styles.stepLabel, (done || now) && styles.stepLabelOn]}>{name}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** One course in the open card: a tick-list row. */
function CourseRow({ n, daysLeft, deadline, last }) {
  const done = n.status === 'certified' || n.status === 'have';
  return (
    <View style={[styles.course, !last && styles.courseLine]}>
      <View style={[styles.tickBox, done && styles.tickBoxOn]}>{done ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}</View>
      <View style={{ flex: 1 }}>
        <View style={styles.courseTop}>
          <Text style={[styles.courseName, done && { color: colors.muted }]}>{n.name}</Text>
          {!done ? <Text style={[styles.courseDays, daysLeft <= 7 && { color: AMBER }]}>{daysLeft === 1 ? '1 day' : `${daysLeft} days`}</Text> : null}
        </View>
        <Text style={[styles.courseSub, done && { color: '#067647' }]}>
          {done ? (n.status === 'certified' ? 'Done · on your CV' : 'Done · already in your skills') : `Finish by ${fmt(deadline)}`}
        </Text>
        {n.edge ? <Text style={styles.edge}>{n.kind === 'job' ? 'Added later' : 'Extra · gives you an edge'}</Text> : null}
        {!done
          ? (n.resources || []).slice(0, 2).map((r) => (
              <Pressable key={r.url} onPress={() => (haptic.tap(), Linking.openURL(r.url).catch(() => {}))} style={styles.link} hitSlop={4}>
                <Ionicons name="play-circle" size={16} color={colors.primary} />
                <Text style={styles.linkText} numberOfLines={1}>{`${r.title} · ${r.provider}`}</Text>
              </Pressable>
            ))
          : null}
        {n.status === 'rejected' && n.certificate?.reason ? <Text style={styles.reject}>{n.certificate.reason}</Text> : null}
      </View>
    </View>
  );
}

function Feedback({ vacancyId }) {
  const { sendFeedback } = useCv();
  const [rating, setRating] = useState(0);
  const [outcome, setOutcome] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send() {
    setError('');
    setBusy(true);
    try {
      await sendFeedback(vacancyId, { rating, outcome });
      haptic.success();
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.feedback}>
      <Text style={styles.fbTitle}>Please rate the experience</Text>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Pressable key={i} onPress={() => (haptic.select(), setRating(i))} hitSlop={6} accessibilityLabel={`${i} stars`}>
            <Ionicons name={i <= rating ? 'star' : 'star-outline'} size={30} color={i <= rating ? '#F79009' : colors.faint} />
          </Pressable>
        ))}
      </View>
      <Text style={[styles.fbTitle, { marginTop: 14 }]}>How did this job application go?</Text>
      <View style={styles.chips}>
        {OUTCOMES.map(([k, label]) => (
          <Pressable key={k} onPress={() => (haptic.select(), setOutcome(k))} style={[styles.chip, outcome === k && styles.chipOn]}>
            <Text style={[styles.chipText, outcome === k && styles.chipTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Message error={error} />
      <Button title="Send" loading={busy} disabled={!rating || !outcome} onPress={send} />
    </View>
  );
}

/**
 * After "how did it go": keep asking until there's a final answer, as long as
 * the job is on In progress (it stays there after closing once you applied).
 *   applied   -> "Any news from <employer>?"  interview / offer / rejected
 *   interview -> "How did the interview go?"   offer / rejected
 *   offer     -> congratulations
 *   rejected  -> encouragement + find more jobs
 *   not_applied -> "Changed your mind?"         I applied
 */
const NEXT = {
  applied: {
    icon: 'mail-unread-outline',
    title: (e) => `Any news from ${e}?`,
    sub: 'We keep this job here so you can tell us when you hear back.',
    options: [
      ['interview', 'I got an interview'],
      ['offer', 'I got an offer'],
      ['rejected', 'I was rejected'],
    ],
  },
  interview: {
    icon: 'people-outline',
    title: () => 'How did the interview go?',
    sub: 'Good luck! Tell us when you hear back.',
    options: [
      ['offer', 'I got an offer'],
      ['rejected', 'I was rejected'],
    ],
  },
  offer: { icon: 'trophy', title: () => 'Congratulations! You got the job.', sub: 'Well done. Your new skills made the difference.', options: [] },
  rejected: {
    icon: 'heart-outline',
    title: () => "Sorry, it didn't work out this time.",
    sub: 'Your new skills stay on your CV. Similar jobs are waiting for you.',
    options: [],
    more: true,
  },
  not_applied: { icon: 'help-circle-outline', title: () => 'You did not apply.', sub: 'Changed your mind?', options: [['applied', 'I applied']] },
};

function Outcome({ vacancyId, employer, outcome }) {
  const { updateOutcome } = useCv();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const c = NEXT[outcome] || NEXT.applied;
  const win = outcome === 'offer';

  async function pick(k) {
    setError('');
    setBusy(k);
    try {
      await updateOutcome(vacancyId, k);
      if (k === 'offer') haptic.success();
      else haptic.tap();
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <View style={[styles.outcome, win && styles.outcomeWin]}>
      <View style={styles.outcomeTop}>
        <Ionicons name={c.icon} size={20} color={win ? '#067647' : colors.text} />
        <Text style={styles.outcomeTitle}>{c.title(employer)}</Text>
      </View>
      <Text style={styles.outcomeSub}>{c.sub}</Text>
      {c.options.length ? (
        <View style={styles.chips}>
          {c.options.map(([k, label]) => (
            <Pressable
              key={k}
              onPress={() => pick(k)}
              disabled={!!busy}
              style={({ pressed }) => [styles.chip, pressed && styles.chipOn]}
              accessibilityRole="button"
            >
              {busy === k ? <ActivityIndicator size="small" color={colors.text} /> : <Text style={styles.chipText}>{label}</Text>}
            </Pressable>
          ))}
        </View>
      ) : null}
      {c.more ? (
        <Pressable onPress={() => (haptic.tap(), router.navigate('/goal'))} style={styles.more} hitSlop={6}>
          <Text style={styles.moreText}>Find more jobs</Text>
          <Ionicons name="arrow-forward" size={16} color={colors.primary} />
        </Pressable>
      ) : null}
      <Message error={error} />
    </View>
  );
}

// signal: { vacancyId, n } from the hero's "Up next" - opens this job's next step
export default function JobSection({ job: j, signal }) {
  const { unshortlistJob, loadPlan } = useCv();
  // The plan normally comes with the job (GET /goal); if it didn't, fetch it.
  const [ownPlan, setOwnPlan] = useState(null);
  useEffect(() => {
    if (j.plan) return;
    loadPlan(j.vacancyId)
      .then(setOwnPlan)
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [j.plan, j.vacancyId]);
  const plan = j.plan || ownPlan;
  const applyUrl = j.applyUrl || plan?.job?.applyUrl || null;
  // Upload proof sheet: undefined = closed, null = ask which course, key = that course.
  const [proofFor, setProofFor] = useState(undefined);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const need = plan?.need || [];
  const isDone = (n) => n.status === 'certified' || n.status === 'have';
  const doneCount = need.filter(isDone).length;
  const openCourses = need.filter((n) => !isDone(n));
  const deadline = plan?.job?.learningDeadline || j.learningDeadline || j.closingDate;
  const daysLeft = plan?.daysLeft ?? 0;

  const t = jobStage(plan); // same stages as the job card on Jobs
  const stage = t.stage;
  const closed = j.closingDate < new Date().toISOString().slice(0, 10);
  const closeDays = Math.max(0, Math.ceil((new Date(`${j.closingDate}T23:59:59`).getTime() - Date.now()) / 86400000));
  const urgent = !closed && closeDays <= 3;
  const ats = plan?.ats?.total ? plan.ats : null;
  const atsPct = ats ? Math.round((ats.met / ats.total) * 100) : 0;

  // The tailored CV opens as its own full page (app/(app)/job-cv/[id].js).
  const makeCv = () => (haptic.tap(), go(`/job-cv/${j.vacancyId}?make=1`));
  const openCv = () => (haptic.tap(), go(`/job-cv/${j.vacancyId}`));
  const apply = () => (haptic.tap(), Linking.openURL(applyUrl).catch(() => {}));
  const openJob = () => (haptic.tap(), go(`/opportunity/${j.vacancyId}`));
  const askProof = () => (haptic.tap(), setError(''), setNotice(''), setProofFor(null));

  function remove() {
    Alert.alert('Remove this job?', 'Its courses come off In progress too.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => unshortlistJob(j.vacancyId).catch((e) => setError(e.message)) },
    ]);
  }

  // the ONE button on the card, by stage
  const action = {
    learning: { title: openCourses.length > 1 ? 'Upload proof of a course' : 'Upload proof of completion', icon: 'cloud-upload-outline', run: askProof },
    cv: { title: 'Make my ATS-ready CV', icon: 'sparkles', run: makeCv },
    apply: applyUrl
      ? { title: 'Apply now', icon: 'paper-plane-outline', run: apply }
      : { title: 'See my CV for this job', icon: 'document-text-outline', run: openCv },
  }[stage];
  // what the stage means, in one line
  const line = {
    loading: '',
    learning: openCourses.length ? `${doneCount} of ${plural(need.length, 'course', 'courses')} done. Next: ${openCourses[0].name}.` : '',
    cv: 'Courses done. Your CV is ready to be made.',
    apply: 'Your tailored CV is ready. Time to apply.',
    done:
      {
        applied: 'You applied. Tell us when you hear back.',
        interview: 'Interview! Tell us how it went.',
        offer: 'You got the job. Congratulations!',
        rejected: 'Not this time. Similar jobs are waiting.',
        not_applied: 'You did not apply. Changed your mind?',
      }[t.outcome] || 'Applied.',
  }[stage];

  // Tidy cards: closed by default, tap to open, tap again to close.
  const [open, setOpen] = useState(false);
  const turn = useRef(new Animated.Value(0)).current;
  const toggle = () => {
    haptic.select();
    LayoutAnimation.configureNext(LayoutAnimation.create(240, 'easeInEaseOut', 'opacity'));
    Animated.timing(turn, { toValue: open ? 0 : 1, duration: 240, useNativeDriver: true }).start();
    setOpen((o) => !o);
  };

  // "Up next" on the hero points here
  useEffect(() => {
    if (!signal || signal.vacancyId !== j.vacancyId) return;
    // a one-off jump from the hero, not a render loop
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!open) toggle();
    if (stage === 'learning') setProofFor(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signal]);

  return (
    <View style={[styles.card, shadow.card]}>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${j.title} at ${j.employer}. ${line}`}
      >
        {/* who and when */}
        <View style={styles.head}>
          <View style={[styles.logo, { backgroundColor: tint(j.employer) }]}>
            <Text style={styles.logoText}>{(j.employer || '?').trim()[0].toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.role} numberOfLines={2}>
              {j.title}
            </Text>
            <Text style={styles.employer} numberOfLines={1}>
              {`${j.employer} · closes ${fmt(j.closingDate)}`}
            </Text>
          </View>
          <View style={styles.clock}>
            {closed ? (
              <Text style={styles.clockClosed}>Closed</Text>
            ) : (
              <>
                <Text style={[styles.clockN, urgent && { color: AMBER }]}>{closeDays}</Text>
                <Text style={[styles.clockLabel, urgent && { color: AMBER }]}>{closeDays === 1 ? 'day left' : 'days left'}</Text>
              </>
            )}
          </View>
        </View>

        {/* where you are */}
        <Stepper step={t.step} finished={stage === 'done'} />
        {line ? <Text style={styles.line}>{line}</Text> : null}

        {/* how much of the advert your CV covers */}
        {ats ? (
          <View style={styles.match}>
            <Text style={styles.matchLabel}>CV match</Text>
            <View style={styles.matchTrack}>
              <View style={[styles.matchFill, { width: `${atsPct}%` }, atsPct === 100 && { backgroundColor: colors.success }]} />
            </View>
            <Text style={[styles.matchPct, atsPct === 100 && { color: '#067647' }]}>{`${atsPct}%`}</Text>
          </View>
        ) : null}
      </Pressable>

      {/* the one thing to do now */}
      {action ? (
        <Pressable onPress={action.run} style={({ pressed }) => [styles.primary, pressed && styles.pressed]} accessibilityRole="button">
          <Ionicons name={action.icon} size={18} color="#fff" />
          <Text style={styles.primaryText}>{action.title}</Text>
        </Pressable>
      ) : null}

      <Pressable onPress={toggle} style={styles.toggle} hitSlop={6} accessibilityRole="button">
        <Text style={styles.toggleText}>{open ? 'Hide details' : need.length ? 'Show courses and details' : 'Show details'}</Text>
        <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
          <Ionicons name="chevron-down" size={16} color={colors.primary} />
        </Animated.View>
      </Pressable>

      {open ? (
        <View style={styles.body}>
          {!plan ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} /> : null}

          {need.length ? (
            <>
              <Text style={styles.eyebrow}>{`COURSES · ${doneCount} OF ${need.length} DONE`}</Text>
              <View style={styles.group}>
                {need.map((n, i) => (
                  <CourseRow key={n.key} n={n} daysLeft={daysLeft} deadline={deadline} last={i === need.length - 1} />
                ))}
              </View>
            </>
          ) : plan ? (
            <View style={styles.matchAll}>
              <Ionicons name="checkmark-circle" size={20} color={colors.success} />
              <Text style={styles.matchAllText}>You already have every skill this job asks for.</Text>
            </View>
          ) : null}

          {/* recommended courses: one tap to add (optional, never locks CV / Apply) */}
          {plan ? <RecommendedCourses job={j} onAdded={(name) => setNotice(`${name} is added. Your countdown has started.`)} /> : null}

          <Message error={error} success={notice} />

          {stage === 'apply' ? <Feedback vacancyId={j.vacancyId} /> : null}
          {stage === 'done' ? <Outcome vacancyId={j.vacancyId} employer={j.employer} outcome={plan.feedback.outcome} /> : null}

          {/* quiet links, like an iOS list */}
          <View style={[styles.group, { marginTop: 16 }]}>
            {plan?.cvGeneratedAt ? (
              <Row icon="document-text-outline" title="My CV for this job" sub={`Made ${fmt(plan.cvGeneratedAt)}`} onPress={openCv} />
            ) : null}
            <Row icon="briefcase-outline" title="The job advert" sub="What they ask for and how to apply" onPress={openJob} last />
          </View>

          <Pressable onPress={remove} style={styles.remove} hitSlop={8} accessibilityRole="button">
            <Text style={styles.removeText}>Remove this job</Text>
          </Pressable>
        </View>
      ) : null}

      {plan ? (
        <ProofSheet
          visible={proofFor !== undefined}
          job={j}
          courses={openCourses}
          start={proofFor}
          onClose={() => setProofFor(undefined)}
          onDone={(name) => setNotice(`${name} is done. It is on your CV now.`)}
        />
      ) : null}
    </View>
  );
}

function Row({ icon, title, sub, onPress, last }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, !last && styles.courseLine, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <Ionicons name={icon} size={20} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSub}>{sub}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.faint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.bg, borderRadius: 24, padding: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  pressed: { opacity: 0.9, transform: [{ scale: 0.98 }] },
  hidden: { opacity: 0 },

  // head
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  logoText: { fontFamily: font.extrabold, fontSize: 18, color: '#fff' },
  role: { fontFamily: font.extrabold, fontSize: 17, lineHeight: 22, color: colors.text, letterSpacing: -0.2 },
  employer: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 2 },
  clock: { alignItems: 'flex-end', minWidth: 48 },
  clockN: { fontFamily: font.extrabold, fontSize: 24, lineHeight: 28, color: colors.text, letterSpacing: -0.5 },
  clockLabel: { fontFamily: font.medium, fontSize: 11, color: colors.muted },
  clockClosed: { fontFamily: font.bold, fontSize: 13, color: colors.muted },

  // stepper
  stepper: { flexDirection: 'row', marginTop: 22 },
  stepCol: { flex: 1, alignItems: 'center' },
  stepLineRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  stepLine: { flex: 1, height: 2, backgroundColor: colors.border },
  stepLineOn: { backgroundColor: colors.success },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotDone: { backgroundColor: colors.success, borderColor: colors.success },
  stepDotNow: { borderColor: colors.primary },
  stepDotInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  stepLabel: { fontFamily: font.semibold, fontSize: 11, color: colors.faint, marginTop: 6 },
  stepLabelOn: { color: colors.text },
  line: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: '#344054', marginTop: 16 },

  // CV match
  match: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  matchLabel: { fontFamily: font.semibold, fontSize: 13, color: colors.muted },
  matchTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  matchFill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  matchPct: { fontFamily: font.bold, fontSize: 13, color: colors.primary, minWidth: 36, textAlign: 'right' },

  // the button
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingVertical: 15,
  },
  primaryText: { fontFamily: font.bold, fontSize: 16, color: '#fff' },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 6, paddingVertical: 10 },
  toggleText: { fontFamily: font.semibold, fontSize: 14, color: colors.primary },

  // open
  body: { marginTop: 4, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  eyebrow: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.2, color: colors.muted, marginBottom: 8 },
  group: { backgroundColor: colors.canvas, borderRadius: 16, paddingHorizontal: 14 },
  course: { flexDirection: 'row', gap: 12, paddingVertical: 14 },
  courseLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  tickBox: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.faint, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  tickBoxOn: { backgroundColor: colors.success, borderColor: colors.success },
  courseTop: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  courseName: { flex: 1, fontFamily: font.bold, fontSize: 15, lineHeight: 21, color: colors.text },
  courseDays: { fontFamily: font.bold, fontSize: 13, color: colors.text },
  courseSub: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 2 },
  edge: { fontFamily: font.semibold, fontSize: 12, color: AMBER, marginTop: 4 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  linkText: { flex: 1, fontFamily: font.semibold, fontSize: 13, color: colors.primary },
  reject: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.error, marginTop: 6 },
  matchAll: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.successSoft, borderRadius: 16, padding: 14 },
  matchAllText: { flex: 1, fontFamily: font.semibold, fontSize: 14, lineHeight: 20, color: '#067647' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  rowTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.text },
  rowSub: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 2 },
  remove: { alignSelf: 'center', marginTop: 16, paddingVertical: 6 },
  removeText: { fontFamily: font.semibold, fontSize: 14, color: colors.error },

  // how it went
  feedback: { marginTop: 16, backgroundColor: colors.canvas, borderRadius: 16, padding: 16, gap: 10 },
  fbTitle: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  stars: { flexDirection: 'row', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipOn: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { fontFamily: font.semibold, fontSize: 14, color: '#344054' },
  chipTextOn: { color: '#fff' },
  outcome: { marginTop: 16, backgroundColor: colors.canvas, borderRadius: 16, padding: 16, gap: 10 },
  outcomeWin: { backgroundColor: colors.successSoft },
  outcomeTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  outcomeTitle: { flex: 1, fontFamily: font.bold, fontSize: 15, color: colors.text },
  outcomeSub: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: '#344054' },
  more: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  moreText: { fontFamily: font.bold, fontSize: 14, color: colors.primary },
});
