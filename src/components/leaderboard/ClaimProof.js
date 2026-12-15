/**
 * "Upload a certificate" from the leaderboard (owner 2026-12-15: "add a chevron under the points
 * explanation... the moment you click it, it asks you for which in-progress course you are claiming,
 * then shows you all your in-progress courses and you click exactly").
 *
 *   <ClaimProof visible onClose />
 *
 * Step 1 (this sheet): everything still in progress, each with its points -
 *   free certificates and badges you picked on Free certs (lib/cert-goals)  +5 / +3
 *   courses for the jobs on In progress (useCv().shortlist, not done yet)   +2
 * Step 2: the same upload sheets as In progress - CertProof or CalmProof - with the AI check.
 * Says up front that only certificates completed since the competition started count.
 */
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Sheet from '../Sheet';
import { haptic } from '../ui';
import CalmProof from '../progress/CalmProof';
import CertProof from '../progress/CertProof';
import { useCertGoals } from '../../lib/cert-goals';
import { useCv } from '../../lib/cv-context';
import { colors, font } from '../../theme';

const isDone = (n) => n.status === 'certified' || n.status === 'have'; // same as In progress
const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long' });

export default function ClaimProof({ visible, onClose, points, startsOn }) {
  const { goals } = useCertGoals();
  const { shortlist } = useCv();
  const [cert, setCert] = useState(null); // a goal
  const [course, setCourse] = useState(null); // { vacancyId, key }

  const certs = goals.filter((g) => g.certificate?.status !== 'accepted');
  const courses = (shortlist || []).flatMap((j) => (j.plan?.need || []).filter((n) => !isDone(n) && !n.edge).map((n) => ({ job: j, n })));
  const job = course && (shortlist || []).find((j) => j.vacancyId === course.vacancyId);
  const P = { Certification: points?.cert ?? 5, Badge: points?.badge ?? 3, course: points?.course ?? 2 };

  const pickCert = (g) => (haptic.tap(), onClose(), setCert(g));
  const pickCourse = (j, n) => (haptic.tap(), onClose(), setCourse({ vacancyId: j.vacancyId, key: n.key }));

  return (
    <>
      <Sheet visible={visible} onClose={onClose}>
        <Text style={styles.title}>Which one are you claiming?</Text>
        <Text style={styles.sub}>{`Only certificates completed${startsOn ? ` on or after ${day(startsOn)}` : ' since the competition started'} count. AI checks each one.`}</Text>

        {certs.length || courses.length ? (
          <ScrollView style={{ maxHeight: 420, marginTop: 12 }} showsVerticalScrollIndicator={false}>
            {certs.map((g) => (
              <Item key={g.id} icon="ribbon-outline" name={g.name} sub={[g.provider, g.kind === 'Badge' ? 'Free badge' : 'Free certification'].filter(Boolean).join(' · ')} pts={P[g.kind] || 5} onPress={() => pickCert(g)} />
            ))}
            {courses.map(({ job: j, n }) => (
              <Item key={`${j.vacancyId}-${n.key}`} icon="school-outline" name={n.name} sub={`Course for ${j.title}`} pts={P.course} onPress={() => pickCourse(j, n)} />
            ))}
          </ScrollView>
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Nothing in progress yet. Pick a free certificate, or a job and its courses, first.</Text>
            <Pressable onPress={() => (onClose(), router.push('/certs'))} style={styles.link} accessibilityRole="button">
              <Text style={styles.linkText}>Free certs</Text>
              <Ionicons name="chevron-forward" size={15} color={colors.primary} />
            </Pressable>
            <Pressable onPress={() => (onClose(), router.navigate('/goal'))} style={styles.link} accessibilityRole="button">
              <Text style={styles.linkText}>Jobs</Text>
              <Ionicons name="chevron-forward" size={15} color={colors.primary} />
            </Pressable>
          </View>
        )}
      </Sheet>

      <CertProof goal={cert} onClose={() => setCert(null)} />
      {job ? <CalmProof visible job={job} courses={(job.plan?.need || []).filter((n) => !isDone(n))} start={course.key} onClose={() => setCourse(null)} /> : null}
    </>
  );
}

/** One thing to claim: what it is, its points, and the blue circle-chevron (the only button). */
function Item({ icon, name, sub, pts, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.item, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={`${name}. ${sub}. ${pts} points. Upload proof`}>
      <Ionicons name={icon} size={18} color={colors.text} />
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.itemSub}>{`${sub} · +${pts}`}</Text>
      </View>
      <View style={styles.go}>
        <Ionicons name="chevron-forward" size={16} color="#fff" />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: font.semibold, fontSize: 21, lineHeight: 26, letterSpacing: -0.5, color: colors.text },
  sub: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 6 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(23,26,32,0.1)' },
  name: { fontFamily: font.medium, fontSize: 15, color: colors.text },
  itemSub: { fontFamily: font.regular, fontSize: 12, color: colors.muted, marginTop: 2 },
  go: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  empty: { marginTop: 16, gap: 4 },
  emptyText: { fontFamily: font.regular, fontSize: 15, lineHeight: 21, color: colors.text, marginBottom: 6 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  linkText: { fontFamily: font.medium, fontSize: 15, color: colors.primary },
});
