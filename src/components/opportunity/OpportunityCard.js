/**
 * One tech job - the same clear card on the Goal tab and on In progress.
 *
 * FEELING: "I can see in one glance how close I am to this job, and keep it
 * with one tap."
 *
 * TECHNOLOGY
 *   - how close you are leads: a soft status pill (Ready to apply / One skill
 *     away / N skills to learn / Check requirements) + days left
 *   - title, employer and city; then only what you'd need to learn (skill
 *     pills + hours) - quiet type, hairlines, no rank numbers or clutter
 *   - Shortlist (Jobs tab): opens the ShortlistPanel INSIDE this card - every
 *     skill the job needs (ticked = you have it; "Add course" = you're short)
 *     -> Save -> In progress (owner spec 2026-12-05). Once saved, the card
 *     shows the job's TRACKER (lib/job-stage.js - the same status and
 *     Courses · CV · Apply · Result steps as on In progress) and the button
 *     reads "Open In progress".
 *   - variant "progress" (In progress tab): the same card with "Apply on the
 *     job site" and "Remove" instead of Shortlist; tapping it opens the
 *     job's ATS checklist (have / need / free course / upload certificate)
 *
 * WOW: shortlisting - the button fills ink-black, the bookmark pops with a
 * spring, a success haptic, and the label turns to "On your shortlist".
 *
 *   <OpportunityCard o={card} isNew />              Jobs tab / See all (isNew: red "New" dot)
 *   <OpportunityCard o={job} variant="progress" />  In progress tab
 */
import { useRef, useState } from 'react';
import { ActivityIndicator, Animated, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ask } from '../Ask';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { go } from '../../lib/nav';
import { useCv } from '../../lib/cv-context';
import { haptic } from '../ui';
import ShortlistPanel from './ShortlistPanel';
import { TRACK, jobStage } from '../../lib/job-stage';
import { shareJob } from '../../lib/share-job';
import { BlueFill } from '../brand';
import { colors, font, shadow } from '../../theme';

