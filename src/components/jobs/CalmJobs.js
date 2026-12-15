/**
 * The calm Jobs tab - PREVIEW builds only (lib/preview.js), owner 2026-12-13:
 * "overwhelming... not clear what happens next... simple enough for my grandmother".
 *
 * FEELING: "I know exactly what to do next, and I can feel myself getting closer."
 *
 * DESIGN (one thing at a time):
 *   - One pane of glass per job (components/glass), the closest first. The pane is the handle; only the
 *     closest one has a button. The line of light = must-haves they already have, of those asked for.
 *     No dashboard on top (owner 2026-12-14: "the top is just confusing").
 *   - Each card: title, employer, closing date, then ONE thing in plain words - what to learn, or
 *     where you stand ("You can apply now"). Six jobs, then "See all". Recruiter jobs are in the SAME list.
 *   - Every job opens as a 3-step path (app/(app)/path/[id].js): what you have -> learn ->
 *     apply (or tell the recruiter). Depth is one tap away, never all at once.
 *   - Every job shows its closing date and recommended courses; tapping a course opens it as a
 *     hologram (CourseHolo) to add to the learning path, or not (owner 2026-12-14).
 *   - New since your last visit (lib/job-alerts): a red "New" dot, and those rows come first.
 * WOW: the cards rise in one after another, and a course opens as a hologram.
 *
 * TECHNOLOGY: the same engine as before - useOpportunities (ranked by least extra learning),
 * recruiter jobs matched by the same matcher (RecruiterJobs.loadRecruiterJobs), useCv().shortlist.
 * No CV / still searching / failed: the existing NextMove handles those states unchanged.
 */
