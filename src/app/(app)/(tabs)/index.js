/**
 * Home - the first thing you see after logging in. It shows ONE of two things:
 *
 *   1. You have a CV  -> your Profile ("where you are today"), built from it:
 *      photo, bio, work history, skills, education... and you keep adding
 *      skills to it. (components/cv/Profile.js)
 *   2. No CV yet, or you deleted it -> "Upload your CV" (components/cv/UploadCv.js)
 *
 * While the CV is being checked the first time, a soft placeholder shows.
 * The bottom ribbon (My CV / Baseline) is in (tabs)/_layout.js.
 * Account actions (log out, delete account) are in /settings.
 */
import { useRef } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTabTop } from '../../../lib/nav';
import { useCv } from '../../../lib/cv-context';
import Profile from '../../../components/cv/Profile';
import UploadCv from '../../../components/cv/UploadCv';
import { Button, Message } from '../../../components/ui';
import { TAB_BAR_SPACE } from '../../../components/TabBar';
import { colors } from '../../../theme';

export default function Home() {
  const scroller = useRef(null);
  useTabTop('index', scroller);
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

  // Before a CV: the night-sky page runs edge to edge, under the status bar.
  if (!loading && !(error && cv === undefined) && !cv)
    return (
      <ScrollView ref={scroller} style={styles.safe} contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE }} showsVerticalScrollIndicator={false}>
        {body}
      </ScrollView>
    );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView ref={scroller} contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 20, paddingBottom: TAB_BAR_SPACE, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 120 },
});
