/**
 * All opportunities (up to 50), ranked from the least extra learning to the
 * most (spec §26/§27). Progressive loading: 10 at a time as you scroll.
 */
import { useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { busy, useOpportunities } from '../../lib/opportunities';
import OpportunityCard from '../../components/opportunity/OpportunityCard';
import { colors, font } from '../../theme';
import ScreenHeader from '../../components/ScreenHeader';

export default function Opportunities() {
  const o = useOpportunities();
  const [shown, setShown] = useState(10);
  const items = o.feed?.items || [];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Jobs for you" fallback="/goal" />
      {o.loading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 60 }} />
      ) : (
        <FlatList
          data={items.slice(0, shown)}
          keyExtractor={(it) => it.vacancyId}
          contentContainerStyle={{ padding: 20, gap: 12, paddingBottom: 40 }}
          refreshControl={<RefreshControl refreshing={busy(o.job)} onRefresh={o.refresh} tintColor={colors.primary} />}
          onEndReached={() => setShown((n) => Math.min(n + 10, items.length))}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={
            <View style={{ marginBottom: 6 }}>
              <Text style={styles.sub}>
                {`${items.length} ${items.length === 1 ? 'job' : 'jobs'} in South Africa. Tech jobs we found where you are a High match come first.`}
              </Text>
              {o.feed?.directions?.length ? (
                <Text style={styles.dirs}>{`Where your experience fits: ${o.feed.directions.map((d) => d.name).join(', ')}`}</Text>
              ) : null}
            </View>
          }
          renderItem={({ item }) => <OpportunityCard o={item} />}
          ListEmptyComponent={<Text style={styles.sub}>No realistic matches right now. Pull down to check again.</Text>}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  sub: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.muted },
  dirs: { fontFamily: font.medium, fontSize: 13, lineHeight: 19, color: colors.text, marginTop: 8 },
  sheetTitle: { fontFamily: font.extrabold, fontSize: 22, color: colors.text, marginTop: 6, marginBottom: 16 },
});
