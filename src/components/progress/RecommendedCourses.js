/**
 * Recommended courses for one job, right on its In progress card - adding
 * one is ONE tap (owner 2026-12-05: "the most powerful tool we have").
 *
 *   <RecommendedCourses job={shortlistEntry} onAdded={(name) => ...} />
 *
 *   RECOMMENDED FOR THIS JOB
 *   ★ Power BI            Optional · the advert lists this as a plus
 *     Power BI training · Microsoft Learn · Free              [ + Add ]
 *   ...
 *
 * Lists the job's skills you didn't add and the "give you an edge" courses
 * (server: GET /plan/:id/course-options). Tap + Add -> it joins this job
 * with a countdown and Upload proof. Optional - never locks CV or Apply.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCv } from '../../lib/cv-context';
import { showFutureCv } from '../../lib/future-cv';
import { haptic } from '../ui';
import { colors, font } from '../../theme';

export default function RecommendedCourses({ job, onAdded }) {
  const { loadCourseOptions, addJobCourse } = useCv();
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    loadCourseOptions(job.vacancyId)
      .then((o) => live && setList([...o.skipped, ...o.edge]))
      .catch(() => live && setList([]));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.vacancyId]);

  async function add(c) {
    setError('');
    setBusy(c.key);
    haptic.tap();
    try {
      await addJobCourse(job.vacancyId, c.name);
      haptic.success();
      setList((l) => l.filter((x) => x.key !== c.key));
      onAdded?.(c.name);
      showFutureCv(c.name); // first, the CV it will give you (locked)
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy('');
    }
  }

  if (list === null) return <ActivityIndicator color={colors.primary} style={{ marginTop: 16 }} />;

  if (!list.length) return error ? <Text style={styles.error}>{error}</Text> : null;

  return (
    <View style={styles.box}>
      {list.length ? (
        <>
          <View style={styles.head}>
            <Ionicons name="star" size={16} color="#B54708" />
            <Text style={styles.title}>RECOMMENDED FOR THIS JOB</Text>
          </View>
          <Text style={styles.intro}>Optional. One tap to add. Each one makes your CV stronger for this job.</Text>
          {list.map((c) => {
            const r = c.resources?.[0];
            return (
              <View key={c.key} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{c.name}</Text>
                  <Text style={styles.why}>{c.why}</Text>
                  {r ? (
                    <Text style={styles.course} numberOfLines={1} onPress={() => Linking.openURL(r.url).catch(() => {})}>
                      {`${r.title} · ${r.provider}${r.cost === 'free' ? ' · Free' : ''}`}
                    </Text>
                  ) : null}
                </View>
                <Pressable
                  onPress={() => add(c)}
                  disabled={!!busy}
                  style={({ pressed }) => [styles.add, pressed && { transform: [{ scale: 0.95 }] }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${c.name}`}
                >
                  {busy === c.key ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <>
                      <Ionicons name="add" size={16} color="#fff" />
                      <Text style={styles.addText}>Add</Text>
                    </>
                  )}
                </Pressable>
              </View>
            );
          })}
        </>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 16, backgroundColor: '#FFFAEB', borderRadius: 12, padding: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.2, color: '#B54708' },
  intro: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: '#344054', marginTop: 4, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#FEDF89' },
  name: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  why: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: '#B54708', marginTop: 1 },
  course: { fontFamily: font.semibold, fontSize: 13, color: colors.primary, marginTop: 4 },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minWidth: 76,
    justifyContent: 'center',
  },
  addText: { fontFamily: font.bold, fontSize: 14, color: '#fff' },
  error: { fontFamily: font.medium, fontSize: 13, color: colors.error, marginTop: 8 },
});
