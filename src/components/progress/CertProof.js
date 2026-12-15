/**
 * Upload proof of a free certificate or badge (picked on Free certs) - In progress, Free certificates card.
 * Owner 2026-12-15: an uploaded cert counts 5 points on the leaderboard, a badge 3 - "and remember we
 * will use AI to check the certification before they are accepted as valid".
 *
 *   <CertProof goal={goal|null} onClose onDone={(goal) => ...} />
 *
 * Same calm look as CalmProof: one thing on the page, your certificate. Choose it -> Upload -> the AI
 * checks it (name, the right certification, the right issuer, looks original, not used before) ->
 * a tick and the points, or the plain reason it wasn't accepted.
 * TECHNOLOGY: lib/cert-goals upload() -> POST /cert-goals/:id/certificate (server/cert-goal-routes.js).
 */
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Sheet from '../Sheet';
import { Button, Message, haptic } from '../ui';
import { FadeInUp } from '../motion';
import { pickCv } from '../cv/pickCv';
import { useCertGoals } from '../../lib/cert-goals';
import { useCv } from '../../lib/cv-context';
import { scoreWords } from '../leaderboard/score-words';
import { colors, font, radius } from '../../theme';

const PAPER_H = 168;
export const POINTS = { Certification: 5, Badge: 3 }; // server/leaderboard-routes.js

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

export default function CertProof({ goal, onClose, onDone }) {
  const { upload } = useCertGoals();
  const { refresh } = useCv();
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [won, setWon] = useState(false);
  const [score, setScore] = useState(null); // { points, why, from } from the server

  // fresh every time it opens
  const [was, setWas] = useState(null);
  if ((goal?.id || null) !== was) {
    setWas(goal?.id || null);
    setFile(null);
    setError('');
    setWon(false);
  }
  if (!goal) return <Sheet visible={false} onClose={onClose} />;
  const what = goal.kind === 'Badge' ? 'badge' : 'certificate';
  const pts = POINTS[goal.kind] || 5;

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

  async function send() {
    setError('');
    setBusy(true);
    try {
      const r = await upload(goal.id, file);
      if (r.accepted) {
        haptic.success();
        setWon(true);
        setScore(r.score || null);
        onDone?.(goal);
        refresh?.().catch?.(() => {}); // the new certification shows on My CV and Baseline straight away
      } else {
        haptic.error();
        setError(r.reason || `We could not accept this ${what}.`);
      }
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (won)
    return (
      <Sheet visible onClose={onClose}>
        <FadeInUp style={styles.win}>
          <View style={styles.winTick}>
            <Ionicons name="checkmark" size={40} color="#fff" />
          </View>
          <Text style={styles.winTitle}>{score && !score.points ? 'Accepted' : `+${score?.points || pts} points`}</Text>
          <Text style={styles.winText}>{`${goal.name} is on your CV.`}</Text>
          <Text style={styles.winNext}>{scoreWords(score) || `A ${what} is a big step. It counts on the leaderboard this month.`}</Text>
        </FadeInUp>
        <Button title="Done" onPress={onClose} />
      </Sheet>
    );

  return (
    <Sheet visible onClose={busy ? undefined : onClose}>
      <Text style={styles.title}>{`Got your ${what}?`}</Text>
      <Text style={styles.for}>{[goal.name, goal.provider].filter(Boolean).join(' · ')}</Text>

      <Pressable
        onPress={choose}
        disabled={busy}
        style={({ pressed }) => [styles.paper, file && styles.paperOn, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityLabel={file ? `${file.name || 'File'} chosen. Choose another` : `Choose your ${what}. PDF or a photo`}
      >
        <View style={[styles.seal, file && styles.sealOn]}>
          <Ionicons name={file ? 'ribbon' : 'cloud-upload-outline'} size={26} color={file ? '#fff' : colors.text} />
        </View>
        <Text style={styles.paperTitle} numberOfLines={1} ellipsizeMode="middle">
          {file ? file.name || `Your ${what}` : `Choose your ${what}`}
        </Text>
        <Text style={styles.paperSub}>{busy ? 'Checking it. This can take a minute.' : file ? 'Tap to choose another' : 'A PDF or a photo, with your name on it'}</Text>
        {busy ? <Scan /> : null}
      </Pressable>

      <Text style={styles.how}>{`We check it with AI before it counts: your name, the right ${what}, from ${goal.provider || 'the provider'}, and that it's the original. Only ones completed since the competition started earn points.`}</Text>

      <Message error={error} />
      <View style={{ marginTop: 14 }}>
        <Button title={`Upload my ${what}`} loading={busy} disabled={!file} onPress={send} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: font.semibold, fontSize: 21, lineHeight: 26, letterSpacing: -0.5, color: colors.text },
  for: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 4 },
  paper: { height: PAPER_H, marginTop: 20, borderRadius: radius.card, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(23,26,32,0.3)', backgroundColor: 'rgba(23,26,32,0.03)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, overflow: 'hidden' },
  paperOn: { borderStyle: 'solid', borderColor: colors.primary, backgroundColor: 'rgba(0,91,235,0.05)' },
  seal: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: 'rgba(23,26,32,0.15)', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff', marginBottom: 12 },
  sealOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  paperTitle: { fontFamily: font.medium, fontSize: 15, color: colors.text, maxWidth: '100%' },
  paperSub: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 4, textAlign: 'center' },
  scan: { position: 'absolute', left: 0, right: 0, top: 0, height: 60 },
  how: { fontFamily: font.regular, fontSize: 13, lineHeight: 19, color: colors.muted, marginTop: 14 },
  win: { alignItems: 'center', paddingTop: 14, paddingBottom: 26 },
  winTick: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, marginBottom: 18 },
  winTitle: { fontFamily: font.semibold, fontSize: 24, letterSpacing: -0.6, color: colors.text },
  winText: { fontFamily: font.medium, fontSize: 15, lineHeight: 21, color: colors.text, textAlign: 'center', marginTop: 8 },
  winNext: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center', marginTop: 6 },
});
