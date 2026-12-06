/**
 * The four steps of the app as one quiet numbered list (premium minimalism:
 * no cards, no coloured circles - numbers, words and hairlines).
 * Used before a CV is uploaded: My CV (UploadCv) and the empty pages (NoCv).
 *
 *   <Journey />                    plain "how it works"
 *   <Journey here={2} done={1} />  marks this page's step and finished ones
 */
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, font } from '../theme';

export const JOURNEY = [
  ['Your skills', 'We read your CV and show the skills you already have.'],
  ['Jobs you are close to', 'Real tech jobs, and what each one still needs.'],
  ['Free courses', 'Close the gap before the job closes.'],
  ['Your ATS-ready CV', 'Made for each job you choose. Then you apply.'],
];

export default function Journey({ here = -1, done = 0 }) {
  return (
    <View>
      {JOURNEY.map(([title, sub], i) => {
        const isHere = i === here;
        const finished = i < done;
        return (
          <View key={title} style={[styles.row, i > 0 && styles.line]}>
            <View style={styles.numBox}>
              {finished ? (
                <Ionicons name="checkmark" size={18} color={colors.success} />
              ) : (
                <Text style={[styles.num, isHere && { color: colors.accent }]}>{String(i + 1).padStart(2, '0')}</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.titleRow}>
                <Text style={[styles.title, finished && { color: colors.muted }]}>{title}</Text>
                {isHere ? <Text style={styles.here}>YOU ARE HERE</Text> : null}
              </View>
              <Text style={styles.sub}>{sub}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 16, paddingVertical: 16 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  numBox: { width: 28, paddingTop: 1 },
  num: { fontFamily: font.bold, fontSize: 15, color: colors.faint, letterSpacing: 0.5 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontFamily: font.bold, fontSize: 16, lineHeight: 21, color: colors.text },
  here: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1, color: colors.accent },
  sub: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 2 },
});
