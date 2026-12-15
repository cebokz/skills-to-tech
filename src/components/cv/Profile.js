/**
 * My CV - the CV presented as a document you could hand to an employer.
 *
 * FEELING: pride - "this is me at my best, and it's ready to send."
 *
 * TECHNOLOGY that delivers it
 *   - a real-document layout (CvDocument): standard CV order, quiet type,
 *     hairlines, dates right-aligned - no app chrome on the document
 *   - honest content only: AI-written CV summary from CV facts; Key skills =
 *     established or user-confirmed baseline skills
 *   - one solid sheet, like the printed page (owner 2026-12-14: premium and stable)
 *   - app controls kept below and off the document
 *   - This is the MASTER CV. Share opens "Send your master CV" (cv/ShareCv):
 *     PDF (recommended) or Word in our ATS-ready layout (cvHtml.js /
 *     server export-routes.js), on WhatsApp, to a friend, or saved.
 *
 * WOW
 *   1. On open, a blue line draws itself under your name (light
 *      haptic) and "Ready to share ✓" appears by the Share button.
 * */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { ask } from '../Ask';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useCv, viewSkills } from '../../lib/cv-context';
import { useAuth } from '../../lib/auth-context';
import { Button, Message, haptic } from '../ui';
import { FadeInUp } from '../motion';
import ReadingCv from './ReadingCv';
import CvDocument from './CvDocument';
import Sheet from '../Sheet';
import ShareCv from './ShareCv';
import { pickCv } from './pickCv';
import { colors, font } from '../../theme';

const RANK = { 'Directly reported': 0, 'User reported': 1, 'Reasonably derived': 2, 'Requires confirmation': 3 };

function Action({ icon, label, onPress, danger, busy }) {
  return (
    <Pressable
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      disabled={busy}
      style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name={icon} size={20} color={danger ? colors.error : colors.text} />
      <Text style={[styles.actionText, danger && { color: colors.error }]}>{busy ? 'Please wait...' : label}</Text>
    </Pressable>
  );
}

