/**
 * Home - the first thing you see after logging in. Two pages side by side
 * (owner 2026-12-10: "swipe left from My CV" to the leaderboard, with the
 * "Enter the competition" button there):
 *
 *   page 1  My CV - ONE of two things:
 *     1. You have a CV  -> your Profile ("where you are today"), built from it:
 *        photo, bio, work history, skills, education... and you keep adding
 *        skills to it. (components/cv/Profile.js)
 *     2. No CV yet, or you deleted it -> "Upload your CV" (components/cv/UploadCv.js)
 *     While the CV is being checked the first time, a soft placeholder shows.
 *   page 2  Leaderboard - win R1000 this month (components/leaderboard/Leaderboard.js)
 *
 * A button in the header of page 1 ("Win R1K" while a competition runs,
 * "Competitions" otherwise - server switch config/competition) shows the second
 * page is there. /?page=leaderboard opens it directly.
 * Tapping the My CV tab again: back to page 1, then to the top.
 * The bottom ribbon is in (tabs)/_layout.js. Account actions are in /settings.
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Dimensions, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTabTop } from '../../../lib/nav';
import { useCv } from '../../../lib/cv-context';
import Profile from '../../../components/cv/Profile';
import UploadCv from '../../../components/cv/UploadCv';
import Leaderboard from '../../../components/leaderboard/Leaderboard';
import { Button, Message, haptic } from '../../../components/ui';
import PageHeader from '../../../components/PageHeader';
import NewsButtons from '../../../components/NewsButtons';
import { useNews } from '../../../lib/news';
import { Smoke } from '../../../components/glass';
import { TAB_BAR_SPACE } from '../../../components/TabBar';
import { colors } from '../../../theme';

function MyCv({ scroller, right }) {
  const { cv, loading, error, refresh } = useCv();

  let body;
  if (loading) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  } else if (error && cv === undefined) {
    body = (
      <View style={{ paddingTop: 40 }}>
        <Message error={error} />
        <Button title="Try again" onPress={refresh} />
      </View>
    );
  } else if (cv) {
    body = <Profile />;
  } else {
    body = <UploadCv />;
  }

  // Before a CV: one page of light, edge to edge, under the status bar.
  if (!loading && !(error && cv === undefined) && !cv)
    return (
      <View style={styles.safe}>
        <Smoke />
        <ScrollView ref={scroller} contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE }} showsVerticalScrollIndicator={false}>
          {body}
        </ScrollView>
      </View>
    );

  return (
    <View style={styles.safe}>
      <PageHeader title="My CV" sub={cv ? 'Ready to send' : undefined} right={right} />
      <ScrollView ref={scroller} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
    </View>
  );
}

export default function Home() {
  const { width } = useWindowDimensions();
  const pager = useRef(null);
  const scroller = useRef(null);
  const [page, setPage] = useState(0);
  const pageRef = useRef(0); // the page now, for handlers (portrait-only app: window width)
  const { page: wanted } = useLocalSearchParams();
  // new free certs / a competition you haven't opened (top right, lib/news.js)
  const { seeComp } = useNews();
  useEffect(() => {
    if (page === 1) seeComp();
  }, [page, seeComp]);

  const show = (p) => {
    pageRef.current = p;
    setPage(p);
  };
  const goTo = (p) => {
    pager.current?.scrollTo({ x: p * Dimensions.get('window').width, animated: true });
    show(p);
  };

  // Tap "My CV" while already here: back to page 1, then scroll to the top.
  const top = useRef({
    scrollTo: (o) => (pageRef.current ? goTo(0) : scroller.current?.scrollTo?.(o)),
  });
  useTabTop('index', top);

  // /?page=leaderboard
  useEffect(() => {
    if (wanted !== 'leaderboard') return;
    const t = setTimeout(() => {
      pager.current?.scrollTo({ x: Dimensions.get('window').width, animated: true });
      pageRef.current = 1;
      setPage(1);
      router.setParams({ page: undefined });
    }, 50);
    return () => clearTimeout(t);
  }, [wanted]);

  // the way to the second page, in the header (swiping left works too)
  const compete = <NewsButtons onCompete={() => goTo(1)} />;

  return (
    <View style={styles.safe}>
      <ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const p = Math.round(e.nativeEvent.contentOffset.x / width);
          if (p !== pageRef.current) haptic.select();
          show(p);
        }}
      >
        <View style={{ width }}>
          <MyCv scroller={scroller} right={compete} />
        </View>
        <View style={{ width }}>
          {/* owner 2026-12-15: the competition is on in the next build too (certs 5, badges 3, courses 2) */}
          <Leaderboard active={page === 1} onBack={() => goTo(0)} />
        </View>
      </ScrollView>

      {/* the leaderboard has no back arrow of its own: the dots lead back */}
      {page === 1 ? (
      <View style={styles.dots} pointerEvents="box-none">
        {[0, 1].map((p) => (
          <Pressable key={p} onPress={() => goTo(p)} hitSlop={10} accessibilityRole="button" accessibilityLabel={p ? 'Leaderboard' : 'My CV'}>
            <View style={[styles.dot, page === p && styles.dotOn]} />
          </Pressable>
        ))}
      </View>
      ) : null}
    </View>
  );
}


const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 16, paddingBottom: TAB_BAR_SPACE + 24, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 120 },
  dots: { position: 'absolute', bottom: 104, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.border },
  dotOn: { width: 20, backgroundColor: colors.primary },
});
