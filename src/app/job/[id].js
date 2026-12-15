/**
 * A shared job, for EVERYONE - signed in or not (owner 2026-12-10: "when
 * someone clicks the link it brings them to the app; they can view it as an
 * unsigned user, but to apply, add anything or check the CV they create a
 * profile").
 *
 * How people get here: a shared link (WhatsApp, LinkedIn...) ->
 * server/share-routes.js page -> skillstotech://opportunity/<id> ->
 * +native-intent.js -> /job/<id> (this screen, outside the sign-in groups).
 *
 *   signed in   -> straight on to their own match view (/opportunity/<id>):
 *                  the job is parked (lib/shared-job-link) and (app)/_layout
 *                  opens it.
 *   signed out  -> the public job (GET /j/<id>/info - title, employer, place,
 *                  closing date, what they're looking for, what you'll do).
 *                  No advert link: "Create your free profile" / "Log in"
 *                  park the job, and it opens as soon as they're signed in -
 *                  even after closing the app during sign-up.
 *
 * FEELING: "this is a real job, and I can find out how close I am in a minute."
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { setSharedJob } from '../../lib/shared-job-link';
import { shareJob } from '../../lib/share-job';
import { Button, LinkText, Message, haptic } from '../../components/ui';
import { FadeInUp } from '../../components/motion';
import { NightCard, PageGlow } from '../../components/brand';
import ScreenHeader from '../../components/ScreenHeader';
import { brand, colors, font, shadow } from '../../theme';

const when = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const daysLeft = (d) => (d ? Math.ceil((new Date(`${d}T23:59:59`) - Date.now()) / 86400000) : null);

function List({ title, items, icon }) {
  if (!items?.length) return null;
  return (
    <View style={[styles.card, shadow.card]}>
      <Text style={styles.h2}>{title}</Text>
      {items.map((t, i) => (
        <View key={i} style={styles.row}>
          <Ionicons name={icon} size={18} color={colors.primary} style={{ marginTop: 2 }} />
          <Text style={styles.item}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

export default function PublicJob() {
  const { id } = useLocalSearchParams();
  const { user } = useAuth();
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');

  // Signed in (now, or after signing up from here): open their own match view.
  useEffect(() => {
    if (!user || !id) return;
    router.replace('/');
    setSharedJob(String(id));
  }, [user, id]);

  useEffect(() => {
    if (user || !id) return;
    api(`/j/${encodeURIComponent(String(id))}/info`, { method: 'GET' })
      .then((r) => setJob(r.job))
      .catch((e) => setError(e.message));
  }, [user, id]);

  const join = (to) => {
    haptic.tap();
    setSharedJob(String(id)); // opens this job as soon as they are signed in
    router.push(to);
  };

  if (user) return <View style={styles.safe} />;

  const place = job ? [job.location?.city, job.location?.province].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') : '';
  const left = daysLeft(job?.closingDate);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <PageGlow />
      <ScreenHeader
        title="Shared job"
        fallback="/login"
        right={
          job ? (
            <Ionicons name="share-outline" size={22} color={colors.text} onPress={() => shareJob({ ...job, vacancyId: String(id) })} accessibilityLabel="Share this job" />
          ) : null
        }
      />
      {!job && !error ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 60 }} />
      ) : !job ? (
        <View style={{ padding: 20, gap: 16 }}>
          <Message error={error} />
          <Button title="See live tech jobs for you" onPress={() => join('/signup')} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <FadeInUp>
            <NightCard style={shadow.night}>
              <Text style={styles.eyebrow}>{job.open ? (left !== null && left <= 7 ? `CLOSES IN ${left} ${left === 1 ? 'DAY' : 'DAYS'}` : 'LIVE TECH JOB') : 'CLOSED'}</Text>
              <Text style={styles.title}>{job.title}</Text>
              <Text style={styles.sub}>{[job.employer, place].filter(Boolean).join(' · ')}</Text>
              <View style={styles.pills}>
                {job.closingDate ? <Text style={styles.pill}>{`Closes ${when(job.closingDate)}`}</Text> : null}
                {job.workMode ? <Text style={styles.pill}>{job.workMode[0].toUpperCase() + job.workMode.slice(1)}</Text> : null}
                {job.salaryText ? <Text style={styles.pill}>{job.salaryText}</Text> : null}
              </View>
            </NightCard>
          </FadeInUp>

          <FadeInUp delay={80}>
            <View style={[styles.card, styles.cta, shadow.card]}>
              {!job.open ? <Message error="This job has closed. Create a profile to see live tech jobs that match you." /> : null}
              <Text style={styles.ctaTitle}>How close are you to this job?</Text>
              <Text style={styles.ctaText}>
                {"Create your free profile and upload your CV. We'll show what you already have, what to learn, and help you apply with a tailored CV."}
              </Text>
              <Button title="Create your free profile" onPress={() => join('/signup')} />
              <LinkText onPress={() => join('/login')}>I already have an account - Log in</LinkText>
            </View>
          </FadeInUp>

          <FadeInUp delay={140}>
            <List title="What they're looking for" items={job.mustHave} icon="checkmark-circle-outline" />
          </FadeInUp>
          <FadeInUp delay={180}>
            <List title="Nice to have" items={job.niceToHave} icon="add-circle-outline" />
          </FadeInUp>
          <FadeInUp delay={220}>
            <List title="What you'll do" items={job.responsibilities} icon="briefcase-outline" />
          </FadeInUp>

          <FadeInUp delay={260}>
            <View style={styles.footer}>
              <Ionicons name="lock-closed-outline" size={16} color={colors.muted} />
              <Text style={styles.footerText}>To apply, save this job or check your CV against it, create your free profile.</Text>
            </View>
          </FadeInUp>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 16, paddingBottom: 48, gap: 14 },
  eyebrow: { fontFamily: font.bold, fontSize: 12, letterSpacing: 1.6, color: colors.accentOnDark },
  title: { fontFamily: font.extrabold, fontSize: 21, lineHeight: 26, color: '#fff', letterSpacing: -0.8, marginTop: 10 },
  sub: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.78)', marginTop: 8 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  pill: {
    fontFamily: font.semibold,
    fontSize: 13,
    color: '#fff',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  card: { backgroundColor: colors.bg, borderRadius: 12, padding: 20, gap: 10 },
  cta: { gap: 12, borderWidth: 1, borderColor: brand.gold },
  ctaTitle: { fontFamily: font.extrabold, fontSize: 16, color: colors.text },
  ctaText: { fontFamily: font.regular, fontSize: 14, lineHeight: 21, color: colors.muted },
  h2: { fontFamily: font.bold, fontSize: 15, color: colors.text, marginBottom: 2 },
  row: { flexDirection: 'row', gap: 10 },
  item: { flex: 1, fontFamily: font.regular, fontSize: 14, lineHeight: 21, color: colors.text },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  footerText: { flex: 1, fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.muted },
});
