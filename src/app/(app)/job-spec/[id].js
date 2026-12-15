/**
 * The job - opened from the chevron on a Jobs card (components/jobs/CalmJobs.js).
 * Owner 2026-12-15: "just the job spec, no funny business... keep the what you know and the distance
 * from the job, and show the full job spec thereafter. NO calls to action. This is where I learn what
 * this job is about and how far I am from getting it."
 *
 *   the job        title, employer, where, closing date
 *   your odds      now -> can become (components/jobs/Odds, chance.js), in one sentence of must-haves
 *   you know       what you already have (the matcher's own words)
 *   still needed   must-haves you don't meet yet, and what covers each (a free course, a certificate)
 *   the job spec   summary, details, every must-have and nice-to-have, then the full advert text
 *                  (server: vacancy description - stored from the 2026-12-15 build on)
 * No buttons. Courses and applying live on the Jobs card and In progress.
 * Data: GET /opportunities/:id (the same matcher as the card).
 */
import { shareJob } from '../../../lib/share-job';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import ScreenHeader from '../../../components/ScreenHeader';
import { Glass } from '../../../components/glass';
import { FadeInUp } from '../../../components/motion';
import Odds from '../../../components/jobs/Odds';
import { planOf } from '../../../components/jobs/chance';
import { api } from '../../../lib/api';
import { useAuth } from '../../../lib/auth-context';
import { colors, font, space } from '../../../theme';

const MET = ['direct', 'transferable', 'confirmed'];
const when = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long' }) : '');

