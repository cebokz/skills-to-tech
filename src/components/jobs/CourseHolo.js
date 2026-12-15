/**
 * Recommended courses on a job card, and the hologram a course opens into - PREVIEW builds only
 * (used by components/jobs/CalmJobs). Owner 2026-12-14: "recommended courses for the job where the
 * user can click each one, pops up holographically, and then choose whether or not to add it to
 * their learning path".
 *
 * It says three short things (owner 2026-12-14): WHAT it is, WHERE to find it, WHY to finish it and have
 * it on your CV BEFORE you apply. Everything else waits behind "Tell me more". Facts come from the
 * course list only, never invented.
 *
 * FEELING: "this one course is within my reach - and it's my choice."
 * WOW: the course rises out of the card as a hologram, a soft light drifting slowly round its edge.
 *   Owner 2026-12-15: "love what it says, hate how it looks" - now the app's light glass: a pearl-white
 *   card, graphite words, blue only on the button and links; the light round the edge stays.
 *   Calm on purpose (owner 2026-12-14: "I love it, just calm it down, it's too busy"): three cool
 *   colours, one slow drift, the card itself stands still, nothing sweeping across the words.
 *   (Phones set to "reduce motion" get the same card, still.)
 *
 *   coursesOf(o)                      -> { kind: 'learn'|'unlock'|'extra', names[] } for a job card
 *   onPathNames(o, shortlist, chasing) -> Set of lower-case course names already on their path
 *   <CourseChips o={o} on={Set} onPick={(name) => ...} lead="What to learn for this job" max={2} />
 *   <CourseHolo job={o} name="SQL basics" kind="learn" on={bool} onClose={fn} onAdded={fn} />
 *
 * TECHNOLOGY: details come from useCv().loadJob (opened on tap, so the list stays fast). Adding:
 *   - unlock (a certificate that makes them a match) -> addChase, due on the closing date
 *   - job not on In progress yet -> shortlistJob with ONLY this course
 *   - job already there -> addJobCourse
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useCv } from '../../lib/cv-context';
import { showFutureCv } from '../../lib/future-cv';
import { BlueFill } from '../brand';
import { haptic } from '../ui';
import { colors, font, radius } from '../../theme';

const low = (s) => String(s || '').toLowerCase();
const fmt = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) : '');
const HOLO = ['#E4E8EE', '#7CC4FF', '#005BEB', '#E4E8EE', '#E4E8EE']; // pearl, with one sweep of brand light
const SPIN = 900; // bigger than any card, so its corners are always lit

/** The courses to recommend for a job: what's missing first; extras only when nothing is missing. */
export function coursesOf(o) {
  if (o.basic) return { kind: 'unlock', names: (o.unlock || []).map((u) => u.name) };
  if (o.toLearn?.length) return { kind: 'learn', names: o.toLearn };
  return { kind: 'extra', names: (o.edge || []).map((e) => (typeof e === 'string' ? e : e.name)) };
}

/** Course names already on their learning path for this job. */
export function onPathNames(o, shortlist, chasing) {
  const entry = (shortlist || []).find((j) => j.vacancyId === o.vacancyId);
  const skills = (chasing || []).filter((c) => o.basic || c.vacancyId === o.vacancyId);
  return new Set([...(entry?.plan?.need || []), ...skills].map((n) => low(n.name)));
}

