/**
 * Free certs - its own page, opened from the ribbon button top right of the main tabs
 * (components/NewsButtons.js). Free certification exams and free course badges, only from the companies' own
 * websites (components/vouchers/FreeExams.js, server/vouchers). Owner 2026-12-15: "put this free
 * certs page as its own page, it's very important and powerful".
 */
import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useNews } from '../../lib/news';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ScreenHeader from '../../components/ScreenHeader';
import FreeExams from '../../components/vouchers/FreeExams';
import { colors, space } from '../../theme';

export default function CertsTab() {
  const [tries, setTries] = useState(0);
  // everything on this page counts as seen (clears the red numbers, lib/news.js)
  const { certs, seeCerts } = useNews();
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => (setFocused(true), () => setFocused(false)), []));
  useEffect(() => {
    if (focused && certs) seeCerts();
  }, [focused, certs, seeCerts]);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = () => {
    setRefreshing(true);
    setTries((n) => n + 1);
    setTimeout(() => setRefreshing(false), 700);
  };
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Free certs" fallback="/" />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
      >
        <FreeExams tries={tries} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { paddingHorizontal: space.page, paddingTop: 12, paddingBottom: 48 },
});
