/**
 * Your future CV - locked (owner 2026-12-15). Opens the moment a course is
 * added (or a free certificate is picked: components/vouchers/FreeExams
 * "I'm going for this"), so the first thing they see is who they become.
 *
 *   /future-cv?just=<skill name>   just: the course just added (leads the next step)
 *
 * The page is components/cv/CvGrowth (the same view as the Baseline tab), with
 * ONE next step in a bar at the bottom: start the course / open my courses,
 * and "Finished? Add your certificate".
 */
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import ScreenHeader from '../../components/ScreenHeader';
import CvGrowth, { NextStep, useAnythingOnTheWay } from '../../components/cv/CvGrowth';
import { Glass } from '../../components/glass';
import { colors, font } from '../../theme';

export default function FutureCv() {
  const { just } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const anything = useAnythingOnTheWay();

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Your future CV" fallback="/baseline" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {anything ? <CvGrowth just={just} /> : <Text style={styles.empty}>Nothing on the way yet. Add a course to a job, or pick a free certificate, and your future CV shows here.</Text>}
      </ScrollView>
      {anything ? (
        <Glass style={[styles.bar, { bottom: 12 + insets.bottom }]}>
          <NextStep just={just} />
        </Glass>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 16, paddingBottom: 180 },
  empty: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.muted, marginTop: 24 },
  bar: { position: 'absolute', left: 12, right: 12, padding: 14, gap: 4 },
});
