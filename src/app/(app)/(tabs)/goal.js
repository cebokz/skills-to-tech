/**
 * Jobs tab (route "goal"; renamed Goal -> Jobs by the owner 2026-12-05) -
 * live tech jobs within reach. Opening it clears the red "new jobs" dot on
 * the tab (lib/job-alerts.js).
 *
 * FEELING: momentum - "the moment my CV is in, I can see real tech jobs I'm
 * close to, and keep the ones I want."
 *
 * TECHNOLOGY: "Your next move." (components/opportunity/NextMove) - scraped
 * tech vacancies ranked by the LEAST extra learning, a hero card that shows
 * how close you are, and job cards with Shortlist. A shortlisted job moves to
 * In progress, where it opens as an ATS checklist (plan/[id].js).
 * (Owner 2026-12-04: the goal-choice cards and the "Chase a skill" section
 * were removed from this page - jobs only.)
 *
 * PREVIEW builds (lib/preview.js, owner 2026-12-13: "overwhelming, not clear what happens next"):
 * the calm Jobs tab (components/jobs/CalmJobs) - one closest job with one next step, calm rows,
 * recruiter jobs in the same list, each job opening as a 3-step path (app/(app)/path/[id].js).
 */
import { useCallback, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import PageHeader from '../../../components/PageHeader';
import NewsButtons from '../../../components/NewsButtons';
import { TAB_BAR_SPACE } from '../../../components/TabBar';
import NextMove from '../../../components/opportunity/NextMove';
import CalmJobs from '../../../components/jobs/CalmJobs';
import { useJobAlerts } from '../../../lib/job-alerts';
import { PREVIEW } from '../../../lib/preview';
import { colors } from '../../../theme';
import { useTabTop } from '../../../lib/nav';

export default function Jobs() {
  const scroller = useRef(null);
  useTabTop('goal', scroller);
  const { setFocused } = useJobAlerts();
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [setFocused]),
  );
  return (
    <View style={styles.safe}>
      <PageHeader title="Jobs for you" sub="Closest match first" right={<NewsButtons />} />
      <ScrollView ref={scroller} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {PREVIEW ? <CalmJobs /> : <NextMove />}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 16, paddingBottom: TAB_BAR_SPACE, flexGrow: 1 },
});
