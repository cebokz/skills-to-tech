/**
 * "Upload proof of completion" for a job on In progress (owner 2026-12-05).
 *
 *   <ProofSheet visible job={shortlistEntry} courses={openCourses} start={key|null}
 *               onClose onDone={(name) => ...} />
 *
 *   1  Which course is this proof for?   (skipped when there is only one, or
 *                                         when opened from a course's own button)
 *   2  Your certificate                  pick a PDF, Word file or photo
 *   3  Links (optional)                  GitHub, portfolio... up to 3, checked
 *                                         (each with an optional note: what it shows)
 *                                         as you type (lib/safe-link.js); they
 *                                         go on your CV for THIS job only
 *   Upload -> the server checks the certificate (name + course) -> done.
 */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Sheet from '../Sheet';
import { Button, Message, haptic } from '../ui';
import { pickCv } from '../cv/pickCv';
import { useCv } from '../../lib/cv-context';
import { MAX_LINKS, checkLink } from '../../lib/safe-link';
import { colors, font } from '../../theme';

const NOTE_MAX = 140; // same limit as the server (plan-routes)
const EMPTY = { url: '', note: '' };

export default function ProofSheet({ visible, job, courses, start, onClose, onDone }) {
  const { uploadCertificate } = useCv();
  const [key, setKey] = useState(null);
  const [file, setFile] = useState(null);
  const [links, setLinks] = useState([{ ...EMPTY }]); // [{ url, note }]
  const setLink = (i, change) => setLinks((ls) => ls.map((x, j) => (j === i ? { ...x, ...change } : x)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // fresh every time it opens
  useEffect(() => {
    if (!visible) return;
    setKey(start || (courses.length === 1 ? courses[0].key : null));
    setFile(null);
    setLinks([{ ...EMPTY }]);
    setError('');
    // only when it opens - not on every refresh of the course list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, start]);

  const course = courses.find((c) => c.key === key);
  const checked = links.map((l) => (l.url.trim() ? checkLink(l.url) : null));
  const badLink = checked.some((c) => c?.error);
  const chooseCourse = !start && courses.length > 1;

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
        onDone?.(course.name);
        onClose();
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

  return (
    <Sheet visible={visible} onClose={busy ? undefined : onClose}>
      <Text style={styles.title}>Upload proof of completion</Text>
      <Text style={styles.for}>{`For ${job.title} @ ${job.employer}`}</Text>

      {/* 1 - which course */}
      <Step n={1} title={chooseCourse ? 'Which course is this proof for?' : 'Course'} done={!!course} />
      {chooseCourse ? (
        <View style={styles.list}>
          {courses.map((c) => {
            const on = c.key === key;
            return (
              <Pressable
                key={c.key}
                onPress={() => (haptic.select(), setKey(c.key))}
                style={[styles.option, on && styles.optionOn]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
              >
                <View style={[styles.radio, on && styles.radioOn]}>{on ? <View style={styles.radioDot} /> : null}</View>
                <Text style={styles.optionText}>{c.name}</Text>
                {c.status === 'rejected' ? <Text style={styles.retry}>Try again</Text> : null}
              </Pressable>
            );
          })}
        </View>
      ) : course ? (
        <View style={[styles.option, styles.optionOn]}>
          <Ionicons name="school" size={18} color={colors.primary} />
          <Text style={styles.optionText}>{course.name}</Text>
        </View>
      ) : null}

      {/* 2 - the certificate */}
      <Step n={2} title="Your certificate" done={!!file} />
      <Pressable onPress={choose} disabled={busy} style={[styles.pick, file && styles.pickOn]} accessibilityRole="button">
        <Ionicons name={file ? 'document-attach' : 'cloud-upload-outline'} size={22} color={file ? '#067647' : colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.pickTitle} numberOfLines={1}>
            {file ? file.name || 'Certificate' : 'Choose your certificate'}
          </Text>
          <Text style={styles.pickSub}>{file ? 'Tap to choose another' : 'PDF, Word file or a photo. Your name must be on it.'}</Text>
        </View>
      </Pressable>

      {/* 3 - optional links */}
      <Step n={3} title="Links (optional)" done={checked.some((c) => c?.url)} />
      <Text style={styles.hint}>Show your work, e.g. GitHub or a project you built. We put these on your CV for this job.</Text>
      {links.map((l, i) => (
        <View key={i} style={{ marginTop: 8 }}>
          <View style={[styles.inputRow, checked[i]?.error && { borderColor: colors.error }, checked[i]?.url && { borderColor: colors.success }]}>
            <Ionicons name="link" size={18} color={colors.faint} />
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
            />
            {checked[i]?.url ? <Ionicons name="checkmark-circle" size={18} color={colors.success} /> : null}
            {links.length > 1 ? (
              <Pressable onPress={() => setLinks((ls) => ls.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel="Remove link">
                <Ionicons name="close-circle" size={18} color={colors.faint} />
              </Pressable>
            ) : null}
          </View>
          {checked[i]?.error ? <Text style={styles.linkError}>{checked[i].error}</Text> : null}
          {/* optional: what the link shows - printed under it on the CV */}
          <TextInput
            value={l.note}
            onChangeText={(t) => setLink(i, { note: t })}
            placeholder="What is this link about? (optional)"
            placeholderTextColor={colors.faint}
            maxLength={NOTE_MAX}
            multiline
            style={styles.note}
            editable={!busy}
            accessibilityLabel={`Description for link ${i + 1} (optional)`}
          />
          {l.note.length > NOTE_MAX - 30 ? <Text style={styles.noteCount}>{`${l.note.length}/${NOTE_MAX}`}</Text> : null}
        </View>
      ))}
      {links.length < MAX_LINKS ? (
        <Pressable onPress={() => setLinks((ls) => [...ls, { ...EMPTY }])} style={styles.addLink} hitSlop={6}>
          <Ionicons name="add" size={16} color={colors.primary} />
          <Text style={styles.addLinkText}>Add another link</Text>
        </Pressable>
      ) : null}

      <Message error={error} />
      <View style={{ marginTop: 16 }}>
        <Button
          title={busy ? 'Checking your proof...' : 'Upload proof'}
          icon="checkmark-done"
          loading={busy}
          disabled={!course || !file || badLink}
          onPress={upload}
        />
      </View>
      {busy ? (
        <View style={styles.wait}>
          <ActivityIndicator size="small" color={colors.muted} />
          <Text style={styles.waitText}>We are reading your certificate. This takes up to a minute.</Text>
        </View>
      ) : null}
    </Sheet>
  );
}

function Step({ n, title, done }) {
  return (
    <View style={styles.step}>
      <View style={[styles.stepNum, done && { backgroundColor: colors.success }]}>
        {done ? <Ionicons name="checkmark" size={14} color="#fff" /> : <Text style={styles.stepNumText}>{n}</Text>}
      </View>
      <Text style={styles.stepTitle}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: font.extrabold, fontSize: 17, color: colors.text },
  for: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 2 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 20, marginBottom: 8 },
  stepNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontFamily: font.bold, fontSize: 12, color: '#fff' },
  stepTitle: { fontFamily: font.bold, fontSize: 14, color: colors.text },
  list: { gap: 8 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  optionOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  optionText: { flex: 1, fontFamily: font.semibold, fontSize: 14, color: colors.text },
  retry: { fontFamily: font.semibold, fontSize: 12, color: '#B54708' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#C8D0DC', alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    borderRadius: 10,
    padding: 14,
  },
  pickOn: { borderStyle: 'solid', borderColor: colors.success, backgroundColor: colors.successSoft },
  pickTitle: { fontFamily: font.bold, fontSize: 14, color: colors.text },
  pickSub: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 2 },
  hint: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: colors.field,
  },
  input: { flex: 1, fontFamily: font.medium, fontSize: 14, color: colors.text, paddingVertical: 12 },
  note: {
    marginTop: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    minHeight: 44,
    backgroundColor: colors.bg,
    fontFamily: font.regular,
    fontSize: 14,
    lineHeight: 19,
    color: colors.text,
    textAlignVertical: 'top',
  },
  noteCount: { fontFamily: font.medium, fontSize: 12, color: colors.faint, textAlign: 'right', marginTop: 4 },
  linkError: { fontFamily: font.medium, fontSize: 13, color: colors.error, marginTop: 4 },
  addLink: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10 },
  addLinkText: { fontFamily: font.bold, fontSize: 14, color: colors.primary },
  wait: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 10 },
  waitText: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
});