import { useCallback, useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../lib/auth-context';
import { useCv } from '../../lib/cv-context';
import { useJobAlerts } from '../../lib/job-alerts';
import { busy, useOpportunities } from '../../lib/opportunities';
import NextMove from '../opportunity/NextMove';
import { loadRecruiterJobs, markRejectionSeen } from '../opportunity/RecruiterJobs';
import { FadeInUp } from '../motion';
import { haptic } from '../ui';
import { ask } from '../Ask';
import { Glass } from '../glass';
import { planOf, planWords } from './chance';
import Odds from './Odds';
import { shareJob } from '../../lib/share-job';
import { BlueFill } from '../brand';
import { colors, font, radius } from '../../theme';
import CourseHolo, { coursesOf, onPathNames } from './CourseHolo';

/** "Closes 24 Dec · 10 days left" */
const closes = (o) => {
  if (!o.closingDate) return '';
  const date = new Date(`${String(o.closingDate).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const d = o.daysRemaining;
  return `Closes ${date}${d == null ? '' : d === 0 ? ' · today' : d === 1 ? ' · 1 day left' : ` · ${d} days left`}`;
};
const SHOW = 6; // jobs before "See all"
const who = (o) => (o.recruiter ? 'From a recruiter' : o.employer || '');
/** Courses on a row only when they're needed; extras for a job you're ready for wait on its own page. */
const showsCourses = (x) => x.st.key !== 'applied' && ['learn', 'unlock'].includes(coursesOf(x.o).kind) && coursesOf(x.o).names.length > 0;

/** Where this person stands with a job, in plain words. */
export function standing(o, saved) {
  if (o.recruiter && o.interested) return { key: 'applied', text: 'Applied ✓', tone: colors.success };
  // one certificate turns it into a match: our best pool - lead with it, never "not a match"
  if (o.basic && o.unlock?.length) return { key: 'unlock', text: o.unlock.length === 1 ? '1 course to a match' : `${o.unlock.length} courses to a match`, tone: colors.primary };
  if (o.basic) return { key: 'nomatch', text: 'Not a match yet', tone: colors.faint };
  if (saved) return { key: 'plan', text: 'In your plan', tone: colors.primary };
  // something to confirm or a certificate to get (not a course) - never "ready"
  if (o.label === 'Check requirements') return { key: 'check', text: 'Check requirements', tone: '#B54708' };
  if (o.label === 'Needs more time') return { key: 'learn', text: 'Needs more time', tone: '#5925DC' };
  const n = (o.toLearn || []).length;
  if (!n) return { key: 'ready', text: 'Ready to apply', tone: colors.success };
  return { key: 'learn', text: n === 1 ? '1 course away' : `${n} courses away`, tone: colors.primary };
}
const order = { ready: 0, learn: 1, unlock: 2, check: 3, plan: 4, applied: 5, nomatch: 6 };
const hoursOf = (o) => (o.applyEffort || o.effort)?.expected || 0;

/** The one line under a job, in words anyone understands. */
function plain(x) {
  if (showsCourses(x)) return x.st.key === 'unlock' ? 'Get this and you’re in the running' : 'What to learn for this job';
  if (x.st.key === 'ready') return 'You can apply now';
  if (x.st.key === 'check') return 'A few things to check first';
  return x.st.text;
}

/** Last known recruiter jobs, so the page opens whole instead of reshuffling when they arrive. */
const last = { uid: null, jobs: [] };

export default function CalmJobs() {
  const o = useOpportunities();
  const { user } = useAuth();
  const { shortlist, chasing } = useCv();
  const { fresh, reportRecruiter } = useJobAlerts();
  const [rjobs, setRjobs] = useState(() => (user && last.uid === user.uid ? last.jobs : []));
  const [rejected, setRejected] = useState([]); // recruiter said no: told once, then gone
  const [course, setCourse] = useState(null); // the open hologram: { o, name, kind, on }
  const [touched, setTouched] = useState(() => new Set()); // added to just now: keep their place until you leave the tab
  const [showAll, setShowAll] = useState(false); // "See all" opens in place, in the same calm rows

  useFocusEffect(
    useCallback(() => {
      if (!user) return undefined;
      let on = true;
      loadRecruiterJobs(user)
        .then((r) => {
          if (!on) return;
          reportRecruiter(r.jobs);
          setRejected((r.jobs || []).filter((j) => j.rejected));
          last.uid = user.uid;
          last.jobs = (r.jobs || []).filter((j) => j.opportunity && !j.rejected).map((j) => ({ ...j.opportunity, recruiterJobId: j.id, interested: j.interested }));
          setRjobs(last.jobs);
        })
        .catch(() => {});
      return () => {
        on = false;
        setTouched(new Set());
      };
    }, [user, reportRecruiter]),
  );

  const saved = useMemo(() => new Set((shortlist || []).map((j) => j.vacancyId)), [shortlist]);
  const all = useMemo(() => {
    const items = [...(o.feed?.items || []), ...rjobs];
    return items
      .map((x) => {
        const st = standing(x, saved.has(x.vacancyId));
        return { o: x, st, at: order[touched.has(x.vacancyId) ? standing(x, false).key : st.key] };
      })
      .sort((a, b) => a.at - b.at || (a.o.toLearn?.length || 0) - (b.o.toLearn?.length || 0) || hoursOf(a.o) - hoursOf(b.o));
  }, [o.feed, rjobs, saved, touched]);

  const gotIt = (j) => {
    haptic.tap();
    setRejected((list) => list.filter((x) => x.id !== j.id));
    markRejectionSeen(user, j).catch(() => {});
  };
  // "Unfortunately...": kind, honest, once - then the job is gone
  const notices = rejected.map((j) => (
    <View key={j.id} style={styles.sorry}>
      <View style={styles.sorryTop}>
        <Ionicons name="heart-outline" size={20} color={colors.primary} />
        <Text style={styles.sorryTitle}>{`Unfortunately, not this time`}</Text>
      </View>
      <Text style={styles.sorryJob}>{j.title}</Text>
      <Text style={styles.sorryText}>
        {'The recruiter has decided not to take your application further for this job. That’s not the end: your courses still count, and new jobs come in every day. Keep going.'}
      </Text>
      <Pressable onPress={() => gotIt(j)} style={styles.sorryBtn} accessibilityRole="button">
        <Text style={styles.sorryBtnText}>OK, got it</Text>
      </Pressable>
    </View>
  ));

  // no CV, still searching, failed, nothing found: the existing screen already explains these well
  const items = o.feed?.items || [];
  if (o.loading || !o.hasBaseline || (!items.length && !rjobs.length) || (busy(o.job) && !items.length))
    return (
      <View>
        {notices}
        <NextMove />
      </View>
    );

  // the closest job you can still act on
  const hero = all.find((x) => !['nomatch', 'applied'].includes(x.st.key)) || all[0];
  const isNew = (x) => fresh.has(x.o.vacancyId);
  const isClosest = (x) => x === hero && !['nomatch', 'applied'].includes(x.st.key);
  // new ones first (the order is otherwise kept), so the dot on the tab always leads somewhere you can see
  const cards = [hero, ...all.filter((x) => x !== hero).sort((a, b) => isNew(b) - isNew(a))];
  const openPath = (x, focus) => {
    haptic.tap();
    router.push({ pathname: '/path/[id]', params: { id: x.o.vacancyId, ...(x.o.recruiterJobId ? { rj: x.o.recruiterJobId } : {}), ...(focus ? { focus } : {}) } });
  };
  const plans = all.map((x) => planOf(x.o));
  const readyN = all.filter((x, k) => plans[k].ready && x.st.key !== 'applied' && x.st.key !== 'nomatch').length;
  const nearN = all.filter((x, k) => !plans[k].ready && plans[k].steps.length > 0 && plans[k].steps.length <= 2).length;
  // the whole job: the advert, what you have and what it asks for
  const openJob = (x) => {
    haptic.tap();
    if (x.o.recruiterJobId) router.push({ pathname: '/recruiter-job/[id]', params: { id: x.o.recruiterJobId } });
    else router.push({ pathname: '/job-spec/[id]', params: { id: x.o.vacancyId } });
  };
  // Apply now goes straight to the job site (owner 2026-12-15); a recruiter job has none, so it opens its apply step
  const apply = (x) => {
    haptic.tap();
    if (x.o.applyUrl && !x.o.recruiterJobId) Linking.openURL(x.o.applyUrl).catch(() => openPath(x, 'apply'));
    else openPath(x, 'apply');
  };
  // One button: Apply for this job (owner 2026-12-15: "remove Start my plan... have Apply for this job").
  // The rule: with gaps still open, say so plainly - which skills your CV doesn't show, that the
  // interview odds are low - and let them choose. Yes = off they go; or close the gaps first.
  const tryApply = (x, p) => {
    if (p.ready) return apply(x);
    haptic.tap();
    const gaps = [...(x.o.toLearn || []), ...(x.o.certs || [])];
    const named = gaps.length > 3 ? `${gaps.slice(0, 3).join(', ')} and ${gaps.length - 3} more` : gaps.length > 1 ? `${gaps.slice(0, -1).join(', ')} and ${gaps.at(-1)}` : gaps[0];
    ask(
      'Apply before your courses are done?',
      `${named ? `Your CV doesn't show ${named} yet` : "You haven't finished your courses yet"}, so your chances of an interview are low${p.now?.word ? ` (${p.now.word.toLowerCase()})` : ''}. Finish closing the gaps first and your CV gets past the ATS - or apply now anyway.`,
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Yes, apply anyway', onPress: () => apply(x) },
        { text: 'Close the gaps first', onPress: () => openPath(x, 'learn') },
      ],
    );
  };
  const pick = (x) => (name) => setCourse({ o: x.o, name, kind: coursesOf(x.o).kind, on: onPathNames(x.o, shortlist, chasing).has(name.toLowerCase()) });

  return (
    <View>
      {notices}
      {/* the quick answer: where you can apply today, and what's close */}
      <Text style={styles.summary}>
        {readyN ? <Text style={styles.summaryStrong}>{`You can apply for ${readyN} ${readyN === 1 ? 'job' : 'jobs'} today.`}</Text> : <Text style={styles.summaryStrong}>No job is a sure thing yet.</Text>}
        {nearN ? ` ${nearN} more ${nearN === 1 ? 'is' : 'are'} 1 or 2 free courses away.` : ''}
      </Text>
      {/* one pane of glass per job, the closest first. The pane itself is the handle: touch it and it opens */}
      <View style={styles.list}>
        {(showAll ? cards : cards.slice(0, SHOW)).map((x, i) => {
          const top = isClosest(x);
          const p = planOf(x.o);
          const path = onPathNames(x.o, shortlist, chasing);
          const soon = x.o.daysRemaining != null && x.o.daysRemaining <= 7;
          return (
            <FadeInUp key={x.o.vacancyId} delay={Math.min(i, 5) * 70}>
              <Pressable
                onPress={() => openJob(x)}
                style={({ pressed }) => [pressed && { opacity: 0.75 }]}
                accessibilityRole="button"
                accessibilityLabel={`${isNew(x) ? 'New. ' : ''}${x.o.title}, ${who(x.o)}. ${closes(x.o)}. ${p.now ? `${p.now.word} now${p.after && p.after !== p.now ? `, ${p.after.word.toLowerCase()} after ${planWords(p)}` : ''}.` : plain(x)}`}
              >
                <Glass style={styles.pane}>
                  {top || isNew(x) ? (
                    <View style={styles.tags}>
                      {top ? <Text style={styles.closest}>{p.ready ? 'Your best chance' : 'Closest to you'}</Text> : null}
                      {isNew(x) ? (
                        <View style={styles.new}>
                          <View style={styles.newDot} />
                          <Text style={styles.newText}>New</Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                  <View style={styles.rowTop}>
                    <Text style={[styles.rowTitle, top && styles.titleTop]}>{x.o.title}</Text>
                    {/* share: WhatsApp, SMS... - the link opens the job in the app, or the store (lib/share-job) */}
                    <Pressable
                      onPress={() => (haptic.tap(), shareJob(x.o))}
                      hitSlop={6}
                      style={({ pressed }) => [styles.jobBtn, pressed && { opacity: 0.6 }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Share ${x.o.title}`}
                    >
                      <Ionicons name="share-social-outline" size={15} color={colors.text} />
                    </Pressable>
                    <View style={styles.jobBtn} accessibilityElementsHidden importantForAccessibility="no">
                      <Ionicons name="chevron-forward" size={16} color={colors.text} />
                    </View>
                  </View>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {who(x.o)}
                    {x.o.daysRemaining != null ? <Text style={soon && styles.soon}>{`  ·  ${x.o.daysRemaining === 0 ? 'closes today' : x.o.daysRemaining === 1 ? '1 day left' : `${x.o.daysRemaining} days left`}`}</Text> : null}
                  </Text>

                  {/* the odds, as a picture: now -> after. Real must-have counts only (chance.js) */}
                  {p.now ? (
                    <View style={styles.odds}>
                      <Odds label="Your odds" c={p.now} />
                      {p.after && p.after !== p.now ? (
                        <>
                          <Ionicons name="arrow-forward" size={16} color={colors.faint} style={{ marginTop: 20 }} />
                          <Odds label="Can become" c={p.after} />
                        </>
                      ) : (
                        <View style={styles.readyTag}>
                          <Ionicons name="checkmark-circle" size={17} color={colors.primary} />
                          <Text style={styles.readyText}>{x.st.key === 'applied' ? 'Applied' : p.checks ? 'Check 1 thing' : 'Ready'}</Text>
                        </View>
                      )}
                    </View>
                  ) : (
                    <Text style={styles.stand}>{plain(x)}</Text>
                  )}

                  {/* what to add: one tap each (a course opens as a hologram) */}
                  {!p.ready && p.steps.length ? (
                    <View style={styles.add}>
                      <Text style={styles.addLabel}>What gets you there</Text>
                      {p.steps.slice(0, 4).map((t) => {
                        const added = t.kind === 'course' && path.has(t.name.toLowerCase());
                        return (
                          <Pressable
                            key={t.name}
                            onPress={() => (t.kind === 'course' ? pick(x)(t.name) : openPath(x, 'learn'))}
                            style={({ pressed }) => [styles.step, pressed && { opacity: 0.6 }]}
                            accessibilityRole="button"
                            accessibilityLabel={`${t.kind === 'cert' ? 'Certificate' : 'Free course'}: ${t.name}. ${added ? 'In your stack.' : 'Not in your stack yet.'} Open to see what it is about.`}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={styles.stepName}>{t.name}</Text>
                              <View style={styles.stepState}>
                                {added ? <Ionicons name="checkmark" size={13} color={colors.muted} /> : null}
                                <Text style={styles.stepSub}>{added ? 'In your stack' : t.kind === 'cert' ? 'Certificate' : 'Free course'}</Text>
                              </View>
                            </View>
                            <View style={styles.see}>
                              <Ionicons name="chevron-forward" size={16} color="#fff" />
                            </View>
                          </Pressable>
                        );
                      })}
                      {p.steps.length > 4 ? (
                        <Pressable onPress={() => openPath(x, 'learn')} style={styles.step} accessibilityRole="button">
                          <Text style={styles.stepSub}>{p.steps.length === 5 ? '1 more' : `${p.steps.length - 4} more`}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}

                  {/* the call, on the first card only: Apply for this job - with a plain warning if gaps are still open */}
                  {top && x.st.key !== 'applied' ? (
                    <Pressable onPress={() => tryApply(x, p)} style={({ pressed }) => [styles.go, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`Apply for ${x.o.title}`}>
                      <BlueFill />
                      <Text style={styles.goText}>Apply for this job</Text>
                      <Ionicons name="arrow-forward" size={17} color="#fff" />
                    </Pressable>
                  ) : null}
                </Glass>
              </Pressable>
            </FadeInUp>
          );
        })}
      </View>
      {cards.length > SHOW ? (
        <Pressable onPress={() => (haptic.select(), setShowAll(!showAll))} style={styles.seeAll} accessibilityRole="button">
          <Text style={styles.seeAllText}>{showAll ? 'Show fewer' : `See all ${all.length} jobs`}</Text>
        </Pressable>
      ) : null}
      {course ? (
        <CourseHolo
          key={`${course.o.vacancyId}-${course.name}`}
          job={course.o}
          name={course.name}
          kind={course.kind}
          on={course.on}
          onClose={() => setCourse(null)}
          onAdded={() => setTouched((t) => new Set([...t, course.o.vacancyId]))}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sorry: { backgroundColor: colors.card, borderRadius: radius.card, padding: 22, marginBottom: 20 },
  sorryTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sorryTitle: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  sorryJob: { fontFamily: font.semibold, fontSize: 14, color: colors.muted, marginTop: 4 },
  sorryText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.text, marginTop: 10 },
  sorryBtn: { alignSelf: 'flex-start', marginTop: 14, borderRadius: 10, backgroundColor: colors.primarySoft, paddingVertical: 12, paddingHorizontal: 18 },
  sorryBtnText: { fontFamily: font.bold, fontSize: 14, color: colors.primary },
  list: { gap: 10 },
  pane: { padding: 16 },
  tags: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 6 },
  closest: { fontFamily: font.medium, fontSize: 14, color: colors.primary },
  new: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  newDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.error },
  newText: { fontFamily: font.medium, fontSize: 14, color: colors.text },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  rowTitle: { flex: 1, fontFamily: font.semibold, fontSize: 17, lineHeight: 22, letterSpacing: -0.3, color: colors.text },
  titleTop: { fontSize: 19, lineHeight: 24 },
  rowSub: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 4 },
  close: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted },
  soon: { fontFamily: font.semibold, color: colors.text },
  summary: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.muted, marginBottom: 14 },
  summaryStrong: { fontFamily: font.semibold, color: colors.text },
  stand: { fontFamily: font.medium, fontSize: 15, color: colors.text, marginTop: 12 },
  odds: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, marginTop: 16 },
  readyTag: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 20, justifyContent: 'flex-end' },
  readyText: { fontFamily: font.medium, fontSize: 14, color: colors.text },
  add: { marginTop: 16 },
  addLabel: { fontFamily: font.regular, fontSize: 12, color: colors.faint, marginBottom: 4 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(23,26,32,0.1)' },
  stepName: { fontFamily: font.medium, fontSize: 15, letterSpacing: -0.2, color: colors.text },
  stepState: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  stepSub: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  see: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  jobBtn: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(23,26,32,0.22)', marginTop: -2 },
  go: { marginTop: 14, minHeight: 48, borderRadius: radius.control, overflow: 'hidden', flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  goText: { fontFamily: font.semibold, fontSize: 15, color: '#fff' },
  seeAll: { alignItems: 'center', paddingVertical: 16 },
  seeAllText: { fontFamily: font.bold, fontSize: 14, color: colors.primary },
});
