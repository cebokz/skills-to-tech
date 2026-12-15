/**
 * A job posted by a recruiter (PREVIEW builds only - lib/preview.js): the full spec and
 * "I'm interested". Only the spec is shown - never the recruiter, agency or client.
 * Tapping "I'm interested" is the candidate's consent to share their CV, name and email
 * with the recruiter who posted it (the exact wording comes from the server). Withdrawable.
 */
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../../lib/auth-context';
import { loadRecruiterJobs, toggleInterest } from '../../../components/opportunity/RecruiterJobs';
import ScreenHeader from '../../../components/ScreenHeader';
import { Button, Message, haptic } from '../../../components/ui';
import { colors, font } from '../../../theme';

const fmt = (ymd) => (ymd ? new Date(`${ymd}T12:00:00`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

export default function RecruiterJob() {
  const { id } = useLocalSearchParams();
  const { user } = useAuth();
  const [job, setJob] = useState(null);
  const [consent, setConsent] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!user) return undefined;
      let on = true;
      loadRecruiterJobs(user)
        .then((r) => {
          if (!on) return;
          setConsent(r.consent || '');
          const j = (r.jobs || []).find((x) => x.id === id);
          if (j) setJob(j);
          else setError('This job is no longer open.');
        })
        .catch((e) => on && setError(e.message));
      return () => {
        on = false;
      };
    }, [user, id]),
  );

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      const v = await toggleInterest(user, job, consent);
      if (v && !job.interested) haptic.success();
      setJob({ ...job, interested: v });
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Job from a recruiter" fallback="/goal" />
      {!job && !error ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 60 }} />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {job ? (
            <>
              <Text style={styles.label}>JOB SPEC</Text>
              <Text style={styles.title}>{job.title}</Text>
              <Text style={styles.meta}>{[job.location, job.closingDate && `Closes ${fmt(job.closingDate)}`].filter(Boolean).join(' · ')}</Text>
              <View style={styles.specBox}>
                <Text style={styles.spec}>{job.spec}</Text>
              </View>
              <View style={styles.consent}>
                <Text style={styles.consentText}>
                  {job.interested ? 'You applied. The recruiter has your CV, name and email for this job, and will contact you if it’s a fit.' : consent}
                </Text>
              </View>
              <Button title={job.interested ? 'Applied ✓' : "I'm interested"} onPress={job.interested ? () => {} : toggle} loading={busy} variant={job.interested ? 'ghost' : 'primary'} />
            </>
          ) : null}
          <Message error={error} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 16, paddingBottom: 60 },
  label: { fontFamily: font.extrabold, fontSize: 11, letterSpacing: 1.2, color: colors.primary },
  title: { fontFamily: font.extrabold, fontSize: 20, color: colors.text, marginTop: 6, letterSpacing: -0.4 },
  meta: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4 },
  specBox: { backgroundColor: colors.card, borderRadius: 10, borderWidth: 1, borderColor: colors.border, padding: 16, marginTop: 18 },
  spec: { fontFamily: font.regular, fontSize: 14, lineHeight: 21, color: colors.text },
  consent: { backgroundColor: colors.primarySoft, borderRadius: 10, padding: 12, marginVertical: 16 },
  consentText: { fontFamily: font.medium, fontSize: 13, lineHeight: 19, color: colors.text },
});
