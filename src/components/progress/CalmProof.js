/**
 * Upload proof, calm - PREVIEW builds only (In progress and a job's own page). The store app keeps
 * ProofSheet. Owner 2026-12-14: "tidy up the upload section... make it look better... in the app".
 *
 *   <CalmProof visible job={shortlistEntry} courses={openCourses} start={key|null} onClose onDone={(name) => ...} />
 *
 * FEELING: "I did it - and it counts."
 * DESIGN: one thing on the page, your certificate. Choose it -> Upload proof -> done.
 *   - Links to your work wait behind one quiet line (optional, up to 3; they go on this job's CV).
 *   - Which course? is only asked when it wasn't opened from a course.
 * WOW: light sweeps down the certificate while we check it; then it turns into a green tick that says
 *   what is left - and after the last course, offers the ATS CV straight away.
 * TECHNOLOGY: useCv().uploadCertificate (the server reads the certificate: name + course), lib/safe-link.
 */
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Sheet from '../Sheet';
import { Button, Message, haptic } from '../ui';
import { FadeInUp } from '../motion';
import { pickCv } from '../cv/pickCv';
import { useCv } from '../../lib/cv-context';
import { MAX_LINKS, checkLink } from '../../lib/safe-link';
import { scoreWords } from '../leaderboard/score-words';
import { colors, font, radius } from '../../theme';

const NOTE_MAX = 140; // same limit as the server (plan-routes)
const EMPTY = { url: '', note: '' };
const PAPER_H = 168;

/** Light sweeping down the certificate while the server reads it. */
function Scan() {
  const [y] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(y, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [y]);
  return (
    <Animated.View pointerEvents="none" style={[styles.scan, { transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-60, PAPER_H] }) }] }]}>
      <LinearGradient colors={['rgba(0,132,252,0)', 'rgba(0,132,252,0.28)']} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

