/**
 * One skill, opened from the baseline list. Answers "why is this here?"
 * Feeling: trust - "they didn't make this up; it's from MY words."
 *   - the skill, its category and a one-line description
 *   - Why it's here: each piece of evidence quoted from their CV, with where
 *     it came from (section) and how it was used (stated / work / achievement /
 *     qualification)
 *   - Level (plain words; "Not known yet" is normal) and how it carries over
 *   - Actions: Yes, this is me (confirm) · Edit (correct) · Remove / Restore
 * Never says "validated": a CV is a starting point until assessed.
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Sheet from '../Sheet';
import { Button, Message, haptic } from '../ui';
import { CATEGORIES, categoryShort, evidenceLabel, levelLabel, originLabel, transferLabel } from '../../lib/skills-format';
import { colors, font } from '../../theme';

export function CategoryPicker({ value, onChange }) {
  return (
    <View style={styles.cats}>
      {CATEGORIES.map((c) => {
        const on = c === value;
        return (
          <Pressable
            key={c}
            onPress={() => {
              haptic.select();
              onChange(c);
            }}
            style={[styles.cat, on && styles.catOn]}
          >
            <Text style={[styles.catText, on && styles.catTextOn]}>{categoryShort(c)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function SkillSheet({ skill, onClose, onAction }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [cat, setCat] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (skill) {
      setEditing(false);
      setError('');
      setName(skill.displayName);
      setDesc(skill.displayDescription || '');
      setCat(skill.displayCategory);
    }
  }, [skill]);

  if (!skill) return <Sheet visible={false} onClose={onClose} />;

  const act = async (action, extra) => {
    setBusy(action);
    setError('');
    try {
      await onAction(skill.id, action, extra);
      if (action === 'confirm' || action === 'correct') haptic.success();
      if (action === 'correct') setEditing(false);
      if (action === 'remove' || action === 'confirm') onClose();
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <Sheet visible={!!skill} onClose={onClose}>
      <Text style={styles.eyebrow}>{categoryShort(skill.displayCategory).toUpperCase()}</Text>

      {editing ? (
        <>
          <Text style={styles.label}>Skill</Text>
          <TextInput value={name} onChangeText={setName} style={styles.input} maxLength={80} returnKeyType="done" submitBehavior="blurAndSubmit" />
          <Text style={styles.label}>What you can do</Text>
          <TextInput
            value={desc}
            onChangeText={setDesc}
            style={[styles.input, { minHeight: 70 }]}
            multiline
            maxLength={240}
            returnKeyType="done"
            submitBehavior="blurAndSubmit"
          />
          <Text style={styles.label}>Type of skill</Text>
          <CategoryPicker value={cat} onChange={setCat} />
          <Message error={error} />
          <Button title="Save changes" loading={busy === 'correct'} onPress={() => act('correct', { name, description: desc, category: cat })} />
          <Pressable onPress={() => setEditing(false)} style={styles.textBtn}>
            <Text style={styles.textBtnLabel}>Cancel</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.name}>{skill.displayName}</Text>
          {skill.displayDescription ? <Text style={styles.desc}>{skill.displayDescription}</Text> : null}
          <View style={styles.originRow}>
            {skill.confirmed ? <Ionicons name="checkmark-circle" size={16} color={colors.primary} /> : null}
            <Text style={styles.origin}>{skill.confirmed && skill.attributionStatus !== 'User reported' ? 'Confirmed by you' : originLabel(skill)}</Text>
          </View>

          <Text style={styles.h}>Why it's here</Text>
          {skill.evidence.length ? (
            skill.evidence.map((e, i) => (
              <View key={i} style={styles.ev}>
                <Text style={styles.evType}>{evidenceLabel(e.type)}</Text>
                <View style={styles.quote}>
                  <Text style={styles.quoteText}>{`"${e.quote}"`}</Text>
                </View>
                {e.section ? <Text style={styles.evWhere}>{e.section}</Text> : null}
              </View>
            ))
          ) : (
            <Text style={styles.body}>You added this skill yourself.</Text>
          )}

          <View style={styles.facts}>
            <View style={styles.fact}>
              <Text style={styles.factLabel}>Level</Text>
              <Text style={styles.factValue}>{levelLabel(skill.proficiency)}</Text>
              {skill.proficiencyJustification ? <Text style={styles.factNote}>{skill.proficiencyJustification}</Text> : null}
            </View>
            {transferLabel(skill.transferability) && skill.origin !== 'user' ? (
              <View style={[styles.fact, styles.factBorder]}>
                <Text style={styles.factLabel}>Carries over</Text>
                <Text style={styles.factValue}>{transferLabel(skill.transferability)}</Text>
                {skill.transferabilityNote ? <Text style={styles.factNote}>{skill.transferabilityNote}</Text> : null}
              </View>
            ) : null}
          </View>

          <View style={styles.assess}>
            <Ionicons name="information-circle-outline" size={16} color={colors.muted} />
            <Text style={styles.assessText}>Not assessed yet. Skills from a CV are a starting point until you're assessed.</Text>
          </View>

          <Message error={error} />
          {skill.removed ? (
            <Button title="Put it back" loading={busy === 'restore'} onPress={() => act('restore')} />
          ) : (
            <>
              {!skill.confirmed ? <Button title="Yes, I have this skill" loading={busy === 'confirm'} onPress={() => act('confirm')} /> : null}
              <View style={styles.row}>
                <Pressable onPress={() => setEditing(true)} style={styles.half}>
                  <Ionicons name="create-outline" size={18} color={colors.text} />
                  <Text style={styles.halfText}>Edit</Text>
                </Pressable>
                <Pressable onPress={() => act('remove')} style={styles.half} disabled={busy === 'remove'}>
                  <Ionicons name="trash-outline" size={18} color={colors.error} />
                  <Text style={[styles.halfText, { color: colors.error }]}>{busy === 'remove' ? 'Removing...' : 'Remove'}</Text>
                </Pressable>
              </View>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  eyebrow: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.4, color: colors.accent, marginTop: 6 },
  name: { fontFamily: font.extrabold, fontSize: 24, color: colors.text, letterSpacing: -0.5, marginTop: 6 },
  desc: { fontFamily: font.regular, fontSize: 16, lineHeight: 23, color: '#475467', marginTop: 6 },
  originRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  origin: { fontFamily: font.semibold, fontSize: 14, color: colors.muted },
  h: { fontFamily: font.bold, fontSize: 13, letterSpacing: 0.3, color: colors.text, marginTop: 26, marginBottom: 12 },
  ev: { marginBottom: 16 },
  evType: { fontFamily: font.semibold, fontSize: 13, color: colors.muted, marginBottom: 6 },
  quote: { borderLeftWidth: 2, borderLeftColor: colors.primary, paddingLeft: 12, paddingVertical: 2 },
  quoteText: { fontFamily: font.medium, fontSize: 15, lineHeight: 22, color: colors.text },
  evWhere: { fontFamily: font.regular, fontSize: 13, color: colors.faint, marginTop: 6, marginLeft: 14 },
  body: { fontFamily: font.regular, fontSize: 15, color: '#475467' },
  facts: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, marginTop: 10 },
  fact: { paddingVertical: 14 },
  factBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  factLabel: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  factValue: { fontFamily: font.bold, fontSize: 16, color: colors.text, marginTop: 2 },
  factNote: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 4 },
  assess: { flexDirection: 'row', gap: 8, marginTop: 16, marginBottom: 18 },
  assessText: { flex: 1, fontFamily: font.regular, fontSize: 13, lineHeight: 19, color: colors.muted },
  row: { flexDirection: 'row', gap: 10, marginTop: 12 },
  half: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingVertical: 14,
  },
  halfText: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  label: { fontFamily: font.semibold, fontSize: 14, color: colors.text, marginTop: 16, marginBottom: 8 },
  input: {
    fontFamily: font.medium,
    fontSize: 16,
    color: colors.text,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    textAlignVertical: 'top',
  },
  cats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  cat: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  catOn: { backgroundColor: colors.text, borderColor: colors.text },
  catText: { fontFamily: font.semibold, fontSize: 14, color: '#344054' },
  catTextOn: { color: '#fff' },
  textBtn: { alignItems: 'center', paddingVertical: 14 },
  textBtnLabel: { fontFamily: font.semibold, fontSize: 15, color: colors.muted },
});
