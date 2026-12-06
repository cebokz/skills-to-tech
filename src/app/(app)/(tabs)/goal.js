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
 */
import { useCallback, useRef } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TAB_BAR_SPACE } from '../../../components/TabBar';
import NextMove from '../../../components/opportunity/NextMove';
import { useJobAlerts } from '../../../lib/job-alerts';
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
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView ref={scroller} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <NextMove />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 20, paddingBottom: TAB_BAR_SPACE, flexGrow: 1 },
});
