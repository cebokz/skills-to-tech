/**
 * The ONE "no CV yet" layout, shared by Baseline, Jobs and In progress
 * (owner 2026-12-05: the waiting-for-a-CV pages must look the same).
 * My CV has its own upload page (components/cv/UploadCv.js) - that's where
 * the upload happens; these pages point there.
 *
 *   <NoCv step={2} eyebrow="JOBS" title="Jobs for you" line="Tech jobs that match your skills will show here.">
 *     {optional extra content inside the card, e.g. how jobs are ordered}
 *   </NoCv>
 *
 * Layout (identical on every page):
 *   eyebrow · big title · one plain line (what will show on this page)
 *   one card: the four steps of the app, this page's step marked
 *   "You are here" - then the same "Upload your CV" button. While a CV is
 *   being read, the button becomes a quiet "Reading your CV..." row.
 * Also used when there IS a CV but the page is still empty (In progress before
 * any job is chosen): pass `done` (steps finished - shown with a green tick),
 * `cardTitle` and `action` ({ title, icon, href }) so the button leads on.
 * Short, common words: many users read English as a second language.
 */
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useCv } from '../lib/cv-context';
import { Button } from './ui';
import { FadeInUp } from './motion';
import Journey from './Journey';
import { colors, font } from '../theme';

// the page's step in the app (0 My CV ... ) -> the Journey row it is (skills, jobs, courses+CV)
export default function NoCv({ step, eyebrow, title, line, done = 0, cardTitle, action, children }) {
  const { job } = useCv();
  const reading = !done && job?.state === 'processing';

  return (
    <View>
      <FadeInUp>
        <Text style={styles.eyebrow}>{eyebrow}</Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.line}>{line}</Text>
      </FadeInUp>

      <FadeInUp delay={100} style={styles.block}>
        <Text style={styles.cardTitle}>{reading ? 'We are reading your CV' : cardTitle || 'First, add your CV'}</Text>
        <Journey here={step - 1} done={Math.max(0, done - 1)} />
        {children}
        <View style={styles.action}>
          {reading ? (
            <View style={styles.reading}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.readingText}>Reading your CV...</Text>
            </View>
          ) : (
            <Button title={action?.title || 'Upload your CV'} variant="ink" onPress={() => router.navigate(action?.href || '/')} />
          )}
        </View>
      </FadeInUp>
    </View>
  );
}

const styles = StyleSheet.create({
  eyebrow: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.4, color: colors.accent, marginTop: 12 },
  title: { fontFamily: font.extrabold, fontSize: 34, lineHeight: 40, color: colors.text, letterSpacing: -1, marginTop: 8 },
  line: { fontFamily: font.regular, fontSize: 16, lineHeight: 24, color: colors.muted, marginTop: 10 },
  block: { marginTop: 32 },
  cardTitle: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.4, color: colors.muted, textTransform: 'uppercase', marginBottom: 4 },
  action: { marginTop: 24 },
  reading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 16 },
  readingText: { fontFamily: font.semibold, fontSize: 16, color: colors.muted },
});
