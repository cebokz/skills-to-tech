/**
 * Add a skill manually. Saved as "Added by you" (user-reported) - it never
 * becomes validated just by being added (spec 12).
 */
import { useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import Sheet from '../Sheet';
import { Button, Message, haptic } from '../ui';
import { CategoryPicker } from './SkillSheet';
import { colors, font } from '../../theme';

export default function AddSkillSheet({ visible, onClose, onAdd }) {
  const [name, setName] = useState('');
  const [cat, setCat] = useState('Practical');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!name.trim()) return setError('Please type the skill.');
    setBusy(true);
    setError('');
    try {
      await onAdd({ name, category: cat, note });
      haptic.success();
      setName('');
      setNote('');
      onClose();
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <Text style={styles.title}>Add a skill</Text>
      <Text style={styles.sub}>Something you can do that your CV doesn't show.</Text>
      <Text style={styles.label}>Skill</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="e.g. Social media posting"
        placeholderTextColor={colors.faint}
        style={styles.input}
        maxLength={80}
        autoFocus
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
      />
      <Text style={styles.label}>Type of skill</Text>
      <CategoryPicker value={cat} onChange={setCat} />
      <Text style={styles.label}>Where did you use it? (optional)</Text>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="e.g. I ran the church's Facebook page for 2 years"
        placeholderTextColor={colors.faint}
        style={[styles.input, { minHeight: 70 }]}
        multiline
        maxLength={240}
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
      />
      <Message error={error} />
      <Button title="Add skill" loading={busy} onPress={save} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: font.extrabold, fontSize: 20, color: colors.text, letterSpacing: -0.4, marginTop: 6 },
  sub: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: 4 },
  label: { fontFamily: font.semibold, fontSize: 14, color: colors.text, marginTop: 18, marginBottom: 8 },
  input: {
    fontFamily: font.medium,
    fontSize: 15,
    color: colors.text,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    textAlignVertical: 'top',
    marginBottom: 4,
  },
});
