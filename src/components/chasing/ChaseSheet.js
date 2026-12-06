/**
 * Start chasing a skill: the skill + its closing date.
 * Closing date in one tap (2 weeks / 1 month / 3 months / 6 months) or
 * "Pick a date" (native date picker). A clear note says what happens if the
 * date passes without "Completed course" (it drops off).
 */
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Sheet from '../Sheet';
import { Button, Message, haptic } from '../ui';
import { addDays, ymd } from '../../lib/chasing';
import { colors, font } from '../../theme';

const QUICK = [
  ['2 weeks', 14],
  ['1 month', 30],
  ['3 months', 91],
  ['6 months', 182],
];

export default function ChaseSheet({ visible, onClose, onAdd }) {
  const [name, setName] = useState('');
  const [date, setDate] = useState(addDays(30));
  const [quick, setQuick] = useState(30);
  const [iosPicker, setIosPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pickDate = () => {
    const opts = { value: date, mode: 'date', minimumDate: addDays(1), onChange: (_, d) => d && (setDate(d), setQuick(null)) };
    if (Platform.OS === 'android') DateTimePickerAndroid.open(opts);
    else setIosPicker((v) => !v);
  };

  async function save() {
    if (!name.trim()) return setError('Please type the skill you are chasing.');
    setBusy(true);
    setError('');
    try {
      await onAdd({ name, dueDate: ymd(date) });
      haptic.success();
      setName('');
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
      <Text style={styles.title}>Chase a skill</Text>
      <Text style={styles.sub}>A tech skill you're working on, and when you'll finish the course.</Text>

      <Text style={styles.label}>Skill</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="e.g. Python basics"
        placeholderTextColor={colors.faint}
        style={styles.input}
        maxLength={80}
        autoFocus
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
      />

      <Text style={styles.label}>Closing date</Text>
      <View style={styles.chips}>
        {QUICK.map(([label, days]) => {
          const on = quick === days;
          return (
            <Pressable
              key={label}
              onPress={() => {
                haptic.select();
                setQuick(days);
                setDate(addDays(days));
              }}
              style={[styles.chip, on && styles.chipOn]}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
        <Pressable onPress={pickDate} style={[styles.chip, quick === null && styles.chipOn]}>
          <Text style={[styles.chipText, quick === null && styles.chipTextOn]}>Pick a date</Text>
        </Pressable>
      </View>
      {iosPicker && Platform.OS === 'ios' ? (
        <DateTimePicker value={date} mode="date" display="inline" minimumDate={addDays(1)} onChange={(_, d) => d && (setDate(d), setQuick(null))} />
      ) : null}
      <Text style={styles.when}>{`Closes ${date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}`}</Text>
      <Text style={styles.rule}>If the closing date passes before you tap "I've completed this skill", it drops off your list.</Text>

      <Message error={error} />
      <Button title="Start chasing" icon="flag-outline" loading={busy} onPress={save} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: font.extrabold, fontSize: 24, color: colors.text, letterSpacing: -0.4, marginTop: 6 },
  sub: { fontFamily: font.regular, fontSize: 15, color: colors.muted, marginTop: 4, lineHeight: 21 },
  label: { fontFamily: font.semibold, fontSize: 14, color: colors.text, marginTop: 18, marginBottom: 8 },
  input: {
    fontFamily: font.medium,
    fontSize: 16,
    color: colors.text,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10 },
  chipOn: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { fontFamily: font.semibold, fontSize: 14, color: '#344054' },
  chipTextOn: { color: '#fff' },
  when: { fontFamily: font.bold, fontSize: 15, color: colors.text, marginTop: 14 },
  rule: { fontFamily: font.regular, fontSize: 13, lineHeight: 19, color: colors.muted, marginTop: 6, marginBottom: 18 },
});