export default function Profile() {
  const { cv, baseline, job, upload, setPhoto, removeCv, shortlist = [], chasing = [] } = useCv();
  const { user } = useAuth();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [preview, setPreview] = useState(false);

  // Motion values for the opening moment
  const settle = useRef(new Animated.Value(0)).current; // top sheet lands
  const underline = useRef(new Animated.Value(0)).current; // line under the name
  const ready = useRef(new Animated.Value(0)).current; // "Ready to share"

  useEffect(() => {
    Animated.sequence([
      Animated.timing(settle, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(underline, { toValue: 1, duration: 520, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (!finished) return;
      haptic.tap();
      Animated.spring(ready, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 0 }).start();
    });
  }, [settle, underline, ready]);

  const p = cv.profile;
  const name = p.fullName || user?.displayName || '';
  const skills = useMemo(
    () =>
      viewSkills(baseline)
        .established.slice()
        .sort((a, b) => (b.confirmed ? 1 : 0) - (a.confirmed ? 1 : 0) || RANK[a.attributionStatus] - RANK[b.attributionStatus])
        .map((s) => s.displayName)
        .slice(0, 16),
    [baseline],
  );
  const doc = { profile: p, name, photo: cv.photo, skills };

  const run = async (label, fn) => {
    setError('');
    setBusy(label);
    try {
      await fn();
      return true;
    } catch (e) {
      haptic.error();
      setError(e.message);
      return false;
    } finally {
      setBusy('');
    }
  };

  async function onPhoto() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.6, base64: true });
    if (res.canceled || !res.assets?.[0]?.base64) return;
    if (await run('photo', () => setPhoto(res.assets[0].base64))) haptic.success();
  }

  async function onReplace() {
    setError('');
    try {
      const asset = await pickCv();
      if (!asset) return;
      setReplacing(true);
      await upload(asset);
      haptic.success();
      router.navigate({ pathname: '/baseline', params: { fresh: '1' } }); // new CV -> "here is your baseline"
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setReplacing(false);
    }
  }

  function onDelete() {
    // Jobs are matched from the CV, so deleting it also clears In progress:
    // shortlisted jobs (with their checklists) and the skills added for them.
    const jobs = shortlist.length;
    const skills = chasing.filter((c) => c.vacancyId).length;
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    const lost = [jobs && plural(jobs, 'shortlisted job'), skills && plural(skills, 'skill')].filter(Boolean).join(' and ');
    const title = lost ? 'You will lose your progress' : 'Delete your CV?';
    const message = lost
      ? `Your jobs are matched from your CV, so deleting it also removes your ${lost} on In progress, including any certificates you added to them. This can't be undone.

Your CV, profile and skills baseline will be deleted too. Are you sure?`
      : "Your CV, profile and skills baseline will be deleted. You'll need to upload your CV again.";
    ask(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: lost ? 'Delete anyway' : 'Delete', style: 'destructive', onPress: () => run('delete', removeCv) },
    ]);
  }

  if (replacing || job?.state === 'processing') return <ReadingCv fileName={job?.fileName} step={job?.step} />;

  return (
    <View>
      <Message error={error} />

      {/* The paper stack */}
      <View style={styles.stack}>
        <Animated.View
          style={[
            styles.sheet,
            {
              opacity: settle,
              transform: [
                { translateY: settle.interpolate({ inputRange: [0, 1], outputRange: [-4, 0] }) },
              ],
            },
          ]}
        >
          <CvDocument {...doc} onPhoto={onPhoto} underline={underline} />
        </Animated.View>
      </View>

      {/* App controls - outside the document */}
      <View style={{ marginTop: 20 }}>
        <Button
          title="Share my CV"
          icon="share-outline"
          onPress={() => {
            haptic.tap();
            setPreview(true);
          }}
        />
        <Animated.View
          style={[styles.readyRow, { opacity: ready, transform: [{ translateY: ready.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }]}
        >
          <Ionicons name="checkmark-circle" size={16} color={colors.primary} />
          <Text style={styles.readyText}>Ready to send - PDF or Word, on WhatsApp or any app</Text>
        </Animated.View>
      </View>

      <FadeInUp delay={600} style={styles.actions}>
        <Action icon="camera-outline" label="Change photo" onPress={onPhoto} busy={busy === 'photo'} />
        <Action icon="refresh-outline" label="Upload a new CV" onPress={onReplace} />
        <Action icon="trash-outline" label="Delete my CV" danger onPress={onDelete} busy={busy === 'delete'} />
      </FadeInUp>

      {cv.uploadedAt ? (
        <Text style={styles.meta}>
          {`From ${cv.fileName} · ${new Date(cv.uploadedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`}
        </Text>
      ) : null}

      {/* Send: the same panel as each job's tailored CV (cv/ShareCv) */}
      <Sheet visible={preview} onClose={() => setPreview(false)}>
        <Text style={styles.sheetTitle}>Send your master CV</Text>
        <Text style={styles.sheetSub}>
          Your CV in our standard layout that job websites (ATS) can read. For a CV made for one job, open that job on In progress.
        </Text>
        <ShareCv profile={p} name={name} skills={skills} />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  sheetTitle: { fontFamily: font.extrabold, fontSize: 17, color: colors.text },
  sheetSub: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 4, marginBottom: 16 },
  stack: { position: 'relative' },
  sheet: {
    backgroundColor: colors.bg,
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingVertical: 28,
  },
  readyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12 },
  readyText: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  actions: {
    marginTop: 24,
  },
  action: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 4, paddingVertical: 16 },
  actionText: { fontFamily: font.medium, fontSize: 15, color: colors.text },
  meta: { fontFamily: font.regular, fontSize: 12, color: colors.faint, textAlign: 'center', marginTop: 14 },
});
