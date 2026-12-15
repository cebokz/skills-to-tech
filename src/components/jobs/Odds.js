/**
 * One side of a job's odds: a small label over a word (Low / Fair / Good / Strong), with a 4-step
 * meter - the number of filled steps says the level, so colour never carries it alone.
 * Used on the Jobs cards (CalmJobs) and the job page (app/(app)/job-spec/[id].js). Levels: chance.js.
 */
import { StyleSheet, Text, View } from 'react-native';
import { CHANCE } from './chance';
import { colors, font } from '../../theme';

export default function Odds({ label, c }) {
  const level = [CHANCE.low, CHANCE.fair, CHANCE.good, CHANCE.strong].indexOf(c);
  return (
    <View style={styles.side} accessible accessibilityLabel={`${label}: ${c.word}`}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.word, { color: c.color }]}>{c.short}</Text>
      <View style={styles.meter}>
        {[0, 1, 2, 3].map((k) => (
          <View key={k} style={[styles.bit, k <= level && { backgroundColor: c.color }]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  side: { flex: 1 },
  label: { fontFamily: font.regular, fontSize: 12, color: colors.faint },
  word: { fontFamily: font.medium, fontSize: 19, lineHeight: 25, letterSpacing: -0.4, marginTop: 2 },
  meter: { flexDirection: 'row', gap: 3, marginTop: 8 },
  bit: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(23,26,32,0.1)' },
});
