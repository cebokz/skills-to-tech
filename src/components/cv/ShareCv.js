/**
 * "Send your CV" - the same panel on My CV (master CV) and on each job's
 * tailored CV page, so sharing works and looks the same everywhere.
 *
 *   <ShareCv profile name skills target={null | { title, employer }} />
 *
 *   Format:  [ PDF · recommended ]  [ Word ]
 *     PDF  - looks the same everywhere; read by modern ATS (Workday,
 *            SuccessFactors, Greenhouse, Lever...). Best for email/WhatsApp.
 *     Word - when a job site or recruiter asks for .docx, or older systems.
 *   Send:    WhatsApp · To a friend · Save to phone (lib/share-cv.js)
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCv } from '../../lib/cv-context';
import { FORMATS, cvFile, saveFile, shareFile } from '../../lib/share-cv';
import { Message, haptic } from '../ui';
import { colors, font } from '../../theme';

const HINT = {
  pdf: 'Best choice for most jobs. It looks the same on every phone and computer, and job websites (ATS) can read it.',
  docx: 'Use Word only when the job advert or a recruiter asks for a .doc or .docx file.',
};

export default function ShareCv({ profile, name, skills, target = null }) {
  const { exportDocx } = useCv();
  const [format, setFormat] = useState('pdf');
  const [busy, setBusy] = useState(''); // 'whatsapp' | 'share' | 'save'
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // made once per format; made again if the CV changes
  const made = useRef({});
  useEffect(() => {
    made.current = {};
  }, [profile, skills, target?.title, target?.employer, name]);

  async function file() {
    if (!made.current[format]) made.current[format] = await cvFile({ format, profile, name, skills, target, exportDocx });
    return made.current[format];
  }

  async function run(kind) {
    haptic.tap();
    setBusy(kind);
    setError('');
    setNotice('');
    try {
      const f = await file();
      if (kind === 'save') {
        const r = await saveFile(f);
        if (r.saved) {
          haptic.success();
          setNotice(`Saved to ${r.where}: ${f.name}`);
        }
      } else {
        await shareFile(f, kind === 'whatsapp' ? 'Send on WhatsApp' : 'Send my CV');
      }
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <View>
      <Text style={styles.label}>FORMAT</Text>
      <View style={styles.formats}>
        {['pdf', 'docx'].map((k) => {
          const on = k === format;
          return (
            <Pressable
              key={k}
              onPress={() => (haptic.select(), setFormat(k), setNotice(''))}
              style={[styles.format, on && styles.formatOn]}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
            >
              <Ionicons name={k === 'pdf' ? 'document-text' : 'document'} size={18} color={on ? colors.primary : colors.muted} />
              <Text style={[styles.formatText, on && { color: colors.primary }]}>{FORMATS[k].label}</Text>
              {k === 'pdf' ? <Text style={styles.rec}>Recommended</Text> : null}
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.hint}>{HINT[format]}</Text>

      <Text style={[styles.label, { marginTop: 16 }]}>SEND</Text>
      <View style={styles.row}>
        <Tile icon="logo-whatsapp" tint="#25D366" label="WhatsApp" busy={busy === 'whatsapp'} disabled={!!busy} onPress={() => run('whatsapp')} />
        <Tile icon="people" tint={colors.primary} label="To a friend" busy={busy === 'share'} disabled={!!busy} onPress={() => run('share')} />
        <Tile
          icon="download"
          tint={colors.text}
          label={Platform.OS === 'android' ? 'Save to phone' : 'Save to Files'}
          busy={busy === 'save'}
          disabled={!!busy}
          onPress={() => run('save')}
        />
      </View>
      {busy === 'whatsapp' ? <Text style={styles.hint}>Tap WhatsApp in the list, then pick who to send it to.</Text> : null}
      <Message error={error} success={notice} />
    </View>
  );
}

function Tile({ icon, tint, label, onPress, busy, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.tile, pressed && { transform: [{ scale: 0.96 }] }, disabled && !busy && { opacity: 0.5 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={[styles.tileIcon, { backgroundColor: `${tint}1A` }]}>
        {busy ? <ActivityIndicator color={tint} /> : <Ionicons name={icon} size={24} color={tint} />}
      </View>
      <Text style={styles.tileText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.4, color: colors.muted, marginBottom: 8 },
  formats: { flexDirection: 'row', gap: 10 },
  format: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  formatOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  formatText: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  rec: {
    marginLeft: 'auto',
    fontFamily: font.bold,
    fontSize: 11,
    color: '#067647',
    backgroundColor: colors.successSoft,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  hint: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 8 },
  row: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, alignItems: 'center', gap: 6, backgroundColor: colors.canvas, borderRadius: 18, paddingVertical: 12 },
  tileIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  tileText: { fontFamily: font.semibold, fontSize: 13, color: colors.text },
});