const DAY = 86400000;
// "Selling to customers" -> "selling to customers" (keeps IT, SQL, Excel...)
const lower = (s) => (/^[A-Z][a-z]/.test(s) && !/^(Excel|Word|Power|Google|Microsoft|Python|Java)/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const fmt = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const daysLeft = (o) => o.daysRemaining ?? Math.max(0, Math.ceil((new Date(`${o.closingDate}T23:59:59`).getTime() - Date.now()) / DAY));

/** Status colour per label - soft pill with a coloured dot. */
function tone(label) {
  if (label === 'Ready to apply') return { dot: colors.success, bg: colors.successSoft, text: '#067647' };
  if (label === 'One skill away') return { dot: colors.primary, bg: colors.primarySoft, text: colors.primary };
  if (label === 'Check requirements') return { dot: '#F79009', bg: '#FFF6E8', text: '#B54708' };
  if (label === 'Needs more time') return { dot: '#7A5AF8', bg: '#F4F3FF', text: '#5925DC' };
  return { dot: colors.muted, bg: colors.field, text: '#344054' };
}

export default function OpportunityCard({ o, variant = 'feed', isNew = false, recruiter = null }) {
  const { shortlist, unshortlistJob } = useCv();
  const entry = shortlist.find((j) => j.vacancyId === o.vacancyId);
  const saved = !!entry;
  // A job you're working on shows its tracker here too (same as In progress).
  const track = saved && entry.plan ? jobStage(entry.plan) : null;
  const [panel, setPanel] = useState(false); // the shortlist checklist, inside the card
  const [preselect, setPreselect] = useState([]); // edge course tapped on the card
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pop = useRef(new Animated.Value(1)).current; // bookmark scale (pops on shortlist)
  const t = tone(o.label);
  const days = daysLeft(o);
  const urgent = days <= 10;
  const learn = o.toLearn || [];
  const city = o.location?.city || (typeof o.location === 'string' ? o.location : '');

  /** Feed: Shortlist opens the checklist; once saved, go to In progress. */
  function shortlistTap() {
    haptic.tap();
    if (saved) return router.navigate('/progress');
    pop.setValue(0.4);
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 0 }).start();
    setPreselect([]);
    setPanel((p) => !p);
  }

  async function toggle() {
    setError('');
    setBusy(true);
    try {
      haptic.tap();
      await unshortlistJob(o.vacancyId);
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    ask('Remove from your shortlist?', 'Its unfinished skills will come off your countdown too.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: toggle },
    ]);
  }

  const open = () => {
    haptic.tap();
    // On In progress the card opens the job's ATS checklist (plan/[id].js)
    go(variant === 'progress' ? `/plan/${o.vacancyId}` : `/opportunity/${o.vacancyId}`);
  };

  return (
    <Pressable
      onPress={panel ? undefined : open}
      style={({ pressed }) => [styles.card, shadow.card, pressed && { transform: [{ scale: 0.985 }] }]}
      accessibilityRole="button"
      accessibilityLabel={`${isNew ? 'New. ' : ''}${o.title} at ${o.employer}, ${o.label}`}
    >
      {/* how close + time */}
      <View style={styles.status}>
        {isNew ? (
          <View style={styles.newTag}>
            <View style={styles.newDot} />
            <Text style={styles.newText}>New</Text>
          </View>
        ) : null}
        <View style={[styles.pill, { backgroundColor: t.bg }]}>
          <View style={[styles.dot, { backgroundColor: t.dot }]} />
          <Text style={[styles.pillText, { color: t.text }]}>{o.label}</Text>
        </View>
        <Text style={[styles.days, urgent && { color: '#B54708' }]}>{`${days} ${days === 1 ? 'day' : 'days'} left`}</Text>
        {o.recruiter ? (
          <View style={styles.recTag}>
            <Ionicons name="briefcase" size={12} color={colors.primary} />
            <Text style={styles.recTagText}>Recruiter job</Text>
          </View>
        ) : null}
        {/* share to WhatsApp etc. - its own button, so it never opens the job (not for recruiter jobs: private) */}
        {o.recruiter ? null : <Pressable onPress={() => shareJob(o)} hitSlop={10} style={styles.share} accessibilityRole="button" accessibilityLabel={`Share ${o.title}`}>
          <Ionicons name="share-social-outline" size={18} color={colors.muted} />
        </Pressable>}
      </View>

      {/* the job */}
      <View style={styles.jobRow}>
        <View style={styles.logo}>
          <BlueFill />
          <Text style={styles.logoText}>{(o.employer || o.title || '?').trim().charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={2}>
            {o.title}
          </Text>
          <Text style={styles.employer} numberOfLines={1}>
            {[o.employer, city].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>

      {/* on your In progress: the tracker; otherwise only what you'd need to learn */}
      {track ? (
        <View style={styles.learn}>
          <View style={[styles.trackPill, { backgroundColor: track.bg }]}>
            <View style={[styles.dot, { backgroundColor: track.fg }]} />
            <Text style={[styles.pillText, { color: track.fg }]}>{track.label}</Text>
          </View>
          <View style={styles.track}>
            {TRACK.map((name, i) => {
              const done = i < track.step || track.stage === 'done';
              const now = i === track.step && track.stage !== 'done';
              return (
                <View key={name} style={styles.trackStep}>
                  <View style={[styles.trackBar, done && styles.trackDone, now && styles.trackNow]} />
                  <Text style={[styles.trackLabel, (done || now) && { color: colors.text }]}>{name}</Text>
                </View>
              );
            })}
          </View>
        </View>
      ) : (
        /* the promise: what you have, the gap, and that the way there is free */
        <View style={styles.gap}>
          {!o.basic && o.have != null && o.of && o.have <= o.of ? (
            <View style={styles.haveRow}>
              <Ionicons name="checkmark-circle" size={16} color={colors.success} />
              <Text style={styles.haveText}>{`You already have ${o.have} of the ${o.of} must-haves`}</Text>
            </View>
          ) : null}
          {!o.basic && o.have != null && o.of > 0 && o.of <= 12 && o.have <= o.of ? (
            <View style={styles.meter}>
              {Array.from({ length: o.of }, (_, i) => (
                <View key={i} style={[styles.meterSeg, i < o.have && styles.meterOn]} />
              ))}
            </View>
          ) : null}
          {/* why this job fits THIS person: the experience it builds on */}
          {o.uses?.length ? (
            <Text style={styles.uses} numberOfLines={2}>
              {'Builds on your '}
              <Text style={styles.usesStrong}>{o.uses.slice(0, 2).map(lower).join(' and ')}</Text>
            </Text>
          ) : null}
          {o.basic ? (
            // not matched yet (recruiter jobs): the honest reason, never "you can apply now"
            <Text style={styles.gapLine}>{o.summary || 'Open it to see what this job asks for.'}</Text>
          ) : o.label === 'Needs more time' ? (
            <Text style={styles.gapLine}>
              {'This takes more learning than the time before it closes. '}
              <Text style={styles.gapSkill}>Start now and be ready for the next job like it.</Text>
            </Text>
          ) : o.label === 'Check requirements' ? (
            <Text style={styles.gapLine}>This job has a requirement to check first. Open it to see.</Text>
          ) : learn.length ? (
            <Text style={styles.gapLine}>
              {'Add '}
              {learn.slice(0, 2).map((n, i) => (
                <Text key={n}>
                  <Text style={styles.gapSkill}>{n}</Text>
                  {i === 0 && learn.length >= 2 ? (learn.length > 2 ? ', ' : ' and ') : ''}
                </Text>
              ))}
              {learn.length > 2 ? ` and ${learn.length - 2} more` : ''}
              {' and your CV covers what this job asks for.'}
            </Text>
          ) : (
            <Text style={styles.gapLine}>
              {'Your CV already has what this job asks for. '}
              <Text style={styles.gapSkill}>You can apply now.</Text>
            </Text>
          )}
          {learn.length ? (
            <View style={styles.facts}>
              {o.free ? (
                <View style={[styles.fact, styles.factFree]}>
                  <Ionicons name="gift-outline" size={14} color="#067647" />
                  <Text style={[styles.factText, { color: '#067647' }]}>{learn.length === 1 ? 'Free course' : 'Free courses'}</Text>
                </View>
              ) : null}
              {(o.applyEffort || o.effort)?.expected ? (
                <View style={styles.fact}>
                  <Ionicons name="time-outline" size={14} color="#344054" />
                  <Text style={styles.factText}>{`About ${(o.applyEffort || o.effort).expected} hours to be ready to apply`}</Text>
                </View>
              ) : null}
              <View style={styles.fact}>
                <Ionicons name="calendar-outline" size={14} color="#344054" />
                <Text style={styles.factText}>{`Closes ${fmt(o.closingDate)}`}</Text>
              </View>
            </View>
          ) : null}
        </View>
      )}

      {/* optional courses for an edge - on every job; tap one to add it (opens Shortlist with it added) */}
      {!track && o.edge?.length ? (
        <View style={styles.edgeRow}>
          <View style={styles.edgeHead}>
            <Ionicons name="star" size={14} color="#B54708" />
            <Text style={styles.edgeLabel}>A little extra to stand out · tap to add</Text>
          </View>
          <View style={styles.edgeChips}>
            {o.edge.map((name) => (
              <Pressable
                key={name}
                onPress={() => {
                  haptic.tap();
                  if (saved) return router.navigate('/progress');
                  setPreselect([name]);
                  setPanel(true);
                }}
                style={({ pressed }) => [styles.edgeChip, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={`Add ${name}`}
              >
                <Ionicons name="add" size={14} color="#B54708" />
                <Text style={styles.edgeChipText}>{name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {/* recruiter jobs: tell the recruiter (consent asked first - RecruiterJobs.toggleInterest) */}
      {recruiter ? (
        <Pressable
          onPress={recruiter.onPress}
          disabled={recruiter.busy || recruiter.interested}
          style={({ pressed }) => [styles.interest, recruiter.interested && styles.interestOn, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
          accessibilityState={{ selected: !!recruiter.interested }}
        >
          {recruiter.busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name={recruiter.interested ? 'checkmark-circle' : 'hand-left-outline'} size={18} color={recruiter.interested ? '#067647' : colors.primary} />}
          <View style={{ flex: 1 }}>
            <Text style={[styles.interestTitle, recruiter.interested && { color: '#067647' }]}>{recruiter.interested ? 'Applied ✓' : "I'm interested"}</Text>
            <Text style={styles.interestSub}>{recruiter.interested ? 'The recruiter has your CV for this job.' : 'Let the recruiter see your CV for this job.'}</Text>
          </View>
        </Pressable>
      ) : null}

      {/* actions */}
      <View style={styles.actions}>
        {variant === 'progress' ? (
          <>
            {o.applyUrl ? (
              <Pressable
                onPress={() => {
                  haptic.tap();
                  Linking.openURL(o.applyUrl).catch(() => {});
                }}
                style={[styles.btn, styles.btnInk]}
                hitSlop={4}
              >
                <Text style={[styles.btnText, { color: '#fff' }]}>Apply on the job site</Text>
                <Ionicons name="open-outline" size={16} color="#fff" />
              </Pressable>
            ) : null}
            <Pressable onPress={remove} disabled={busy} style={styles.link} hitSlop={8}>
              {busy ? <ActivityIndicator size="small" color={colors.muted} /> : <Text style={styles.removeText}>Remove</Text>}
            </Pressable>
          </>
        ) : (
          <>
            <Pressable
              onPress={shortlistTap}
              disabled={busy}
              style={[styles.btn, styles.btnMain, (saved || panel) && styles.btnInk]}
              accessibilityRole="button"
              accessibilityState={{ selected: saved }}
              hitSlop={4}
            >
              {saved || panel ? null : <BlueFill />}
              {busy ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Animated.View style={{ transform: [{ scale: pop }] }}>
                  <Ionicons name={saved || panel ? 'bookmark' : 'bookmark-outline'} size={18} color="#fff" />
                </Animated.View>
              )}
              <Text style={[styles.btnText, { color: '#fff' }]}>{saved ? 'Open In progress' : 'Shortlist'}</Text>
            </Pressable>
            <Pressable onPress={open} style={styles.details} hitSlop={4} accessibilityRole="button">
              <Text style={styles.linkText}>Details</Text>
              <Ionicons name="arrow-forward" size={16} color={colors.primary} />
            </Pressable>
          </>
        )}
      </View>

      {panel ? <ShortlistPanel vacancyId={o.vacancyId} preselect={preselect} onClose={() => setPanel(false)} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border, gap: 10 },
  haveRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  haveText: { flex: 1, fontFamily: font.semibold, fontSize: 13, color: '#067647' },
  uses: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.muted },
  usesStrong: { fontFamily: font.semibold, color: colors.text },
  gapLine: { fontFamily: font.medium, fontSize: 15, lineHeight: 22, color: colors.text },
  gapSkill: { fontFamily: font.extrabold, color: colors.primary },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.field, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  factFree: { backgroundColor: colors.successSoft },
  factText: { fontFamily: font.semibold, fontSize: 12, color: '#344054' },
  card: { backgroundColor: colors.bg, borderRadius: 12, padding: 20 },
  jobRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 16 },
  logo: { width: 52, height: 52, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  logoText: { fontFamily: font.extrabold, fontSize: 18, color: '#fff' },
  meter: { flexDirection: 'row', gap: 4 },
  meterSeg: { flex: 1, height: 7, borderRadius: 4, backgroundColor: colors.border },
  meterOn: { backgroundColor: colors.success },
  btnMain: { flex: 1, justifyContent: 'center', overflow: 'hidden', borderWidth: 0, paddingVertical: 15 },
  details: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, backgroundColor: colors.primarySoft, paddingHorizontal: 18, paddingVertical: 15 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { fontFamily: font.bold, fontSize: 12 },
  edgeRow: { marginTop: 12, backgroundColor: '#FFFAEB', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 10, gap: 8 },
  edgeHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  edgeLabel: { fontFamily: font.bold, fontSize: 12, color: '#B54708' },
  edgeChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  edgeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#FEC84B',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  edgeChipText: { fontFamily: font.bold, fontSize: 13, color: '#B54708' },
  trackPill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  track: { flexDirection: 'row', gap: 6, marginTop: 12 },
  trackStep: { flex: 1, gap: 6 },
  trackBar: { height: 6, borderRadius: 3, backgroundColor: '#E3E8F2' },
  trackDone: { backgroundColor: colors.success },
  trackNow: { backgroundColor: colors.primary },
  trackLabel: { fontFamily: font.semibold, fontSize: 11, color: colors.faint },
  newTag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  newDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.error },
  share: { marginLeft: 10, width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  newText: { fontFamily: font.bold, fontSize: 12, color: colors.error },
  days: { fontFamily: font.semibold, fontSize: 13, color: colors.muted, marginLeft: 'auto' },
  title: { fontFamily: font.extrabold, fontSize: 16, lineHeight: 20, color: colors.text, letterSpacing: -0.3 },
  employer: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4 },
  learn: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border },
  learnLabel: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.4, color: colors.faint, marginBottom: 8 },
  skills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  skill: {
    maxWidth: '100%',
    fontFamily: font.semibold,
    fontSize: 13,
    color: colors.text,
    backgroundColor: colors.canvas,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  more: { fontFamily: font.semibold, fontSize: 13, color: colors.muted, paddingVertical: 6 },
  hours: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 10 },
  error: { fontFamily: font.medium, fontSize: 13, color: colors.error, marginTop: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 18 },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  btnInk: { backgroundColor: colors.text, borderColor: colors.text },
  btnText: { fontFamily: font.bold, fontSize: 14, color: colors.text },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingLeft: 10 },
  linkText: { fontFamily: font.bold, fontSize: 14, color: colors.primary },
  removeText: { fontFamily: font.semibold, fontSize: 14, color: colors.muted },
});

// recruiter jobs: the tag and the "I'm interested" row
Object.assign(styles, StyleSheet.create({
  recTag: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primarySoft, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, marginLeft: 'auto' },
  recTagText: { fontFamily: font.bold, fontSize: 12, color: colors.primary },
  interest: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.primarySoft },
  interestOn: { backgroundColor: colors.successSoft, borderColor: '#B7E4C7' },
  interestTitle: { fontFamily: font.bold, fontSize: 14, color: colors.primary },
  interestSub: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 1 },
}));

// shared with RecruiterJobs, so jobs from recruiters look exactly like "Jobs for you"
export const cardStyles = styles;
