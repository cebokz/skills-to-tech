/**
 * "Your year" - the Baseline tab's story, built to work as an end-of-year
 * wrapped (owner 2026-12-15: "you started off the year as a... you then
 * became a... you then could... you are now...").
 *
 *   <YourYear />
 *
 * A short timeline, oldest first, from what the app already holds - no server
 * call, no AI (owner: "this page must be exceptionally cheap"):
 *   You started as     headline, N skills from your CV    (first CV skills' date)
 *   You became         certified in SQL · for Data Analyst  (each skill earned from a course)
 *   You could          apply for Data Analyst at Acme with an ATS-ready CV  (job CV made)
 *   You applied / got an interview / got the job          (application results)
 *   You are now        headline + what you earned · N skills · M certificates  (blue dot)
 *   Next               the soonest course on the way, with its date
 * Months that hold several of the same kind are folded into one line, so a
 * whole year still reads in one look.
 * Folded by default (owner: "it must be foldable so it doesn't take over the
 * page"): closed, it is one line - "Since Mar 2026 · 4 steps · next by 12 Jan".
 */
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { haptic } from '../ui';
import { Glass } from '../glass';
import { FadeInUp } from '../motion';
import { useCv, viewSkills } from '../../lib/cv-context';
import { keyOf, useWorkingOn } from '../../lib/future-cv';
import { brand, colors, font } from '../../theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const month = (t) => {
  const d = new Date(t);
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};
const fmtDay = (d) => (d ? `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}` : '');
const listWords = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const named = (names) => (names.length <= 3 ? listWords(names) : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const fromCourse = (s) => (s.evidenceTypes || []).includes('Certificate') || (s.evidence || []).some((e) => e.section === 'Your goal');
const OUTCOME = { applied: 'You applied for', interview: 'You got an interview for', offer: 'You got the job:' };

function Step({ when, lead, text, sub, now, next, last }) {
  return (
    <View style={styles.step}>
      <View style={styles.rail}>
        <View style={[styles.dot, now && styles.dotNow, next && styles.dotNext]} />
        {!last ? <View style={styles.line} /> : null}
      </View>
      <View style={styles.stepBody}>
        <Text style={styles.when}>{when}</Text>
        <Text style={styles.lead}>{lead}</Text>
        <Text style={[styles.text, now && { color: colors.text }, next && { color: brand.blue }]}>{text}</Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
    </View>
  );
}

export default function YourYear() {
  const { cv, baseline, shortlist } = useCv();
  const working = useWorkingOn();
  const [thisYear] = useState(() => new Date().getFullYear());
  const [open, setOpen] = useState(false);

  const story = useMemo(() => {
    const p = cv?.profile || {};
    const skills = viewSkills(baseline).established;
    const fromCv = skills.filter((s) => !fromCourse(s));
    const earned = skills.filter(fromCourse);
    const started = Math.min(...fromCv.map((s) => s.extractedAt || Infinity), ...skills.map((s) => s.extractedAt || Infinity));
    if (!isFinite(started)) return null;

    // which job each earned skill was for (a certificate accepted on In progress)
    const jobFor = {};
    for (const j of shortlist || []) for (const n of j.plan?.need || []) if (n.status === 'certified') jobFor[n.key || keyOf(n.name)] = j.plan.job?.title || j.title;

    const events = [];
    // "You became certified in ..." - one line per month
    const byMonth = {};
    for (const s of earned) (byMonth[month(s.extractedAt || started)] ||= { at: s.extractedAt || started, names: [], jobs: new Set() }).names.push(s.displayName);
    for (const s of earned) {
      const job = jobFor[keyOf(s.displayName)];
      if (job) byMonth[month(s.extractedAt || started)].jobs.add(job);
    }
    for (const [when, m] of Object.entries(byMonth))
      events.push({ at: m.at, when, lead: 'You became', text: `certified in ${named(m.names)}`, sub: m.jobs.size ? `For ${listWords([...m.jobs])}` : null });

    for (const j of shortlist || []) {
      const plan = j.plan;
      const title = [plan?.job?.title || j.title, plan?.job?.employer || j.employer].filter(Boolean).join(' at ');
      if (plan?.cvGeneratedAt) events.push({ at: plan.cvGeneratedAt, when: month(plan.cvGeneratedAt), lead: 'You could', text: `apply for ${title}`, sub: 'With a CV made for the job' });
      const seen = new Set();
      for (const h of plan?.feedback?.history || [])
        if (OUTCOME[h.outcome] && !seen.has(h.outcome)) {
          seen.add(h.outcome);
          events.push({ at: h.at, when: month(h.at), lead: OUTCOME[h.outcome], text: title, win: h.outcome === 'offer' });
        }
    }
    events.sort((a, b) => a.at - b.at);

    const headline = p.headline || '';
    const certs = (p.certifications || []).length;
    return {
      title: new Date(started).getFullYear() === thisYear ? `Your ${thisYear}` : 'Your story',
      start: {
        when: month(started),
        text: headline ? `${headline}, with ${plural(fromCv.length, 'skill', 'skills')}` : `someone with ${plural(fromCv.length, 'skill', 'skills')}`,
      },
      events,
      now: {
        text: earned.length ? `${headline ? `${headline} with ` : ''}${named(earned.map((s) => s.displayName))}` : headline || 'Ready for your first course',
        sub: `${plural(skills.length, 'skill', 'skills')} · ${plural(certs, 'certificate', 'certificates')}`,
      },
    };
  }, [cv, baseline, shortlist, thisYear]);

  if (!story) return null;
  const next = working[0];
  // with nothing done yet, "You are now" would only repeat the start
  const steps = [
    { when: story.start.when, lead: 'You started as', text: story.start.text },
    ...story.events,
    ...(story.events.length ? [{ when: 'Today', lead: 'You are now', text: story.now.text, sub: story.now.sub, now: true }] : []),
    ...(next ? [{ when: next.by ? `By ${fmtDay(next.by)}` : 'Next', lead: 'Next, you become', text: `certified in ${named(working.map((w) => w.name))}`, next: true }] : []),
  ];

  const summary = [
    `Since ${story.start.when}`,
    story.events.length ? plural(story.events.length, 'step', 'steps') : null,
    next ? (next.by ? `next by ${fmtDay(next.by)}` : 'next on the way') : null,
  ]
    .filter(Boolean)
    .join('  ·  ');

  return (
    <FadeInUp>
      <Glass style={styles.card}>
        <Pressable
          onPress={() => (haptic.select(), setOpen((o) => !o))}
          style={({ pressed }) => [styles.head, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${story.title}. ${summary}`}
        >
          <Ionicons name="trending-up-outline" size={18} color={colors.text} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{story.title}</Text>
            {!open ? (
              <Text style={styles.summary} numberOfLines={1}>
                {summary}
              </Text>
            ) : null}
          </View>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
        </Pressable>
        {open ? (
          <FadeInUp style={styles.body}>
            {steps.map((s, i) => (
              <Step key={`${s.when}-${i}`} {...s} now={s.now || (!story.events.length && i === 0)} last={i === steps.length - 1} />
            ))}
            {!story.events.length && !next ? <Text style={styles.sub}>Your story grows from here. Each course you finish adds a line.</Text> : null}
          </FadeInUp>
        ) : null}
      </Glass>
    </FadeInUp>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 14 },
  title: { fontFamily: font.semibold, fontSize: 16, letterSpacing: -0.3, color: colors.text },
  summary: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 2 },
  body: { paddingHorizontal: 16, paddingBottom: 8 },
  step: { flexDirection: 'row', gap: 12 },
  rail: { width: 12, alignItems: 'center' },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: 'rgba(23,26,32,0.25)', marginTop: 4 },
  dotNow: { width: 12, height: 12, borderRadius: 6, backgroundColor: brand.blue, marginTop: 3 },
  dotNext: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: brand.blue },
  line: { flex: 1, width: 1.5, backgroundColor: 'rgba(23,26,32,0.12)', marginVertical: 3 },
  stepBody: { flex: 1, paddingBottom: 14 },
  when: { fontFamily: font.medium, fontSize: 11, letterSpacing: 0.6, color: colors.muted },
  lead: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 2 },
  text: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: '#344054', marginTop: 1 },
  sub: { fontFamily: font.regular, fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 2 },
});
