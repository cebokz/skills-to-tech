/**
 * Shortlist a job - opens INSIDE the job card (owner spec 2026-12-05).
 *
 *   <ShortlistPanel vacancyId onClose />
 *
 * 1. Every skill the job needs, in one list:
 *      ✓ ticked     - you already have it (from your CV)
 *      ⏱ Required   - you are short: the course is always included
 *      ! check      - something only you can confirm (e.g. a licence)
 *    Then "RECOMMENDED TO GIVE YOU AN EDGE" - on EVERY job, even a full
 *    match: up to 3 optional courses from this advert (server
 *    opportunity/edge.js), each with why ("The advert lists this as a plus").
 *    "Add course" works the same; they never block the CV or Apply.
 *    Required is required (owner 2026-12-05): the courses this job needs are
 *    always in, marked "Required" (no button). Edge courses are marked
 *    "Optional" with "Add course". A summary shows the total: "2 needed +
 *    1 extra course · about 30 hours · 24 days (about 1.5 hours a day)".
 *    More courses can be added later on In progress.
 * 2. "Save": the card spins while it saves, then says
 *      "You have X days to finish Y courses to make your CV stronger for
 *       this role." with a tick, and moves the user to In progress, where
 *    each added course counts down with "Upload proof of completion".
 * Short, common words: many users read English as a second language.
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCv } from '../../lib/cv-context';
import { showFutureCv } from '../../lib/future-cv';
import { Button, Message, haptic } from '../ui';
import { colors, font } from '../../theme';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// preselect: edge course names tapped on the job card - already added
export default function ShortlistPanel({ vacancyId, onClose, preselect = [] }) {
  const { loadJob, shortlistJob } = useCv();
  const [job, setJob] = useState(null);
  const [picked, setPicked] = useState([]); // names of skills added as "Pending"
  const [phase, setPhase] = useState('loading'); // loading | pick | saving | saved
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');
  const spin = useRef(new Animated.Value(0)).current;
  const tick = useRef(new Animated.Value(0)).current;
  const flip = useRef(new Animated.Value(0)).current; // the card spins once as it saves

  useEffect(() => {
    let live = true;
    loadJob(vacancyId)
      .then((o) => {
        if (!live) return;
        setJob(o);
        // required courses are always in; plus any edge course tapped on the card
        setPicked([...(o.toLearn || []).map((t) => t.name), ...(o.edge || []).filter((e) => preselect.includes(e.name)).map((e) => e.name)]);
        setPhase('pick');
      })
      .catch((e) => live && (setError(e.message), setPhase('pick')));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vacancyId]);

  const toggle = (name) => {
    haptic.select();
    setPicked((p) => (p.includes(name) ? p.filter((n) => n !== name) : [...p, name]));
  };

  async function save() {
    setError('');
    setPhase('saving');
    haptic.tap();
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }));
    spin.setValue(0);
    loop.start();
    flip.setValue(0);
    Animated.timing(flip, { toValue: 1, duration: 750, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
    try {
      const r = await shortlistJob(vacancyId, picked);
      loop.stop();
      setSaved(r || { courses: picked.length, daysLeft: null });
      setPhase('saved');
      haptic.success();
      Animated.spring(tick, { toValue: 1, useNativeDriver: true, speed: 12, bounciness: 0 }).start();
      setTimeout(() => {
        onClose?.();
        if (picked?.length) showFutureCv(picked[0]); // first, the CV these courses will give you (locked)
        else router.navigate('/progress');
      }, 2600);
    } catch (e) {
      loop.stop();
      haptic.error();
      setError(e.message);
      setPhase('pick');
    }
  }

  if (phase === 'loading')
    return (
      <View style={[styles.panel, styles.center]}>
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.muted}>Loading the skills for this job...</Text>
      </View>
    );

  if (phase === 'saving' || phase === 'saved') {
    const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
    const n = saved?.courses ?? picked.length;
    const rotateY = flip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
    return (
      <Animated.View style={[styles.panel, styles.center, { paddingVertical: 26, transform: [{ perspective: 900 }, { rotateY }] }]}>
        {phase === 'saving' ? (
          <>
            <Animated.View style={{ transform: [{ rotate }] }}>
              <Ionicons name="sync" size={34} color={colors.primary} />
            </Animated.View>
            <Text style={styles.savingText}>Saving...</Text>
          </>
        ) : (
          <>
            <Animated.View style={[styles.tick, { transform: [{ scale: tick }] }]}>
              <Ionicons name="checkmark" size={30} color="#fff" />
            </Animated.View>
            <Text style={styles.savedTitle}>Saved</Text>
            <Text style={styles.savedText}>
              {n
                ? `You have ${saved?.daysLeft != null ? plural(saved.daysLeft, 'day', 'days') : 'until the closing date'} to finish ${plural(n, 'course', 'courses')} to make your CV stronger for this role.`
                : 'Your CV already matches this role. Make your tailored CV on In progress.'}
            </Text>
            <Text style={styles.muted}>Taking you to In progress...</Text>
          </>
        )}
      </Animated.View>
    );
  }

  const have = job?.existing || [];
  const learn = job?.toLearn || [];
  const check = job?.outstandingMandatory || [];
  const edge = job?.edge || [];
  // how much the user is taking on
  const needPicked = learn.filter((t) => picked.includes(t.name));
  const edgePicked = edge.filter((t) => picked.includes(t.name));
  const hours = needPicked.reduce((a, t) => a + (t.hours?.expected || 0), 0);
  const deadline = job?.learningDeadline || job?.closingDate;
  const days = deadline ? Math.max(1, Math.ceil((new Date(`${deadline}T23:59:59`) - Date.now()) / 86400000)) : null;

  return (
    <View style={styles.panel}>
      <Text style={styles.h}>WHAT THIS JOB NEEDS</Text>
      <Message error={error} />

      {job ? (
        <View style={styles.list}>
          {have.map((h, i) => (
            <View key={`h${i}`} style={styles.row}>
              <View style={[styles.box, styles.boxOn]}>
                <Ionicons name="checkmark" size={16} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{h.requirement}</Text>
                <Text style={styles.sub}>You have this</Text>
              </View>
            </View>
          ))}

          {learn.map((t) => (
            <View key={t.name} style={styles.row}>
              <View style={[styles.box, styles.boxPending]}>
                <Ionicons name="time" size={14} color="#B54708" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{t.name}</Text>
                <Text style={styles.sub}>{t.hours?.expected ? `This job needs it · about ${t.hours.expected} hours` : 'This job needs it'}</Text>
              </View>
              <Text style={[styles.tag, styles.tagRequired]}>Required</Text>
            </View>
          ))}

          {check.map((c, i) => (
            <View key={`c${i}`} style={styles.row}>
              <View style={[styles.box, styles.boxCheck]}>
                <Text style={styles.bang}>!</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{c.requirement}</Text>
                <Text style={styles.sub}>Check this yourself</Text>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {/* optional courses that make this application stronger */}
      {edge.length ? (
        <View style={styles.edge}>
          <View style={styles.edgeHead}>
            <Ionicons name="star" size={16} color="#B54708" />
            <Text style={styles.edgeTitle}>RECOMMENDED TO GIVE YOU AN EDGE</Text>
          </View>
          <Text style={styles.edgeIntro}>
            {learn.length ? 'Optional. These make your application stronger.' : 'You match this job. Add a course to stand out from other people who apply.'}
          </Text>
          <View style={styles.list}>
            {edge.map((t) => {
              const on = picked.includes(t.name);
              return (
                <View key={t.key} style={styles.row}>
                  <View style={[styles.box, styles.boxEdge, on && styles.boxPending]}>
                    <Ionicons name={on ? 'time' : 'star-outline'} size={14} color="#B54708" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.nameRow}>
                      <Text style={styles.name}>{t.name}</Text>
                      <Text style={[styles.tag, styles.tagOptional]}>Optional</Text>
                    </View>
                    <Text style={styles.sub}>{on ? 'Pending - course added' : t.why}</Text>
                  </View>
                  <Pressable onPress={() => toggle(t.name)} style={[styles.add, on && styles.addOn]} hitSlop={6} accessibilityRole="button">
                    <Text style={[styles.addText, on && styles.addTextOn]}>{on ? 'Pending' : 'Add course'}</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {job ? (
        <View style={styles.summary}>
          {picked.length ? (
            <>
              <Text style={styles.summaryTitle}>
                {[needPicked.length ? `${needPicked.length} needed` : '', edgePicked.length ? `${edgePicked.length} extra` : ''].filter(Boolean).join(' + ') +
                  (picked.length === 1 ? ' course' : ' courses')}
              </Text>
              <Text style={styles.summaryText}>
                {[
                  hours ? `About ${hours} hours of learning${edgePicked.length ? ' (plus the extra courses)' : ''}` : '',
                  days
                    ? `${plural(days, 'day', 'days')} to do it${hours ? ` - about ${Math.max(0.5, Math.round((hours / days) * 2) / 2)} hours a day` : ''}`
                    : '',
                ]
                  .filter(Boolean)
                  .join('. ')}
                .
              </Text>
            </>
          ) : (
            <Text style={styles.summaryText}>
              {learn.length || edge.length
                ? 'No courses yet. You can still save this job and add courses later on In progress.'
                : 'You have everything this job asks for.'}
            </Text>
          )}
        </View>
      ) : null}

      <View style={styles.actions}>
        <Pressable onPress={onClose} style={styles.cancel} hitSlop={6}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Button title="Save" icon="checkmark" onPress={save} disabled={!job} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.border },
  center: { alignItems: 'center', gap: 10, paddingVertical: 18 },
  h: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.4, color: colors.faint, marginBottom: 10 },
  list: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: '#C8D0DC', alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.success, borderColor: colors.success },
  boxPending: { backgroundColor: '#FFF6E8', borderColor: '#F79009' },
  boxCheck: { borderColor: '#F79009' },
  bang: { fontFamily: font.extrabold, fontSize: 13, color: '#B54708' },
  name: { fontFamily: font.semibold, fontSize: 14, lineHeight: 19, color: colors.text },
  sub: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 1 },
  add: { borderWidth: 1, borderColor: colors.primary, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  addOn: { backgroundColor: '#FFF6E8', borderColor: '#F79009' },
  addText: { fontFamily: font.bold, fontSize: 13, color: colors.primary },
  addTextOn: { color: '#B54708' },
  edge: { marginTop: 18, backgroundColor: '#FFFAEB', borderRadius: 10, padding: 14, gap: 4 },
  edgeHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  edgeTitle: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.2, color: '#B54708' },
  edgeIntro: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: '#344054', marginBottom: 10 },
  boxEdge: { borderColor: '#F79009', backgroundColor: '#fff' },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  tag: { fontFamily: font.bold, fontSize: 11, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, overflow: 'hidden' },
  tagRequired: { color: colors.primary, backgroundColor: colors.primarySoft },
  tagOptional: { color: '#B54708', backgroundColor: '#FEF0C7' },
  summary: { marginTop: 14, backgroundColor: colors.canvas, borderRadius: 10, padding: 14, gap: 4 },
  summaryTitle: { fontFamily: font.extrabold, fontSize: 15, color: colors.text },
  summaryText: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: '#344054' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 },
  cancel: { paddingHorizontal: 8, paddingVertical: 10 },
  cancelText: { fontFamily: font.semibold, fontSize: 14, color: colors.muted },
  muted: { fontFamily: font.medium, fontSize: 13, color: colors.muted, textAlign: 'center' },
  savingText: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  tick: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  savedTitle: { fontFamily: font.extrabold, fontSize: 17, color: colors.text },
  savedText: { fontFamily: font.semibold, fontSize: 15, lineHeight: 22, color: colors.text, textAlign: 'center', paddingHorizontal: 8 },
});
