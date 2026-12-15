/**
 * "Stand out (optional)" - extra courses that put you ahead of other applicants (opportunity/edge.js).
 * Owner 2026-12-13: each one must have "Add to my plan". Used by the job path and a job on In progress.
 *
 *   <StandOut items={[{ name, why?, resources? }]} added={Set of lower-case names} onAdd={async (item) => ...} />
 */
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { haptic } from '../ui';
import { colors, font } from '../../theme';

export default function StandOut({ items, added, onAdd }) {
  const [busy, setBusy] = useState('');
  if (!items?.length) return null;
  async function add(it) {
    setBusy(it.name);
    try {
      await onAdd(it);
      haptic.success();
    } catch {
      haptic.error();
    } finally {
      setBusy('');
    }
  }
  return (
    <View style={styles.box}>
      <Text style={styles.head}>STAND OUT (OPTIONAL)</Text>
      <Text style={styles.sub}>Extras that put you ahead of other applicants.</Text>
      {items.map((it) => {
        const on = added.has(String(it.name).toLowerCase());
        const r = (it.resources || [])[0];
        return (
          <View key={it.name} style={styles.row}>
            <Ionicons name="star" size={16} color="#B54708" style={{ marginTop: 2 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{it.name}</Text>
              {it.why || r ? <Text style={styles.meta}>{[it.why, r && `${r.provider}${/free/i.test(r.cost || '') ? ' · Free' : ''}`].filter(Boolean).join(' · ')}</Text> : null}
              {r?.url ? (
                <Pressable onPress={() => Linking.openURL(r.url).catch(() => {})} hitSlop={6} accessibilityRole="link">
                  <Text style={styles.link}>Open the course</Text>
                </Pressable>
              ) : null}
            </View>
            <Pressable
              onPress={() => (on ? null : add(it))}
              disabled={on || !!busy}
              style={[styles.add, on && styles.addOn]}
              accessibilityRole="button"
              accessibilityLabel={on ? `${it.name} is in your plan` : `Add ${it.name} to my plan`}
            >
              {busy === it.name ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name={on ? 'checkmark' : 'add'} size={16} color={on ? '#fff' : colors.primary} />}
              <Text style={[styles.addText, on && { color: '#fff' }]}>{on ? 'In plan' : 'Add'}</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border },
  head: { fontFamily: font.extrabold, fontSize: 11, letterSpacing: 1.2, color: colors.muted },
  sub: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 2, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10 },
  name: { fontFamily: font.bold, fontSize: 14, color: colors.text },
  meta: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 2 },
  link: { fontFamily: font.semibold, fontSize: 13, color: colors.primary, marginTop: 4 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 8, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: colors.primarySoft, minWidth: 74, justifyContent: 'center' },
  addOn: { backgroundColor: colors.success },
  addText: { fontFamily: font.bold, fontSize: 13, color: colors.primary },
});
