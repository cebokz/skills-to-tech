/**
 * "Your next move." - the job feed at the top of the Goal tab.
 *
 * FEELING: "there are real tech jobs I'm close to - and the closest are
 * right here." Hope with proof, not a wall of jobs I can't get.
 *
 * TECHNOLOGY
 *   - live scraped SA tech vacancies, matched against the CV baseline and
 *     ranked server-side by the LEAST extra learning (rank.js): Ready to
 *     apply -> One skill away -> N skills to learn
 *   - no gate: the ranking starts by itself right after a CV is read
 *     (engine/pipeline.js) with a default 5 h/week of learning. There is NO
 *     learning-time setting in the app (owner 2026-12-05: pointless and
 *     confusing)
 *   - a summary line counts how close you are (ready / one skill away)
 *
 * New jobs (owner 2026-12-05): a red-dot line "N new jobs" at the top and a
 * "New" dot on each new card, until the user leaves the tab (lib/job-alerts.js).
 * No CV: the shared NoCv layout (components/NoCv.js) with this page's words and
 * how jobs are ordered (the order mirrors server/opportunity/rank.js).
 *
 * Rule (owner 2026-12-05): if there are jobs, they ALWAYS show as cards -
 * the no-CV instructions are only for someone with no CV (the app's
 * own CV state and the server must both say so).
 *
 * States: no CV -> NoCv · searching (live steps) · failed ·
 * no realistic matches (honest) · ranked cards (first 10) + "See all".
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { go } from '../../lib/nav';
import { busy, useOpportunities } from '../../lib/opportunities';
import { useCv } from '../../lib/cv-context';
import { useJobAlerts } from '../../lib/job-alerts';
import { Button, Message, haptic } from '../ui';
import { FadeInUp, Pulse, Sheen } from '../motion';
import OpportunityCard from './OpportunityCard';
import NoCv from '../NoCv';
import { colors, font } from '../../theme';

const HOURS = [2, 5, 10, 15, 20];

const SHOW = 10;

/** The server's matching steps, in order (server/opportunity/generate.js). */
const STEPS = [
  'reading your baseline',
  'finding where your experience fits in tech',
  'checking live vacancies',
  'comparing you with each vacancy',
  'ranking by the least extra learning',
];

/** A job card made of soft shapes, with light sweeping across it. */
function GhostCard({ delay }) {
  const [w, setW] = useState(340);
  return (
    <FadeInUp delay={delay}>
      <View style={styles.ghost} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        <View style={styles.ghostTop}>
          <View style={[styles.g, { width: 104, height: 22, borderRadius: 11 }]} />
          <View style={[styles.g, { width: 64, height: 10 }]} />
        </View>
        <View style={[styles.g, { width: '78%', height: 16, marginTop: 18 }]} />
        <View style={[styles.g, { width: '46%', height: 11, marginTop: 10 }]} />
        <View style={styles.ghostLine} />
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <View style={[styles.g, { width: 72, height: 24, borderRadius: 12 }]} />
          <View style={[styles.g, { width: 96, height: 24, borderRadius: 12 }]} />
        </View>
        <Sheen width={w} every={1600} delay={300 + delay} />
      </View>
    </FadeInUp>
  );
}

/**
 * Matching in progress. Feeling: "it's working on MY list, and it's nearly
 * there" - a real progress bar driven by the server's steps, the current
 * step in words, and ghost cards where the jobs will land.
 */
/** Jobs page extra for the shared no-CV card: how jobs will be ordered. */
function JobOrder() {
  const order = ['Tech jobs we found where you are a High match', 'Then jobs where you learn the least', 'Only jobs you have time to get ready for'];
  return (
    <View style={styles.howList}>
      <Text style={styles.noteTitle}>Best jobs first</Text>
      {order.map((t) => (
        <View key={t} style={styles.howRow}>
          <Ionicons name="checkmark-circle" size={20} color={colors.success} />
          <Text style={styles.howItem}>{t}</Text>
        </View>
      ))}
      <Text style={styles.howNote}>High match: your CV already has what the job asks for.</Text>
    </View>
  );
}