export default function CalmProof({ visible, job, courses, start, onClose, onDone }) {
  const { uploadCertificate } = useCv();
  const [key, setKey] = useState(null);
  const [file, setFile] = useState(null);
  const [links, setLinks] = useState([]); // [{ url, note }]; empty = the links part is closed
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [finished, setFinished] = useState(''); // the course's name, once accepted
  const [score, setScore] = useState(null); // leaderboard points for it, from the server

  // fresh every time it opens
  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setKey(start || (courses.length === 1 ? courses[0].key : null));
      setFile(null);
      setLinks([]);
      setError('');
      setFinished('');
    }
  }

  const course = courses.find((c) => c.key === key);
  const checked = links.map((l) => (l.url.trim() ? checkLink(l.url) : null));
  const badLink = checked.some((c) => c?.error);
  const chooseCourse = !start && courses.length > 1;
  const setLink = (i, change) => setLinks((ls) => ls.map((x, j) => (j === i ? { ...x, ...change } : x)));
  const remaining = courses.filter((c) => c.key !== key).length;
  const cvMade = !!job.plan?.cvGeneratedAt;

  async function choose() {
    setError('');
    try {
      const a = await pickCv();
      if (a) {
        haptic.tap();
        setFile(a);
      }
    } catch (e) {
      setError(e.message);
    }
  }

  async function upload() {
    setError('');
    setBusy(true);
    try {
      const r = await uploadCertificate(
        job.vacancyId,
        key,
        file,
        links.map((l, i) => (checked[i]?.url ? { url: checked[i].url, note: l.note.trim() } : null)).filter(Boolean),
      );
      if (r.accepted) {
        haptic.success();
        setFinished(course.name);
        setScore(r.score || null);
        onDone?.(course.name);
      } else {
        haptic.error();
        setError(r.reason || 'We could not accept this proof.');
      }
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (finished) {
    return (
      <Sheet visible={visible} onClose={onClose}>
        <FadeInUp style={styles.win}>
          <View style={styles.winTick}>
            <Ionicons name="checkmark" size={44} color="#fff" />
          </View>
          <Text style={styles.winTitle}>Well done!</Text>
          <Text style={styles.winText}>{`${finished} is on your CV.`}</Text>
          {scoreWords(score) ? <Text style={styles.winNext}>{scoreWords(score)}</Text> : null}
          <Text style={styles.winNext}>
            {remaining ? `${remaining} more ${remaining === 1 ? 'course' : 'courses'} to go for ${job.title}.` : `That was the last course for ${job.title}. Your ATS CV is next.`}
          </Text>
        </FadeInUp>
        {remaining ? (
          <Button title="Keep going" onPress={onClose} />
        ) : (
          <>
            <Button
              title={cvMade ? 'See my ATS CV' : 'Make my ATS CV'}
              icon={cvMade ? 'document-text' : 'sparkles'}
              onPress={() => {
                onClose();
                router.push(`/job-cv/${job.vacancyId}${cvMade ? '' : '?make=1'}`);
              }}
            />
            <Pressable onPress={onClose} style={styles.later} accessibilityRole="button">
              <Text style={styles.laterText}>Later</Text>
            </Pressable>
          </>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet visible={visible} onClose={busy ? undefined : onClose}>
      <Text style={styles.title}>{course && !chooseCourse ? `Finished ${course.name}?` : 'Which course did you finish?'}</Text>
      <Text style={styles.for}>{`For ${job.title}`}</Text>

      {chooseCourse ? (
        <View style={styles.list}>
          {courses.map((c) => {
            const on = c.key === key;
            return (
              <Pressable key={c.key} onPress={() => (haptic.select(), setKey(c.key))} disabled={busy} style={[styles.option, on && styles.optionOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
                <Text style={styles.optionText}>{c.name}</Text>
                <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={on ? colors.primary : colors.faint} />
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {/* the certificate: the one thing this page is about */}
      <Pressable
        onPress={choose}
        disabled={busy}
        style={({ pressed }) => [styles.paper, file && styles.paperOn, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={file ? `${file.name || 'Certificate'} chosen. Choose another` : 'Choose your certificate. PDF, Word file or photo'}
      >
        <View style={[styles.seal, file && styles.sealOn]}>
          <Ionicons name={file ? 'ribbon' : 'cloud-upload'} size={28} color={file ? '#fff' : colors.primary} />
        </View>
        <Text style={styles.paperTitle} numberOfLines={1} ellipsizeMode="middle">
          {file ? file.name || 'Your certificate' : 'Choose your certificate'}
        </Text>
        <Text style={styles.paperSub}>{busy ? 'Checking it. This can take a minute.' : file ? 'Tap to choose another' : 'PDF, Word or a photo, with your name on it'}</Text>
        {busy ? <Scan /> : null}
      </Pressable>

      {/* optional: links to your work, closed until asked for */}
      {links.map((l, i) => (
        <View key={i} style={styles.linkBox}>
          <View style={styles.linkRow}>
            <Ionicons name="link" size={18} color={checked[i]?.url ? colors.success : colors.faint} />
            <TextInput
              value={l.url}
              onChangeText={(t) => setLink(i, { url: t })}
              placeholder="github.com/your-name/project"
              placeholderTextColor={colors.faint}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={styles.input}
              editable={!busy}
              accessibilityLabel={`Link ${i + 1}`}
            />
            <Pressable onPress={() => setLinks((ls) => ls.filter((_, j) => j !== i))} disabled={busy} hitSlop={10} accessibilityRole="button" accessibilityLabel="Remove link">
              <Ionicons name="close-circle" size={20} color={colors.faint} />
            </Pressable>
          </View>
          {checked[i]?.error ? <Text style={styles.linkError}>{checked[i].error}</Text> : null}
          {/* what it shows: only once there is a good link; printed under it on the CV */}
          {checked[i]?.url ? (
            <TextInput
              value={l.note}
              onChangeText={(t) => setLink(i, { note: t })}
              placeholder="What does it show? (optional)"
              placeholderTextColor={colors.faint}
              maxLength={NOTE_MAX}
              style={[styles.input, styles.note]}
              editable={!busy}
              accessibilityLabel={`What link ${i + 1} shows (optional)`}
            />
          ) : null}
        </View>
      ))}
      {links.length < MAX_LINKS && !busy ? (
        <Pressable onPress={() => (haptic.select(), setLinks((ls) => [...ls, { ...EMPTY }]))} hitSlop={6} style={styles.addLink} accessibilityRole="button">
          <Ionicons name="add" size={17} color={colors.primary} />
          <Text style={styles.addLinkText}>{links.length ? 'Add another link' : 'Add a link to your work (optional)'}</Text>
        </Pressable>
      ) : null}

      <Message error={error} />
      <View style={{ marginTop: 14 }}>
        <Button title="Upload proof" loading={busy} disabled={!course || !file || badLink} onPress={upload} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: font.extrabold, fontSize: 20, lineHeight: 25, letterSpacing: -0.5, color: colors.text },
  for: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4 },
  list: { gap: 8, marginTop: 16 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, borderWidth: 1.5, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  optionOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  optionText: { flex: 1, fontFamily: font.semibold, fontSize: 14, color: colors.text },
  paper: { height: PAPER_H, marginTop: 20, borderRadius: radius.card, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.faint, backgroundColor: colors.field, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, overflow: 'hidden' },
  paperOn: { borderStyle: 'solid', borderColor: colors.primary, backgroundColor: colors.primarySoft },
  seal: { width: 56, height: 56, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg, marginBottom: 12 },
  sealOn: { backgroundColor: colors.primary },
  paperTitle: { fontFamily: font.bold, fontSize: 15, color: colors.text, maxWidth: '100%' },
  paperSub: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 4, textAlign: 'center' },
  scan: { position: 'absolute', left: 0, right: 0, top: 0, height: 60 },
  linkBox: { marginTop: 12, borderRadius: 10, backgroundColor: colors.field, paddingHorizontal: 14 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, minHeight: 48, fontFamily: font.medium, fontSize: 14, color: colors.text },
  note: { flex: 0, borderTopWidth: 1, borderTopColor: colors.border },
  linkError: { fontFamily: font.medium, fontSize: 13, color: colors.error, paddingBottom: 10 },
  addLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 46, marginTop: 6 },
  addLinkText: { fontFamily: font.semibold, fontSize: 14, color: colors.primary },
  win: { alignItems: 'center', paddingTop: 14, paddingBottom: 26 },
  winTick: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.success, marginBottom: 18 },
  winTitle: { fontFamily: font.extrabold, fontSize: 21, letterSpacing: -0.6, color: colors.text },
  winText: { fontFamily: font.semibold, fontSize: 15, lineHeight: 21, color: colors.text, textAlign: 'center', marginTop: 8 },
  winNext: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center', marginTop: 6 },
  later: { alignItems: 'center', justifyContent: 'center', minHeight: 48, marginTop: 4 },
  laterText: { fontFamily: font.semibold, fontSize: 14, color: colors.muted },
});
