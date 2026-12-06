/**
 * ATS checklist for a SHORTLISTED job - opened from its card on In progress.
 *
 * FEELING: certainty - "I know exactly what the employer's system checks,
 * what I already have, and the one or two things I still need. And there's
 * a clear way to close each gap before the deadline."
 *
 * TECHNOLOGY (server/plan-routes.js)
 *   - ATS match: "You match 2 of 4" - one bar segment per required item
 *     (ink = you have it from your CV, green = certificate added, grey = needed)
 *   - YOU HAVE THIS: requirements your CV already shows
 *   - YOU NEED THIS: one card per missing skill -
 *       1. Take a free course (sourced, verified links + hours)
 *       2. Upload your certificate of completion (PDF / photo) - it's read and
 *          checked; accepted -> the skill joins your Baseline and the course is
 *          added to Certifications on your CV (ATS-optimised CV)
 *     with the date it must be done by (learning deadline before closing)
 *   - Make sure your CV shows: items an ATS may screen on that we can't learn for you
 *   - Apply on the job site (always the original advert)
 *
 * WOW: on open the ATS bar fills segment by segment with a soft haptic; when a
 * certificate is accepted its segment turns green, the count ticks up, and a
 * success haptic + "Added to your CV" lands on the card.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useCv } from '../../../lib/cv-context';
import { Button, Message, haptic } from '../../../components/ui';
import { FadeInUp } from '../../../components/motion';
import { pickCv } from '../../../components/cv/pickCv';
import { colors, font, shadow } from '../../../theme';
import ScreenHeader from '../../../components/ScreenHeader';

const fmt = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });

/** One segment per required item; fills left to right on open. */
function AtsBar({ have, certified, total }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 900, delay: 250, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(
      ({ finished }) => finished && haptic.tap(),
    );
  }, [v, have, certified]);
  return (
    <View style={styles.segs}>
      {Array.from({ length: total }).map((_, i) => {
        const color = i < have ? colors.text : i < have + certified ? colors.success : null;
        const at = (i + 1) / Math.max(total, 1);
        return (
          <View key={i} style={styles.seg}>
            {color ? (
              <Animated.View
                style={[
                  styles.segFill,
                  { backgroundColor: color, opacity: v.interpolate({ inputRange: [Math.max(0, at - 0.25), at], outputRange: [0, 1], extrapolate: 'clamp' }) },
                ]}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const STATUS = {
  needed: { text: 'Needed', bg: '#FFF6E8', fg: '#B54708', icon: 'alert-circle' },
  rejected: { text: 'Not accepted', bg: colors.errorSoft, fg: colors.error, icon: 'close-circle' },
  certified: { text: 'Certificate added', bg: colors.successSoft, fg: '#067647', icon: 'checkmark-circle' },
  have: { text: 'In your skills', bg: colors.field, fg: colors.text, icon: 'checkmark-circle' },
};

function NeedCard({ n, deadline, onUpload, busy }) {
  const s = STATUS[n.status] || STATUS.needed;
  const done = n.status === 'certified' || n.status === 'have';
  return (
    <View style={[styles.need, shadow.card, done && styles.needDone]}>
      <View style={styles.needTop}>
        <Text style={styles.needName}>{n.name}</Text>
        <View style={[styles.pill, { backgroundColor: s.bg }]}>
          <Ionicons name={s.icon} size={14} color={s.fg} />
          <Text style={[styles.pillText, { color: s.fg }]}>{s.text}</Text>
        </View>
      </View>
      {n.forRequirement ? <Text style={styles.forReq}>{`The job asks for: ${n.forRequirement}`}</Text> : null}

      {done ? (
        <View style={styles.doneRow}>
          <Ionicons name="document-text" size={16} color="#067647" />
          <Text style={styles.doneText}>
            {n.status === 'certified' ? `Added to your CV: ${n.certificate?.courseTitle || n.name}` : 'Already in your skills - it shows on your CV.'}
          </Text>
        </View>
      ) : (
        <>
          {/* Step 1 */}
          <Text style={styles.step}>1 · TAKE A FREE COURSE</Text>
          {n.resources?.length ? (
            n.resources.map((r) => (
              <Pressable
                key={r.url}
                onPress={() => {
                  haptic.tap();
                  Linking.openURL(r.url).catch(() => {});
                }}
                style={({ pressed }) => [styles.course, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="play-circle" size={22} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.courseTitle} numberOfLines={2}>
                    {r.title}
                  </Text>
                  <Text style={styles.courseMeta}>
                    {[r.provider, 'free', n.hours?.expected ? `about ${n.hours.expected} hours` : ''].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Ionicons name="open-outline" size={16} color={colors.faint} />
              </Pressable>
            ))
          ) : (
            <Text style={styles.muted}>Any free course that ends with a certificate of completion will do.</Text>
          )}

          {/* Step 2 */}
          <Text style={[styles.step, { marginTop: 16 }]}>2 · UPLOAD YOUR CERTIFICATE</Text>
          {n.status === 'rejected' && n.certificate?.reason ? <Text style={styles.reject}>{n.certificate.reason}</Text> : null}
          <Pressable
            onPress={() => onUpload(n)}
            disabled={busy}
            style={({ pressed }) => [styles.upload, pressed && { opacity: 0.85 }, busy && { opacity: 0.7 }]}
          >
            {busy ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name="cloud-upload-outline" size={18} color="#fff" />}
            <Text style={styles.uploadText}>
              {busy ? 'Reading your certificate...' : n.status === 'rejected' ? 'Upload another certificate' : 'Upload certificate of completion'}
            </Text>
          </Pressable>
          <Text style={styles.due}>{`Before ${fmt(deadline)} · we add it to your CV for this job's ATS`}</Text>
        </>
      )}
    </View>
  );
}

export default function Plan() {
  const { id } = useLocalSearchParams();
  const { loadPlan, uploadCertificate } = useCv();
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyKey, setBusyKey] = useState('');

  const load = useCallback(
    () =>
      loadPlan(id)
        .then(setPlan)
        .catch((e) => setError(e.message)),
    [id, loadPlan],
  );
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function onUpload(n) {
    setError('');
    setNotice('');
    try {
      const asset = await pickCv(); // PDF, Word or photo
      if (!asset) return;
      haptic.tap();
      setBusyKey(n.key);
      const r = await uploadCertificate(id, n.key, asset);
      setPlan(r.plan);
      if (r.accepted) {
        haptic.success();
        setNotice(`${n.name} is now on your CV.`);
      } else {
        haptic.error();
      }
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusyKey('');
    }
  }

  const certified = plan ? plan.need.filter((n) => n.status === 'certified' || n.status === 'have').length : 0;
  const allDone = plan && plan.ats.met === plan.ats.total;
  const city = plan?.job.location?.city || '';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="ATS checklist" fallback="/progress" />

      {!plan ? (
        error ? (
          <View style={{ padding: 20 }}>
            <Message error={error} />
            <Button title="Try again" onPress={() => (setError(''), load())} />
          </View>
        ) : (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 60 }} />
        )
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <FadeInUp>
            <Text style={styles.eyebrow}>ATS CHECKLIST</Text>
            <Text style={styles.title}>{plan.job.title}</Text>
            <Text style={styles.employer}>{[plan.job.employer, city].filter(Boolean).join(' · ')}</Text>
          </FadeInUp>

          {/* ATS match */}
          <FadeInUp delay={80} style={[styles.meter, shadow.card]}>
            <View style={styles.meterTop}>
              <Text style={styles.meterBig}>
                {plan.ats.met}
                <Text style={styles.meterOf}>{` of ${plan.ats.total}`}</Text>
              </Text>
              <Text style={styles.meterDays}>{`${plan.daysLeft} ${plan.daysLeft === 1 ? 'day' : 'days'} left`}</Text>
            </View>
            <Text style={styles.meterLabel}>{allDone ? 'Your CV now covers every required skill.' : 'required skills on your CV for this job'}</Text>
            <AtsBar have={plan.have.length} certified={certified} total={plan.ats.total} />
            <View style={styles.legend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: colors.text }]} />
                <Text style={styles.legendText}>From your CV</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: colors.success }]} />
                <Text style={styles.legendText}>Certificate added</Text>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: '#E3E8F2' }]} />
                <Text style={styles.legendText}>Needed</Text>
              </View>
            </View>
          </FadeInUp>

          <Message error={error} success={notice} />

          {/* You need this */}
          {plan.need.length ? (
            <FadeInUp delay={140}>
              <Text style={styles.h2}>{`YOU NEED THIS · ${plan.need.length - certified} LEFT`}</Text>
              <View style={{ gap: 14 }}>
                {plan.need.map((n) => (
                  <NeedCard key={n.key} n={n} deadline={plan.job.learningDeadline} onUpload={onUpload} busy={busyKey === n.key} />
                ))}
              </View>
            </FadeInUp>
          ) : null}

          {/* You have this */}
          <FadeInUp delay={200}>
            <Text style={styles.h2}>YOU HAVE THIS</Text>
            <View style={styles.list}>
              {plan.have.length ? (
                plan.have.map((h, i) => (
                  <View key={i} style={[styles.haveRow, i < plan.have.length - 1 && styles.rowLine]}>
                    <Ionicons name="checkmark-circle" size={20} color={colors.text} style={{ marginTop: 1 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.haveText}>{h.requirement}</Text>
                      {h.why ? (
                        <Text style={styles.haveWhy} numberOfLines={2}>
                          {h.why}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ))
              ) : (
                <Text style={[styles.muted, { padding: 16 }]}>Your CV doesn't show the required items yet - the skills above close the gap.</Text>
              )}
            </View>
          </FadeInUp>

          {plan.toConfirm.length ? (
            <FadeInUp delay={240}>
              <Text style={styles.h2}>MAKE SURE YOUR CV SHOWS</Text>
              <View style={[styles.list, { padding: 16, gap: 8 }]}>
                {plan.toConfirm.map((t, i) => (
                  <Text key={i} style={styles.confirm}>{`•  ${t}`}</Text>
                ))}
              </View>
            </FadeInUp>
          ) : null}

          <FadeInUp delay={280} style={{ marginTop: 28, gap: 10 }}>
            {plan.job.applyUrl ? (
              <Button
                title="Apply on the job site"
                icon="open-outline"
                variant={allDone ? 'primary' : 'secondary'}
                onPress={() => Linking.openURL(plan.job.applyUrl).catch(() => {})}
              />
            ) : null}
            <Text style={styles.small}>{`Applications close ${fmt(plan.job.closingDate)}. Share your updated CV from My CV.`}</Text>
          </FadeInUp>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 20, paddingTop: 4, paddingBottom: 60 },
  eyebrow: { fontFamily: font.bold, fontSize: 12, letterSpacing: 1.6, color: colors.accent },
  title: { fontFamily: font.extrabold, fontSize: 28, lineHeight: 34, color: colors.text, letterSpacing: -0.6, marginTop: 6 },
  employer: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4 },

  meter: {
    backgroundColor: colors.bg,
    borderRadius: 22,
    padding: 20,
    marginTop: 22,
    marginBottom: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  meterTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  meterBig: { fontFamily: font.extrabold, fontSize: 40, lineHeight: 44, color: colors.text, letterSpacing: -1.5 },
  meterOf: { fontFamily: font.bold, fontSize: 20, color: colors.faint, letterSpacing: -0.4 },
  meterDays: { fontFamily: font.semibold, fontSize: 13, color: colors.muted },
  meterLabel: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 2 },
  segs: { flexDirection: 'row', gap: 4, marginTop: 16 },
  seg: { flex: 1, height: 10, borderRadius: 5, backgroundColor: '#E3E8F2', overflow: 'hidden' },
  segFill: { ...StyleSheet.absoluteFillObject, borderRadius: 5 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontFamily: font.medium, fontSize: 12, color: colors.muted },

  h2: { fontFamily: font.bold, fontSize: 12, letterSpacing: 1.2, color: colors.muted, marginTop: 28, marginBottom: 12 },

  need: { backgroundColor: colors.bg, borderRadius: 22, padding: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  needDone: { borderColor: '#ABEFC6' },
  needTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  needName: { flex: 1, fontFamily: font.extrabold, fontSize: 20, lineHeight: 25, color: colors.text, letterSpacing: -0.3 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontFamily: font.bold, fontSize: 11 },
  forReq: { fontFamily: font.medium, fontSize: 13, lineHeight: 19, color: colors.muted, marginTop: 6 },
  step: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.4, color: colors.faint, marginTop: 16, marginBottom: 8 },
  course: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.canvas, borderRadius: 14, padding: 12, marginBottom: 8 },
  courseTitle: { fontFamily: font.bold, fontSize: 14, color: colors.text },
  courseMeta: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 2 },
  upload: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.text, borderRadius: 999, paddingVertical: 14 },
  uploadText: { fontFamily: font.bold, fontSize: 15, color: '#fff' },
  due: { fontFamily: font.medium, fontSize: 12, color: colors.muted, textAlign: 'center', marginTop: 8 },
  reject: { fontFamily: font.medium, fontSize: 13, lineHeight: 19, color: colors.error, marginBottom: 10 },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, backgroundColor: colors.successSoft, borderRadius: 12, padding: 12 },
  doneText: { flex: 1, fontFamily: font.semibold, fontSize: 14, color: '#067647' },

  list: { backgroundColor: colors.bg, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  haveRow: { flexDirection: 'row', gap: 10, padding: 14 },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  haveText: { fontFamily: font.semibold, fontSize: 15, lineHeight: 21, color: colors.text },
  haveWhy: { fontFamily: font.regular, fontSize: 13, lineHeight: 19, color: colors.muted, marginTop: 4 },
  confirm: { fontFamily: font.medium, fontSize: 14, lineHeight: 21, color: '#344054' },
  muted: { fontFamily: font.regular, fontSize: 14, lineHeight: 21, color: colors.muted },
  small: { fontFamily: font.regular, fontSize: 13, color: colors.faint, textAlign: 'center' },
});
