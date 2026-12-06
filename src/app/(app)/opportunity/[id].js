/**
 * One opportunity in detail (spec §28/§29).
 *
 * FEELING: clarity and trust - "I can see exactly what I already have, what
 * I need, how long it takes, and that this job is real."
 *
 * TECHNOLOGY: sections in plain English - What you already know · What you
 * need to learn (minimum intervention, hours range, verified free resources)
 * · Where this could take you (counterfactual: today vs after learning;
 * outstanding preferred items and anything to confirm) · Application
 * deadline · Your next step (Shortlist this job -> In progress with its skills)
 * · always a link to the ORIGINAL advert to apply.
 *
 * WOW: the distance bar - black fills for what you meet today, then blue grows
 * for what learning adds, with a haptic; "Shortlist this job" lands the job and its skills in
 * In progress with a success tap.
 * Never promises a job: alignment is conditional on learning + assessment.
 *
 * Job on In progress (owner 2026-12-05): opened from its tile there, the page
 * starts with YOUR PLAN FOR THIS JOB - "You have X days to get A and B" and
 * the shortlist list with progress (have / done / working on it / not added)
 * - plus Apply on the job site once every course is done. If the job has left
 * today's job list, the page is built from the saved plan instead.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth-context';
import { useCv } from '../../../lib/cv-context';
import ShortlistPanel from '../../../components/opportunity/ShortlistPanel';
import PlanLayer from '../../../components/progress/PlanLayer';
import { Button, Message, haptic } from '../../../components/ui';
import { FadeInUp } from '../../../components/motion';
import DistanceBar from '../../../components/opportunity/DistanceBar';
import { colors, font, shadow } from '../../../theme';
import ScreenHeader from '../../../components/ScreenHeader';
import { shareJob } from '../../../lib/share-job';

const fmt = (d) => new Date(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });

function Section({ title, children, delay }) {
  return (
    <FadeInUp delay={delay} style={styles.section}>
      <Text style={styles.h2}>{title}</Text>
      {children}
    </FadeInUp>
  );
}

/** Your plan for this job + Apply (only once every course is done). */
function PlanCard({ plan, applyUrl }) {
  return (
    <View style={[styles.card, shadow.card]}>
      <Text style={styles.planEyebrow}>YOUR PLAN FOR THIS JOB</Text>
      <PlanLayer plan={plan} />
      {applyUrl ? (
        <View style={{ marginTop: 18 }}>
          <Button
            title="Apply on the job site"
            icon="open-outline"
            disabled={!plan.allDone}
            onPress={() => (haptic.tap(), Linking.openURL(applyUrl).catch(() => {}))}
          />
          {!plan.allDone ? <Text style={styles.planNote}>Finish your courses first. Then apply with your tailored CV.</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/** One requirement to check, with "Yes, I have this" when the person can confirm it. */
function ConfirmRow({ item, onConfirm, done }) {
  return (
    <View style={styles.confirmRow}>
      <Text style={[styles.bulletText, { flex: 1 }]}>{`•  ${item.requirement}`}</Text>
      {done ? (
        <View style={styles.confirmDone}>
          <Ionicons name="checkmark-circle" size={16} color={colors.success} />
          <Text style={styles.confirmDoneText}>Confirmed</Text>
        </View>
      ) : item.canConfirm ? (
        <Pressable
          onPress={() => onConfirm(item.requirement)}
          hitSlop={8}
          style={styles.confirmBtn}
          accessibilityRole="button"
          accessibilityLabel={`Yes, I have ${item.requirement}`}
        >
          <Text style={styles.confirmBtnText}>I have this</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function OpportunityDetail() {
  const { id } = useLocalSearchParams();
  const { user } = useAuth();
  const { shortlist, loadPlan } = useCv();
  const entry = shortlist.find((j) => j.vacancyId === id);
  const saved = !!entry;
  // The plan for a job on In progress (comes with the shortlist; else fetched).
  const [ownPlan, setOwnPlan] = useState(null);
  useEffect(() => {
    if (!entry || entry.plan) return;
    loadPlan(id)
      .then(setOwnPlan)
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, !!entry, !!entry?.plan]);
  const plan = entry?.plan || ownPlan;
  const applyUrl = entry?.applyUrl || plan?.job?.applyUrl || null;
  const [o, setO] = useState(null);
  const [error, setError] = useState('');
  const [panel, setPanel] = useState(false); // the shortlist checklist (same as on the job card)

  const call = async (path, opts = {}) => api(path, { ...opts, token: await user.getIdToken() });

  useEffect(() => {
    call(`/opportunities/${id}`, { method: 'GET' })
      .then((r) => setO(r.opportunity))
      .catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // "Yes, I have this": counts the requirement as met (server re-ranks the list)
  const [confirmed, setConfirmed] = useState(() => new Set());
  function confirmReq(requirement) {
    Alert.alert(
      'Do you have this?',
      `"${requirement}"

Only say yes if it's true. Employers may ask you for an example or proof.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Yes, I have this',
          onPress: async () => {
            haptic.tap();
            setConfirmed((c) => new Set(c).add(requirement));
            try {
              await call('/opportunities/confirm', { body: { requirement } });
            } catch (e) {
              setConfirmed((c) => {
                const n = new Set(c);
                n.delete(requirement);
                return n;
              });
              setError(e.message);
            }
          },
        },
      ],
    );
  }

  async function openAdvert() {
    haptic.tap();
    call(`/opportunities/${id}/referral`, {}).catch(() => {});
    Linking.openURL(o.applyUrl || o.advertUrl).catch(() => {});
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader
        title="Job details"
        fallback="/goal"
        right={
          o ? (
            <Pressable onPress={() => shareJob(o)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Share this job">
              <Ionicons name="share-outline" size={22} color={colors.text} />
            </Pressable>
          ) : null
        }
      />
      {!o && !error ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 60 }} />
      ) : !o && plan ? (
        // The job left today's list - show it from the saved plan.
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <FadeInUp>
            <Text style={styles.label}>ON IN PROGRESS</Text>
            <Text style={styles.title}>{plan.job.title}</Text>
            <Text style={styles.employer}>{plan.job.employer}</Text>
            {plan.job.summary ? <Text style={styles.summary}>{plan.job.summary}</Text> : null}
          </FadeInUp>
          <FadeInUp delay={80}>
            <PlanCard plan={plan} applyUrl={applyUrl} />
          </FadeInUp>
        </ScrollView>
      ) : !o ? (
        <View style={{ padding: 20 }}>
          <Message error={error} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <FadeInUp>
            <Text style={styles.label}>{o.label.toUpperCase()}</Text>
            <Text style={styles.title}>{o.title}</Text>
            <Text style={styles.employer}>{[o.employer, [o.location?.city, o.location?.province].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</Text>
            {o.salaryText ? <Text style={styles.meta}>{o.salaryText}</Text> : null}
            {!o.open ? <Message error="This vacancy has closed or been withdrawn." /> : null}
          </FadeInUp>

          {saved && plan ? (
            <FadeInUp delay={60}>
              <PlanCard plan={plan} applyUrl={applyUrl} />
            </FadeInUp>
          ) : null}

          {/* A job someone shared that is not a match yet (or no CV yet): show it plainly */}
          {o.basic ? (
            <FadeInUp delay={80} style={[styles.card, shadow.card]}>
              <Text style={styles.cardTitle}>{o.label === 'Upload your CV' ? 'See how close you are' : 'Not a match yet'}</Text>
              {o.summary ? <Text style={styles.summary}>{o.summary}</Text> : null}
              {o.label === 'Upload your CV' ? (
                <View style={{ marginTop: 14 }}>
                  <Button title="Upload your CV" icon="document-text-outline" onPress={() => router.navigate('/')} />
                </View>
              ) : null}
              {o.toConfirm?.length ? (
                <View style={{ marginTop: 12 }}>
                  <Text style={styles.lineTitle}>What the job asks for:</Text>
                  {o.toConfirm.map((m, i) => (
                    <Text key={i} style={styles.bulletText}>{`•  ${m.requirement}`}</Text>
                  ))}
                </View>
              ) : null}
            </FadeInUp>
          ) : (
            <>
              {/* Distance to this job (counterfactual) */}
              <FadeInUp delay={80} style={[styles.card, shadow.card]}>
                <Text style={styles.cardTitle}>Your distance to this job</Text>
                <DistanceBar current={o.current.satisfied} projected={o.projected.satisfied} total={o.current.mandatory} delay={300} showLegend height={12} />
                {o.summary ? <Text style={styles.summary}>{o.summary}</Text> : null}
                {o.stretch ? (
                  <Text style={styles.maybe}>
                    This takes more learning than the time before this job closes. Start now and you can be ready for the next job like it.
                  </Text>
                ) : null}
              </FadeInUp>

              <Message error={error} />

              <Section title="WHAT YOU ALREADY KNOW" delay={140}>
                {o.existing.length ? (
                  o.existing.map((e, i) => (
                    <View key={i} style={styles.line}>
                      <Ionicons name="checkmark-circle" size={18} color={colors.text} style={{ marginTop: 1 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.lineTitle}>{e.requirement}</Text>
                        {e.why ? <Text style={styles.lineWhy}>{e.why}</Text> : null}
                      </View>
                    </View>
                  ))
                ) : (
                  <Text style={styles.body}>None of the required items are established from your CV yet.</Text>
                )}
              </Section>

              {o.toLearn.length ? (
                <Section title="WHAT YOU NEED TO LEARN" delay={200}>
                  {o.toLearn.map((t, i) => (
                    <View key={i} style={[styles.learn, shadow.card]}>
                      <Text style={styles.learnName}>{t.name}</Text>
                      <Text style={styles.lineWhy}>{`For: ${t.forRequirement}`}</Text>
                      <Text style={styles.hours}>
                        {t.applyHours
                          ? `About ${t.applyHours.expected} hours to be ready to apply: a beginner course and one small project you can show. About ${t.hours.expected} hours to master it - keep learning after you apply.${t.needsComputer ? ' Needs a computer.' : ''}`
                          : `About ${t.hours.expected} hours (${t.hours.low}–${t.hours.high}) including practice and a final check${t.needsComputer ? ' · needs a computer' : ''}`}
                      </Text>
                      {t.noFreeCourse ? <Text style={styles.maybe}>{"We don't have a free course for this yet. Search for a free one online."}</Text> : null}
                      {t.maybeHave ? <Text style={styles.maybe}>You may already know some of this - confirm it on your Baseline to skip it.</Text> : null}
                      {t.resources.map((r) => (
                        <Pressable key={r.url} onPress={() => Linking.openURL(r.url).catch(() => {})} style={styles.res}>
                          <Ionicons name="open-outline" size={16} color={colors.primary} />
                          <Text style={styles.resText}>{`${r.title} · ${r.provider}${r.cost === 'free' ? ' · free' : ' · free to learn'}`}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ))}
                  {o.prerequisites.length ? (
                    <Text style={styles.lineWhy}>{`First, the basics: ${o.prerequisites.map((p) => `${p.name} (~${p.hours.expected}h)`).join(', ')}`}</Text>
                  ) : null}
                  <Text style={styles.total}>
                    {o.applyEffort
                      ? `To be ready to apply: about ${o.applyEffort.expected} hours (${o.applyEffort.low}–${o.applyEffort.high})`
                      : `Total: about ${o.effort.expected} hours (${o.effort.low}–${o.effort.high})`}
                  </Text>
                </Section>
              ) : null}

              <Section title="WHERE THIS COULD TAKE YOU" delay={260}>
                <Text style={styles.body}>
                  {o.toLearn.length
                    ? `If you learn and demonstrate ${o.toLearn.length === 1 ? 'this skill' : 'these skills'}, and your CV shows it, you would meet ${o.projected.satisfied} of ${o.projected.mandatory} required items. This is not a guarantee of a job offer.`
                    : `You already meet ${o.current.satisfied} of ${o.current.mandatory} required items. This is not a guarantee of a job offer.`}
                </Text>
                {o.outstandingMandatory.length ? (
                  <View style={{ marginTop: 10 }}>
                    <Text style={styles.lineTitle}>Please check you meet:</Text>
                    {o.outstandingMandatory.map((m, i) => (
                      <ConfirmRow key={i} item={m} onConfirm={confirmReq} done={confirmed.has(m.requirement)} />
                    ))}
                  </View>
                ) : null}
                {o.toConfirm?.length ? (
                  <View style={{ marginTop: 10 }}>
                    <Text style={styles.lineTitle}>{"Your CV doesn't show these yet - make sure you can show them:"}</Text>
                    {o.toConfirm.map((m, i) => (
                      <ConfirmRow key={i} item={m} onConfirm={confirmReq} done={confirmed.has(m.requirement)} />
                    ))}
                  </View>
                ) : null}
                {o.outstandingPreferred.length ? (
                  <View style={{ marginTop: 10 }}>
                    <Text style={styles.lineTitle}>Nice to have (not required):</Text>
                    {o.outstandingPreferred.map((p, i) => (
                      <Text key={i} style={styles.bulletText}>{`•  ${p}`}</Text>
                    ))}
                  </View>
                ) : null}
              </Section>
            </>
          )}

          <Section title="APPLICATION DEADLINE" delay={300}>
            <Text style={styles.deadline}>{fmt(o.closingDate)}</Text>
            <Text
              style={styles.lineWhy}
            >{`${o.daysRemaining} days left${o.toLearn.length ? ` · finish learning by ${fmt(o.learningDeadline)} to leave time to apply` : ''}`}</Text>
          </Section>

          <FadeInUp delay={340} style={{ marginTop: 26, gap: 10 }}>
            {o.open && !o.basic && !saved && !panel ? (
              <Button title="Shortlist this job" icon="bookmark-outline" onPress={() => (haptic.tap(), setPanel(true))} />
            ) : null}
            {panel ? (
              <View style={[styles.card, shadow.card]}>
                <ShortlistPanel vacancyId={id} onClose={() => setPanel(false)} />
              </View>
            ) : null}
            {saved && !panel ? <Button title="Open In progress" variant="secondary" onPress={() => router.navigate('/progress')} /> : null}
            <Pressable onPress={openAdvert} style={styles.advert}>
              <Text style={styles.advertText}>View the original advert and apply</Text>
              <Ionicons name="open-outline" size={16} color={colors.primary} />
            </Pressable>
          </FadeInUp>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  confirmRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  confirmBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.primarySoft },
  confirmBtnText: { fontFamily: font.bold, fontSize: 13, color: colors.primary },
  confirmDone: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  confirmDoneText: { fontFamily: font.semibold, fontSize: 13, color: colors.success },
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 20, paddingTop: 4, paddingBottom: 48 },
  label: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.4, color: colors.accent },
  title: { fontFamily: font.extrabold, fontSize: 28, lineHeight: 33, color: colors.text, letterSpacing: -0.6, marginTop: 6 },
  employer: { fontFamily: font.semibold, fontSize: 15, color: '#344054', marginTop: 6 },
  meta: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4 },
  card: {
    backgroundColor: colors.bg,
    borderRadius: 22,
    padding: 20,
    marginTop: 20,
    marginBottom: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  cardTitle: { fontFamily: font.bold, fontSize: 14, color: colors.text, marginBottom: 12 },
  summary: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: '#344054', marginTop: 14 },
  section: { marginTop: 24 },
  h2: { fontFamily: font.bold, fontSize: 12, letterSpacing: 1.2, color: colors.muted, marginBottom: 12 },
  line: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  lineTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.text },
  lineWhy: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 4 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: '#344054' },
  learn: { backgroundColor: colors.bg, borderRadius: 18, padding: 16, marginBottom: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  learnName: { fontFamily: font.extrabold, fontSize: 16, color: colors.text },
  hours: { fontFamily: font.medium, fontSize: 14, color: colors.text, marginTop: 8 },
  maybe: { fontFamily: font.medium, fontSize: 13, color: colors.primary, marginTop: 6 },
  res: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  resText: { flex: 1, fontFamily: font.semibold, fontSize: 14, color: colors.primary },
  total: { fontFamily: font.bold, fontSize: 15, color: colors.text, marginTop: 6 },
  bulletText: { fontFamily: font.regular, fontSize: 14, lineHeight: 21, color: '#344054', marginTop: 2 },
  deadline: { fontFamily: font.extrabold, fontSize: 20, color: colors.text },
  advert: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14 },
  advertText: { fontFamily: font.bold, fontSize: 15, color: colors.primary },
  planEyebrow: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.4, color: colors.accent, marginBottom: 10 },
  planNote: { fontFamily: font.medium, fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 10 },
});