function Matching({ step, checked, total }) {
  const i = Math.max(0, STEPS.indexOf(step));
  const bar = useRef(new Animated.Value(0)).current;
  // while comparing: the bar moves with each job checked, inside that step's share
  const within = total && i === STEPS.indexOf('comparing you with each vacancy') ? Math.min(1, (checked || 0) / total) : 0;
  useEffect(() => {
    Animated.timing(bar, { toValue: (i + 1 + within) / (STEPS.length + 1), duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [i, within, bar]);
  return (
    <View>
      <View style={styles.matchHead}>
        <View style={styles.matchDot}>
          <Pulse color={colors.primary} size={10} />
          <View style={styles.matchDotInner} />
        </View>
        <Text style={styles.matchTitle}>Matching you to live tech jobs</Text>
      </View>
      <Text style={styles.matchStep}>
        {step ? `${step[0].toUpperCase()}${step.slice(1)}${within && checked ? ` (${checked} of ${total})` : ''}...` : 'Getting started...'}
      </Text>
      <View style={styles.matchTrack}>
        <Animated.View style={[styles.matchFill, { transform: [{ scaleX: bar }] }]} />
      </View>
      <View style={{ gap: 12, marginTop: 20 }}>
        {[0, 1, 2].map((n) => (
          <GhostCard key={n} delay={n * 120} />
        ))}
      </View>
    </View>
  );
}

/**
 * The hero: how close you are, at a glance. A deep ink card with the number
 * of matched jobs counting up, a bar split into Ready / One skill away /
 * More (each segment grows in turn), and your learning pace.
 * Wow: count-up + growing segments + a light sweep across the card.
 */
function Hero({ items }) {
  const ready = items.filter((i) => i.label === 'Ready to apply').length;
  const one = items.filter((i) => i.label === 'One skill away').length;
  const more = items.length - ready - one;
  const [n, setN] = useState(0);
  const [w, setW] = useState(340);
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const v = new Animated.Value(0);
    const id = v.addListener(({ value }) => setN(Math.round(value)));
    Animated.timing(v, { toValue: items.length, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    Animated.timing(grow, { toValue: 1, duration: 1000, delay: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(
      ({ finished }) => finished && haptic.tap(),
    );
    return () => v.removeListener(id);
  }, [items.length, grow]);
  const parts = [
    [ready, '#32D583', 'Ready to apply'],
    [one, colors.accentOnDark, 'One skill away'],
    [more, 'rgba(255,255,255,0.28)', 'More to learn'],
  ].filter(([c]) => c > 0);
  return (
    <View style={styles.hero} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <Text style={styles.heroBig}>{n}</Text>
      <Text style={styles.heroLabel}>{`live tech ${items.length === 1 ? 'job' : 'jobs'} matched to your CV`}</Text>
      <View style={styles.heroBar}>
        {parts.map(([c, color]) => (
          <View key={color} style={{ flex: c }}>
            <Animated.View style={[styles.heroSeg, { backgroundColor: color, transform: [{ scaleX: grow }] }]} />
          </View>
        ))}
      </View>
      <View style={styles.heroLegend}>
        {parts.map(([c, color, label]) => (
          <View key={label} style={styles.heroItem}>
            <View style={[styles.sumDot, { backgroundColor: color }]} />
            <Text style={styles.heroItemText}>{`${c} ${label.toLowerCase()}`}</Text>
          </View>
        ))}
      </View>
      <Sheen width={w} every={5200} delay={1400} />
    </View>
  );
}

/**
 * "Study more, reach more": jobs that need more time at today's pace but fit
 * at a higher one (server feed.unlock). One tap changes the weekly hours and
 * the list is re-ranked. Honest: the same hours, just more of them per week.
 */
function Unlock({ o }) {
  const [saving, setSaving] = useState(false);
  const now = o.feed?.studyHoursPerWeek || 5;
  const pace = Object.keys(o.feed?.unlock || {})
    .map(Number)
    .sort((a, b) => a - b)[0];
  if (!pace) return null;
  const n = o.feed.unlock[pace];
  const pick = async () => {
    haptic.tap();
    setSaving(true);
    try {
      await o.savePrefs({ studyHoursPerWeek: pace, hasComputer: o.prefs?.hasComputer ?? null });
    } finally {
      setSaving(false);
    }
  };
  return (
    <View style={styles.unlock}>
      <View style={styles.unlockRow}>
        <Ionicons name="lock-open-outline" size={20} color={colors.primary} />
        <Text style={styles.unlockTitle}>{`${n} more ${n === 1 ? 'job' : 'jobs'} within reach`}</Text>
      </View>
      <Text style={styles.unlockText}>
        {`You plan ${now} hours of study a week. At ${pace} hours a week you could be ready for ${n === 1 ? 'this job' : `${n} of your "Needs more time" jobs`} before ${n === 1 ? 'it closes' : 'they close'}.`}
      </Text>
      <Button title={`I can do ${pace} hours a week`} variant="secondary" loading={saving} onPress={pick} />
    </View>
  );
}

export default function NextMove() {
  const o = useOpportunities();
  const { baseline } = useCv();
  const items = o.feed?.items || [];
  const noCv = baseline === null && !o.hasBaseline;
  const { fresh, report } = useJobAlerts();
  useEffect(() => {
    if (!o.loading) report(o.feed);
  }, [o.loading, o.feed, report]);
  const newCount = items.filter((it) => fresh.has(it.vacancyId)).length;

  let body;
  // Jobs found -> always the cards, whatever else is going on.
  if (items.length)
    body = (
      <View style={{ gap: 12 }}>
        <Hero items={items} />
        <Unlock o={o} />
        {newCount ? (
          <View style={styles.newRow}>
            <View style={styles.newDot} />
            <Text style={styles.newText}>{newCount === 1 ? '1 new job' : `${newCount} new jobs`}</Text>
          </View>
        ) : null}
        <Text style={styles.closest}>Tech jobs we found where you are a High match come first.</Text>
        {busy(o.job) ? (
          <Text style={styles.updating}>
            {o.feed?.partial || o.job?.total
              ? `Finding more jobs for you... ${o.job?.checked || o.feed?.checked || 0} of ${o.job?.total || o.feed?.total} checked`
              : 'Updating with the latest jobs...'}
          </Text>
        ) : null}
        {items.slice(0, SHOW).map((it, i) => (
          <FadeInUp key={it.vacancyId} delay={Math.min(i, 5) * 80}>
            <OpportunityCard o={it} isNew={fresh.has(it.vacancyId)} />
          </FadeInUp>
        ))}
        {items.length > SHOW ? <Button title={`See all ${items.length} jobs`} variant="secondary" onPress={() => go('/opportunities')} /> : null}
      </View>
    );
  else if (o.loading)
    body = (
      <View style={{ gap: 12 }}>
        <GhostCard delay={0} />
        <GhostCard delay={120} />
      </View>
    );
  else if ((busy(o.job) || !o.feed) && o.job?.state !== 'failed') body = <Matching step={o.job?.step} checked={o.job?.checked} total={o.job?.total} />;
  else if (o.job?.state === 'failed')
    body = (
      <View>
        <Message error={o.job.error} />
        <Button title="Try again" onPress={o.refresh} />
      </View>
    );
  else
    body = (
      <View style={styles.note}>
        <Text style={styles.noteTitle}>No realistic matches right now</Text>
        <Text style={styles.noteText}>
          {`We checked ${o.feed?.considered?.active ?? 0} live tech vacancies that close in 14+ days. None are within reach yet without a qualification or more time than is left. New jobs are added daily - we'll keep looking.`}
        </Text>
        <Pressable onPress={o.refresh} hitSlop={8}>
          <Text style={styles.link}>Check again</Text>
        </Pressable>
      </View>
    );
  // No CV: the same layout as Baseline and In progress, with this page's words.
  if (noCv && !items.length && !o.loading)
    return (
      <NoCv step={2} eyebrow="JOBS" title="Jobs for you" line="Tech jobs that match your skills will show here.">
        <JobOrder />
      </NoCv>
    );

  return (
    <View>
      <FadeInUp>
        <Text style={styles.eyebrow}>JOBS</Text>
        <Text style={styles.h1}>Jobs for you</Text>
      </FadeInUp>
      <FadeInUp delay={120}>
        <Message error={o.error} />
        {body}
      </FadeInUp>
    </View>
  );
}

const styles = StyleSheet.create({
  eyebrow: { fontFamily: font.bold, fontSize: 12, letterSpacing: 1.6, color: colors.accent, marginTop: 12 },
  unlock: { backgroundColor: colors.primarySoft, borderRadius: 20, padding: 18, gap: 10 },
  unlockRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  unlockTitle: { fontFamily: font.extrabold, fontSize: 17, color: colors.text },
  unlockText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.text },
  h1: { fontFamily: font.extrabold, fontSize: 34, lineHeight: 40, color: colors.text, letterSpacing: -1, marginTop: 8, marginBottom: 20 },
  sub: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.muted, marginTop: 6 },
  hero: { backgroundColor: '#0B0F1E', borderRadius: 24, padding: 22, overflow: 'hidden', marginTop: 4 },
  heroBig: { fontFamily: font.extrabold, fontSize: 52, lineHeight: 56, color: '#fff', letterSpacing: -2 },
  heroLabel: { fontFamily: font.medium, fontSize: 15, color: 'rgba(255,255,255,0.72)', marginTop: 2 },
  heroBar: { flexDirection: 'row', gap: 4, height: 10, marginTop: 18 },
  heroSeg: { flex: 1, borderRadius: 5, transformOrigin: 'left' },
  heroLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 12 },
  heroItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroItemText: { fontFamily: font.semibold, fontSize: 13, color: 'rgba(255,255,255,0.88)' },
  heroPace: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.16)',
  },
  heroPaceText: { flex: 1, fontFamily: font.medium, fontSize: 13, color: 'rgba(255,255,255,0.7)' },
  heroPaceLink: { fontFamily: font.bold, fontSize: 13, color: colors.accentOnDark },
  closest: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 10, marginBottom: 2 },
  pace: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, marginBottom: 20 },
  paceText: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  paceLink: { fontFamily: font.bold, fontSize: 13, color: colors.primary, marginLeft: -5 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 4 },
  sumItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sumDot: { width: 8, height: 8, borderRadius: 4 },
  sumText: { fontFamily: font.semibold, fontSize: 13, color: colors.text },
  prefs: { backgroundColor: colors.bg, borderRadius: 22, padding: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  q: { fontFamily: font.bold, fontSize: 15, color: colors.text, marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  chipOn: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { fontFamily: font.semibold, fontSize: 14, color: '#344054' },
  chipTextOn: { color: '#fff' },
  ghost: { backgroundColor: colors.bg, borderRadius: 22, padding: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  ghostTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ghostLine: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 16 },
  g: { backgroundColor: '#EEF1F6', borderRadius: 6 },
  matchHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  matchDot: { width: 10, height: 10, alignItems: 'center', justifyContent: 'center' },
  matchDotInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary },
  matchTitle: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  matchStep: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 6, marginLeft: 20 },
  matchTrack: { height: 4, borderRadius: 2, backgroundColor: '#E6EBF3', overflow: 'hidden', marginTop: 14 },
  matchFill: { height: 4, width: '100%', borderRadius: 2, backgroundColor: colors.primary, transformOrigin: 'left' },
  note: { gap: 12, backgroundColor: colors.bg, borderRadius: 22, padding: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  noteTitle: { fontFamily: font.extrabold, fontSize: 17, color: colors.text },
  noteText: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.muted },
  howText: { fontFamily: font.regular, fontSize: 16, lineHeight: 23, color: colors.muted },
  howList: { gap: 10 },
  howNote: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted },
  howRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  howNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  howNumText: { fontFamily: font.bold, fontSize: 14, color: colors.primary },
  howItem: { flex: 1, fontFamily: font.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  newRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  newDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.error },
  newText: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  link: { fontFamily: font.semibold, fontSize: 14, color: colors.primary, textAlign: 'center', paddingVertical: 4 },
  updating: { fontFamily: font.medium, fontSize: 13, color: colors.primary },
});