export function CourseChips({ o, on, onPick, onMore, max = 2, lead = '', dark = false }) {
  const { names } = coursesOf(o);
  if (!names.length) return null;
  const more = names.length - max;
  return (
    <View style={styles.chipsBox}>
      {lead ? <Text style={[styles.chipsHead, dark && { color: 'rgba(255,255,255,0.65)' }]}>{lead}</Text> : null}
      <View style={styles.chips}>
        {names.slice(0, max).map((n) => {
          const added = on.has(low(n));
          return (
            <Pressable
              key={n}
              onPress={() => onPick(n)}
              hitSlop={4}
              style={({ pressed }) => [styles.chip, dark && styles.chipDark, added && (dark ? styles.chipOnDark : styles.chipOn), pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel={added ? `${n}, on your learning path` : `${n}. See this course`}
            >
              <Ionicons name={added ? 'checkmark-circle' : 'school'} size={14} color={added ? (dark ? '#5BE49B' : colors.success) : dark ? '#4DF3FF' : colors.primary} />
              <Text style={[styles.chipText, dark && { color: '#fff' }]} numberOfLines={1}>
                {n}
              </Text>
            </Pressable>
          );
        })}
        {more > 0 ? (
          <Pressable onPress={onMore} hitSlop={4} style={[styles.chip, dark && styles.chipDark]} accessibilityRole="button" accessibilityLabel={`${more} more courses. Open this job`}>
            <Text style={[styles.chipText, dark && { color: '#fff' }]}>{`+${more} more`}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Find the tapped course in the full job details. */
function findCourse(o, name) {
  const all = [...(o.toLearn || []), ...(o.unlock || []), ...(o.edge || [])].filter((c) => c && typeof c === 'object');
  return all.find((c) => low(c.name) === low(name)) || null;
}

export default function CourseHolo({ job, name, kind, on, onClose, onAdded }) {
  const { loadJob, shortlist, shortlistJob, addJobCourse, addChase } = useCv();
  const [rise] = useState(() => new Animated.Value(0));
  const [spin] = useState(() => new Animated.Value(0));
  const [detail, setDetail] = useState(null); // the full job; null while loading
  const [failed, setFailed] = useState(false); // details didn't load: the card still works
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(on);
  const [by, setBy] = useState('');
  const [error, setError] = useState('');
  const [more, setMore] = useState(false); // "Tell me more" opened

  const { vacancyId } = job;
  useEffect(() => {
    let live = true;
    loadJob(vacancyId)
      .then((x) => live && setDetail(x))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [vacancyId, loadJob]);

  useEffect(() => {
    let live = true;
    const loops = [];
    haptic.tap();
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((still) => {
        if (!live) return;
        if (still) {
          Animated.timing(rise, { toValue: 1, duration: 160, useNativeDriver: true }).start();
          return;
        }
        Animated.spring(rise, { toValue: 1, speed: 10, bounciness: 0, useNativeDriver: true }).start();
        loops.push(
          Animated.loop(Animated.timing(spin, { toValue: 1, duration: 18000, easing: Easing.linear, useNativeDriver: true })),
        );
        loops.forEach((l) => l.start());
      });
    return () => {
      live = false;
      loops.forEach((l) => l.stop());
    };
  }, [rise, spin]);

  const close = (then) => {
    if (busy) return;
    Animated.timing(rise, { toValue: 0, duration: 170, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => {
      onClose();
      then?.();
    });
  };

  const course = detail ? findCourse(detail, name) : null;
  const r = course?.resources?.[0];
  const hours = course?.hours?.expected;
  const cost = !r ? '' : /^free content/i.test(r.cost || '') ? 'Free to learn, the exam is paid' : /^free/i.test(r.cost || '') ? 'Free' : r.cost || '';
  const deadline = kind === 'unlock' ? job.closingDate : detail?.learningDeadline || job.closingDate;
  // three short lines: what it is, where to find it, why finish it before applying
  const what = [r?.title || `A course in ${name}`, cost, hours && `about ${hours} hours`].filter(Boolean).join(' · ');
  const why = `${kind === 'extra' ? 'It helps you stand out.' : 'This job asks for it.'} Finish by ${fmt(deadline)}, then apply with it on your CV.`;
  // the rest, only if they ask for it
  const extra = [
    kind === 'extra' ? course?.why : course?.forRequirement && `The advert says: “${course.forRequirement}”`,
    kind === 'unlock' ? 'When you finish, mark it done in In progress.' : 'When you finish, upload your certificate in In progress and it goes on your CV.',
    r?.needsComputer ? 'You need a computer for this course.' : r?.mobileFriendly ? 'This course works on your phone.' : '',
    job.closingDate && `The job closes on ${fmt(job.closingDate)}.`,
  ].filter(Boolean);

  async function add() {
    setError('');
    setBusy(true);
    try {
      let finish = deadline;
      if (kind === 'unlock') await addChase({ name, dueDate: String(job.closingDate).slice(0, 10) });
      else if ((shortlist || []).some((j) => j.vacancyId === vacancyId))
        // a recruiter job isn't in the saved feed, so the server can't look the course link up: send it
        await addJobCourse(vacancyId, name, job.recruiterJobId && r?.url ? r.url : '');
      else finish = (await shortlistJob(vacancyId, [name]))?.learningDeadline || finish;
      haptic.success();
      setBy(finish);
      setDone(true);
      onAdded?.();
      close(() => showFutureCv(name)); // first, the CV this course will give you (locked)
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const card = {
    opacity: rise.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
    transform: [
      { perspective: 900 },
      { translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [60, 0] }) },
      { rotateX: rise.interpolate({ inputRange: [0, 1], outputRange: ['14deg', '0deg'] }) },
      { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
    ],
  };

  return (
    <Modal visible transparent animationType="none" onRequestClose={() => close()} statusBarTranslucent>
      <Animated.View style={[styles.dim, { opacity: rise.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityRole="button" accessibilityLabel="Close" />
      </Animated.View>
      <View style={styles.stage} pointerEvents="box-none">
        <Animated.View style={[styles.lift, card]} accessibilityViewIsModal>
          <View style={styles.edge}>
            {/* light running round the edge */}
            <Animated.View pointerEvents="none" style={[styles.spin, { transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}>
              <LinearGradient colors={HOLO} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            </Animated.View>
            <View style={styles.glass}>
              <LinearGradient pointerEvents="none" colors={['#FFFFFF', '#F4F6F9']} start={{ x: 0, y: 0 }} end={{ x: 0.4, y: 1 }} style={StyleSheet.absoluteFill} />

              <Text style={styles.name}>{name}</Text>

              {detail || failed ? (
                <View style={styles.facts}>
                  <Fact head="What it is" text={what} />
                  {r ? <Fact head="Where to find it" text={r.provider} onPress={r.url ? () => Linking.openURL(r.url).catch(() => {}) : undefined} /> : null}
                  <Fact head="Why, before you apply" text={why} />
                  {more ? (
                    <View style={styles.more}>
                      {extra.map((t) => (
                        <Text key={t} style={styles.moreText}>
                          {t}
                        </Text>
                      ))}
                    </View>
                  ) : (
                    <Pressable onPress={() => (haptic.select(), setMore(true))} hitSlop={10} style={styles.look} accessibilityRole="button">
                      <Text style={styles.lookText}>Tell me more</Text>
                      <Ionicons name="chevron-down" size={15} color={colors.primary} />
                    </Pressable>
                  )}
                </View>
              ) : (
                <ActivityIndicator color={colors.primary} style={{ marginVertical: 26 }} />
              )}

              {error ? <Text style={styles.error}>{error}</Text> : null}

              {done ? (
                <>
                  <View style={styles.doneRow} accessibilityLiveRegion="polite">
                    <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                    <Text style={styles.doneText}>{by ? `In your stack. Finish by ${fmt(by)}.` : 'In your stack.'}</Text>
                  </View>
                  <Pressable onPress={() => close()} style={styles.main} accessibilityRole="button">
                    <BlueFill />
                    <Text style={styles.mainText}>Done</Text>
                  </Pressable>
                  <Pressable onPress={() => close(() => router.navigate('/progress'))} style={styles.ghost} accessibilityRole="button">
                    <Text style={styles.ghostText}>Open In progress</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Pressable onPress={add} disabled={busy || (!detail && !failed)} style={[styles.main, !detail && !failed && { opacity: 0.6 }]} accessibilityRole="button">
                    <BlueFill />
                    {busy ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="add-circle" size={19} color="#fff" />}
                    <Text style={styles.mainText}>Add to my stack</Text>
                  </Pressable>
                  <Pressable onPress={() => close()} disabled={busy} style={styles.ghost} accessibilityRole="button">
                    <Text style={styles.ghostText}>Not yet</Text>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

/** One line of the hologram; with onPress it is a link (opens the course). */
function Fact({ head, text, onPress }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} hitSlop={6} style={styles.fact} accessibilityRole={onPress ? 'link' : 'text'} accessibilityLabel={`${head}: ${text}`}>
      <View style={{ flex: 1 }}>
        <Text style={styles.factHead}>{head}</Text>
        <Text style={styles.factText}>{text}</Text>
      </View>
      {onPress ? <Ionicons name="open-outline" size={18} color={colors.primary} style={{ alignSelf: 'center' }} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chipsBox: { marginTop: 12 },
  chipsHead: { fontFamily: font.semibold, fontSize: 12, color: colors.muted, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%', minHeight: 40, borderRadius: radius.chip, borderWidth: 1, borderColor: '#BDD4F7', paddingHorizontal: 12, backgroundColor: colors.primarySoft },
  chipDark: { backgroundColor: 'rgba(255,255,255,0.12)' },
  chipOn: { backgroundColor: colors.successSoft, borderColor: '#A9DDBE' },
  chipOnDark: { backgroundColor: 'rgba(91,228,155,0.18)' },
  chipText: { fontFamily: font.semibold, fontSize: 13, color: colors.text, flexShrink: 1 },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(23,26,32,0.42)' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 22 },
  lift: { width: '100%', maxWidth: 380, borderRadius: 26, backgroundColor: 'transparent', shadowColor: '#0A1230', shadowOpacity: 0.18, shadowRadius: 30, shadowOffset: { width: 0, height: 16 }, elevation: 12 },
  edge: { borderRadius: 24, padding: 1.5, overflow: 'hidden' },
  spin: { position: 'absolute', width: SPIN, height: SPIN, top: '50%', left: '50%', marginTop: -SPIN / 2, marginLeft: -SPIN / 2 },
  glass: { borderRadius: 23, overflow: 'hidden', backgroundColor: '#FFFFFF', padding: 24 },
  name: { fontFamily: font.semibold, fontSize: 21, lineHeight: 26, letterSpacing: -0.5, color: colors.text },
  facts: { marginTop: 18, gap: 16 },
  fact: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  factHead: { fontFamily: font.regular, fontSize: 12, color: colors.faint, marginBottom: 2 },
  factText: { fontFamily: font.medium, fontSize: 15, lineHeight: 21, color: colors.text },
  more: { gap: 8, borderRadius: 14, padding: 14, backgroundColor: 'rgba(23,26,32,0.04)' },
  moreText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted },
  look: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 6 },
  lookText: { fontFamily: font.medium, fontSize: 14, color: colors.primary },
  error: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: colors.error, marginTop: 12 },
  main: { marginTop: 20, minHeight: 48, borderRadius: radius.control, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, overflow: 'hidden' },
  mainText: { fontFamily: font.semibold, fontSize: 15, color: '#fff' },
  ghost: { alignItems: 'center', justifyContent: 'center', minHeight: 48, marginTop: 4 },
  ghostText: { fontFamily: font.medium, fontSize: 15, color: colors.muted },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 18 },
  doneText: { flex: 1, fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: colors.text },
});