export default function JobSpec() {
  const { id } = useLocalSearchParams();
  const { user } = useAuth();
  const [o, setO] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user || !id) return;
    let on = true;
    user
      .getIdToken()
      .then((token) => api(`/opportunities/${encodeURIComponent(id)}`, { method: 'GET', token }))
      .then((r) => on && setO(r.opportunity))
      .catch((e) => on && setError(e.message));
    return () => {
      on = false;
    };
  }, [user, id]);

  if (!o)
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScreenHeader title="The job" fallback="/goal" />
        {error ? <Text style={styles.error}>{error}</Text> : <ActivityIndicator color={colors.primary} style={{ marginTop: 80 }} />}
      </SafeAreaView>
    );

  const lines = o.lines || [];
  const must = lines.filter((l) => l.necessity !== 'preferred');
  const nice = lines.filter((l) => l.necessity === 'preferred');
  const missing = must.filter((l) => !MET.includes(l.status));
  const courseFor = (req) => (o.toLearn || []).find((t) => t.forRequirement === req);
  const p = planOf({
    have: o.current?.satisfied ?? 0,
    of: o.current?.mandatory ?? 0,
    will: o.projected?.satisfied ?? 0,
    toLearn: (o.toLearn || []).map((t) => t.name),
    certs: (o.outstandingMandatory || []).filter((m) => !m.canConfirm).map((m) => m.requirement),
    label: o.label,
  });
  const days = o.daysRemaining;
  const place = [o.location?.city, o.location?.province].filter(Boolean).join(', ');
  const mode = { remote: 'Remote', hybrid: 'Hybrid', onsite: 'On site', 'on-site': 'On site' }[String(o.workMode || '').toLowerCase()] || '';
  const meta = [place, mode].filter(Boolean).join(' · ');
  const details = [
    ['Where', meta],
    ['Type', o.employmentType],
    ['Salary', o.salaryText],
    ['Closes', o.closingDate ? `${when(o.closingDate)}${days != null ? ` · ${days === 0 ? 'today' : days === 1 ? '1 day left' : `${days} days left`}` : ''}` : ''],
  ].filter(([, v]) => v);
  const fromCourses = Math.max(0, p.will - p.have);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="The job" fallback="/goal" right={<Pressable onPress={() => shareJob({ ...o, vacancyId: o.vacancyId || String(id) })} hitSlop={10} accessibilityRole="button" accessibilityLabel="Share this job"><Ionicons name="share-social-outline" size={22} color={colors.primary} /></Pressable>} />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <FadeInUp>
          <Text style={styles.title}>{o.title}</Text>
          <Text style={styles.employer}>{o.employer}</Text>
          {meta ? <Text style={styles.meta}>{meta}</Text> : null}
        </FadeInUp>

        {/* how far you are */}
        {p.now ? (
          <FadeInUp delay={60}>
            <Glass style={styles.oddsCard}>
              <View style={styles.odds}>
                <Odds label="Your odds" c={p.now} />
                {p.after && p.after !== p.now ? (
                  <>
                    <Ionicons name="arrow-forward" size={16} color={colors.faint} style={{ marginTop: 20 }} />
                    <Odds label="Can become" c={p.after} />
                  </>
                ) : null}
              </View>
              <Text style={styles.oddsText}>
                {`You have ${p.have} of the ${p.of} must-haves.`}
                {fromCourses ? ` Free courses cover ${fromCourses} more.` : p.have >= p.of ? ' You have everything it asks for.' : ''}
              </Text>
            </Glass>
          </FadeInUp>
        ) : null}

        {/* what you already know */}
        {o.existing?.length ? (
          <FadeInUp delay={100} style={styles.section}>
            <Text style={styles.h2}>What you already know</Text>
            {o.existing.map((e) => (
              <View key={e.requirement} style={styles.item}>
                <Ionicons name="checkmark" size={17} color={colors.text} style={styles.itemIcon} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemText}>{e.requirement}</Text>
                  {e.why ? <Text style={styles.itemSub}>{e.why}</Text> : null}
                </View>
              </View>
            ))}
          </FadeInUp>
        ) : null}

        {/* what is still missing, and what covers it */}
        {missing.length ? (
          <FadeInUp delay={140} style={styles.section}>
            <Text style={styles.h2}>Still needed</Text>
            {missing.map((l) => {
              const c = courseFor(l.requirement);
              const sub = c ? `Free course: ${c.name}` : l.kind === 'certification' ? 'A certificate' : 'Not on your CV yet';
              return (
                <View key={l.requirement} style={styles.item}>
                  <View style={styles.ring} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemText}>{l.requirement}</Text>
                    <Text style={styles.itemSub}>{sub}</Text>
                  </View>
                </View>
              );
            })}
          </FadeInUp>
        ) : null}

        {/* the job spec */}
        <FadeInUp delay={180} style={styles.section}>
          <Text style={styles.h2}>The job spec</Text>
          {o.summary ? <Text style={styles.body}>{o.summary}</Text> : null}
          {details.length ? (
            <View style={styles.details}>
              {details.map(([k, v]) => (
                <View key={k} style={styles.detail}>
                  <Text style={styles.detailKey}>{k}</Text>
                  <Text style={styles.detailVal}>{v}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {must.length ? (
            <>
              <Text style={styles.h3}>Must have</Text>
              {must.map((l) => (
                <Text key={l.requirement} style={styles.bullet}>{`•  ${l.requirement}`}</Text>
              ))}
            </>
          ) : null}
          {nice.length ? (
            <>
              <Text style={styles.h3}>Nice to have</Text>
              {nice.map((l) => (
                <Text key={l.requirement} style={styles.bullet}>{`•  ${l.requirement}`}</Text>
              ))}
            </>
          ) : null}
          {o.description ? (
            <>
              <Text style={styles.h3}>The full advert</Text>
              <Text style={styles.body}>{o.description}</Text>
            </>
          ) : null}
        </FadeInUp>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { paddingHorizontal: space.page, paddingTop: 8, paddingBottom: 56 },
  error: { fontFamily: font.regular, fontSize: 15, color: colors.text, padding: 24 },
  title: { fontFamily: font.semibold, fontSize: 24, lineHeight: 30, letterSpacing: -0.6, color: colors.text },
  employer: { fontFamily: font.regular, fontSize: 15, color: colors.muted, marginTop: 4 },
  meta: { fontFamily: font.regular, fontSize: 14, color: colors.faint, marginTop: 2 },
  oddsCard: { padding: 18, marginTop: 20 },
  odds: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  oddsText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 14 },
  section: { marginTop: 28 },
  h2: { fontFamily: font.semibold, fontSize: 17, letterSpacing: -0.3, color: colors.text, marginBottom: 6 },
  h3: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 18, marginBottom: 4 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(23,26,32,0.1)' },
  itemIcon: { marginTop: 2 },
  ring: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5, borderColor: colors.faint, marginTop: 4, marginLeft: 1.5, marginRight: 1.5 },
  itemText: { fontFamily: font.medium, fontSize: 15, lineHeight: 21, color: colors.text },
  itemSub: { fontFamily: font.regular, fontSize: 13, lineHeight: 19, color: colors.muted, marginTop: 2 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 23, color: colors.text, marginTop: 4 },
  details: { marginTop: 12, gap: 6 },
  detail: { flexDirection: 'row', gap: 12 },
  detailKey: { width: 64, fontFamily: font.regular, fontSize: 14, color: colors.faint },
  detailVal: { flex: 1, fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.text },
  bullet: { fontFamily: font.regular, fontSize: 15, lineHeight: 23, color: colors.text },
});
