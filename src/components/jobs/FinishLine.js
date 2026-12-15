/**
 * "When you're done with these courses you'll have X of Y" - owner 2026-12-13: manage expectations,
 * be honest that some things (a degree, years of experience) can't be fixed before the job closes,
 * and that's fine - but leave people pumped, not deflated.
 *
 * FEELING: "I can see exactly where I'll land - and it's good enough to go for it."
 * Bar: green = have now, blue = what the courses add, grey = can't be fixed in time.
 * Words: never fake stats; adverts are wish lists, every course also counts for the next job.
 */
import { StyleSheet, Text, View } from 'react-native';
import { colors, font } from '../../theme';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function finishWords({ now, will, of, courses }) {
  const left = Math.max(0, of - will);
  const ratio = of ? will / of : 0;
  const head = courses
    ? `When you finish ${courses === 1 ? 'this course' : `these ${courses} courses`}, you’ll have ${will} of ${of} must-haves`
    : `You have ${will} of ${of} must-haves`;
  let cheer;
  if (!left) cheer = 'That’s every must-have. You’ll be a strong candidate - go get it!';
  else if (ratio >= 0.6) cheer = 'Job adverts are a wish list. Plenty of people are hired without ticking every box, and this is a strong application. Go for it!';
  else cheer = 'It’s a stretch, and that’s okay. Apply anyway - and every course here counts for the next job too. You’re building real momentum.';
  return { head, cheer, left, gained: Math.max(0, will - now) };
}

/** short form for hero cards: "After 2 courses: 4 of 5 must-haves" */
export const finishShort = ({ will, of, courses }) => (courses ? `After ${plural(courses, 'course', 'courses')}: ${will} of ${of} must-haves` : null);

export default function FinishLine({ now = 0, will = 0, of = 0, courses = 0, outOfReach = [] }) {
  if (!of) return null;
  const w = finishWords({ now, will, of, courses });
  const total = Math.min(of, 12);
  return (
    <View style={styles.box}>
      <View style={styles.headRow}>
        <Text style={styles.head}>{w.head}</Text>
      </View>
      <View style={styles.bar}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={[styles.seg, { backgroundColor: i < now ? colors.text : i < will ? colors.primary : 'rgba(23,26,32,0.12)' }]} />
        ))}
      </View>
      <View style={styles.legend}>
        {now ? <Text style={[styles.key, { color: colors.text }]}>{`● ${now} now`}</Text> : null}
        {w.gained ? <Text style={[styles.key, { color: colors.primary }]}>{`● +${w.gained} from courses`}</Text> : null}
        {w.left ? <Text style={[styles.key, { color: colors.muted }]}>{`● ${w.left} not in time`}</Text> : null}
      </View>
      {w.left && outOfReach.length ? (
        <Text style={styles.reach}>
          {`${outOfReach.slice(0, 2).join(' and ')}${outOfReach.length > 2 ? ` and ${outOfReach.length - 2} more` : ''} can’t be done before this job closes (or you may already have ${outOfReach.length === 1 ? 'it' : 'them'} - check). That’s fine.`}
        </Text>
      ) : null}
      <View style={styles.cheerRow}>
        <Text style={styles.cheer}>{w.cheer}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { paddingVertical: 4, marginBottom: 18 },
  headRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  head: { flex: 1, fontFamily: font.bold, fontSize: 15, lineHeight: 20, color: colors.text },
  bar: { flexDirection: 'row', gap: 4, marginTop: 12 },
  seg: { flex: 1, height: 3, borderRadius: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 },
  key: { fontFamily: font.semibold, fontSize: 12 },
  reach: { fontFamily: font.regular, fontSize: 14, lineHeight: 19, color: colors.muted, marginTop: 10 },
  cheerRow: { flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'flex-start' },
  cheer: { flex: 1, fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: colors.muted },
});
