/**
 * My friends - your accountability partners (swipe left from My CV;
 * (tabs)/index.js). Owner 2026-12-10: "this is where your accountability
 * partner will see which jobs you are gunning for, the courses you need to
 * do (the ones you have added) and days to closing date".
 *
 * Partners are mutual (server/partner-routes.js): what you see here about
 * them, they see on their phone about you.
 *
 *   per partner: name, then each job they shortlisted - title @ employer,
 *   a big days-to-closing number (red at 3 days or less), the courses they
 *   added for it with a tick when done, and a bar for "2 of 3 done";
 *   then any other courses they're chasing, with days left.
 *   "Invite a partner" shares your invite link (lib/invite.js).
 *
 * `active`: true while this page is on screen - reloads each time you swipe here.
 */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ask } from '../Ask';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { shareInvite } from '../../lib/invite';
import { OUTCOME_LABEL } from '../../lib/job-stage';
import { Button, Message, haptic } from '../ui';
import { FadeInUp } from '../motion';
import { NightCard, PageGlow } from '../brand';
import { TAB_BAR_SPACE } from '../TabBar';
import { brand, colors, font, shadow } from '../../theme';

const days = (n) => (n === 0 ? 'Closes today' : n === 1 ? '1 day' : `${n} days`);

function InviteCard({ first }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function invite() {
    setBusy(true);
    setError('');
    try {
      await shareInvite(user);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }
  return (
    <NightCard style={shadow.night}>
      <Text style={styles.eyebrow}>ACCOUNTABILITY PARTNER</Text>
      <Text style={styles.nightTitle}>{first ? 'Go further together.' : 'Add another partner.'}</Text>
      <Text style={styles.nightText}>
        {"Invite a friend. You'll each see the jobs the other is going for, the courses left and the days to closing - never your CV."}
      </Text>
      <View style={{ marginTop: 16 }}>
        <Button title="Invite a partner" icon="share-social-outline" onPress={invite} loading={busy} />
      </View>
      {error ? <View style={{ marginTop: 12 }}><Message error={error} /></View> : null}
    </NightCard>
  );
}

function Job({ job }) {
  const required = job.courses.filter((c) => !c.extra);
  const done = required.filter((c) => c.done).length;
  const urgent = job.daysToClose <= 3;
  const status = job.outcome
    ? OUTCOME_LABEL[job.outcome]
    : required.length && done === required.length
      ? job.cvReady
        ? 'Courses done · ready to apply'
        : 'Courses done · making their CV'
      : required.length
        ? `${done} of ${required.length} courses done`
        : 'No courses needed';
  return (
    <View style={styles.job}>
      <View style={styles.jobTop}>
        <View style={{ flex: 1 }}>
          <Text style={styles.jobTitle}>{job.title}</Text>
          {job.employer ? <Text style={styles.jobSub}>{job.employer}</Text> : null}
        </View>
        <View style={[styles.daysBox, urgent && { backgroundColor: colors.errorSoft }]}>
          <Text style={[styles.daysNum, urgent && { color: colors.error }]}>{job.daysToClose}</Text>
          <Text style={[styles.daysLabel, urgent && { color: colors.error }]}>{job.daysToClose === 1 ? 'day left' : 'days left'}</Text>
        </View>
      </View>
      {required.length ? (
        <View style={styles.bar}>
          <View style={[styles.fill, { width: `${(done / required.length) * 100}%` }]} />
        </View>
      ) : null}
      <Text style={styles.status}>{status}</Text>
      {job.courses.map((c) => (
        <View key={c.name} style={styles.course}>
          <Ionicons name={c.done ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={c.done ? colors.success : colors.faint} />
          <Text style={[styles.courseName, c.done && styles.courseDone]}>
            {c.name}
            {c.extra ? <Text style={styles.extra}>  · extra</Text> : null}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Partner({ p, onRemoved }) {
  const { user } = useAuth();
  const remove = () =>
    ask(`Remove ${p.firstName || p.name}?`, "You'll stop seeing each other's jobs and courses.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await api(`/partners/${encodeURIComponent(p.id)}`, { method: 'DELETE', token: await user.getIdToken() });
            haptic.tap();
            onRemoved();
          } catch (e) {
            ask('Could not remove', e.message);
          }
        },
      },
    ]);
  const nothing = !p.jobs.length && !p.courses.length;
  return (
    <View style={[styles.card, shadow.card]}>
      <View style={styles.head}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(p.firstName || p.name || '?')[0].toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{p.name}</Text>
          <Text style={styles.meta}>
            {p.jobs.length ? `Going for ${p.jobs.length} ${p.jobs.length === 1 ? 'job' : 'jobs'}` : 'Accountability partner'}
          </Text>
        </View>
        <Pressable onPress={remove} hitSlop={10} accessibilityLabel={`Remove ${p.name}`}>
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.muted} />
        </Pressable>
      </View>

      {nothing ? (
        <Text style={styles.empty}>{`${p.firstName || 'They'} hasn't picked a job yet. Give them a nudge!`}</Text>
      ) : null}
      {p.jobs.map((j) => (
        <Job key={j.vacancyId} job={j} />
      ))}
      {p.courses.length ? (
        <View style={styles.job}>
          <Text style={styles.label}>OTHER COURSES</Text>
          {p.courses.map((c) => (
            <View key={c.name} style={styles.course}>
              <Ionicons name="hourglass-outline" size={16} color={c.daysLeft <= 3 ? colors.error : colors.primary} />
              <Text style={styles.courseName}>{c.name}</Text>
              <Text style={[styles.left, c.daysLeft <= 3 && { color: colors.error }]}>{days(c.daysLeft)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

async function fetchPartners(user) {
  const r = await api('/partners', { method: 'GET', token: await user.getIdToken() });
  return r.partners || [];
}

export default function Friends({ active }) {
  const { user } = useAuth();
  const [partners, setPartners] = useState(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setPartners(await fetchPartners(user));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [user]);

  // reload each time the page is swiped to
  useEffect(() => {
    if (!active || !user) return;
    let on = true;
    fetchPartners(user)
      .then((list) => {
        if (!on) return;
        setPartners(list);
        setError('');
      })
      .catch((e) => on && setError(e.message));
    return () => {
      on = false;
    };
  }, [active, user]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <PageGlow />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}
      >
        <View style={styles.header}>
          <Text style={styles.kicker}>KEEP EACH OTHER GOING</Text>
          <Text style={styles.h1}>My friends</Text>
        </View>

        {partners === null && !error ? <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} /> : null}
        {error ? (
          <View style={{ gap: 12 }}>
            <Message error={error} />
            <Button title="Try again" variant="secondary" onPress={load} />
          </View>
        ) : null}

        {partners?.map((p, i) => (
          <FadeInUp key={p.id} delay={i * 60}>
            <Partner p={p} onRemoved={load} />
          </FadeInUp>
        ))}

        {partners ? (
          <FadeInUp delay={(partners.length || 0) * 60}>
            <InviteCard first={!partners.length} />
          </FadeInUp>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 16, paddingBottom: TAB_BAR_SPACE, gap: 14, flexGrow: 1 },
  header: { marginBottom: 4 },
  kicker: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.6, color: colors.accent },
  h1: { fontFamily: font.extrabold, fontSize: 22, color: colors.text, letterSpacing: -0.8, marginTop: 4 },
  eyebrow: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.6, color: colors.accentOnDark },
  nightTitle: { fontFamily: font.extrabold, fontSize: 18, color: '#fff', marginTop: 8, letterSpacing: -0.4 },
  nightText: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.78)', marginTop: 8 },
  card: { backgroundColor: colors.bg, borderRadius: 12, padding: 18, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: brand.gold },
  avatarText: { fontFamily: font.extrabold, fontSize: 16, color: colors.primary },
  name: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  meta: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 2 },
  empty: { fontFamily: font.medium, fontSize: 14, lineHeight: 20, color: colors.muted },
  job: { backgroundColor: colors.field, borderRadius: 10, padding: 14, gap: 8 },
  jobTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  jobTitle: { fontFamily: font.bold, fontSize: 14, lineHeight: 19, color: colors.text },
  jobSub: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 2 },
  daysBox: { alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, minWidth: 64 },
  daysNum: { fontFamily: font.extrabold, fontSize: 20, color: colors.primary, lineHeight: 23 },
  daysLabel: { fontFamily: font.semibold, fontSize: 11, color: colors.primary },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.success },
  status: { fontFamily: font.semibold, fontSize: 13, color: colors.muted },
  course: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  courseName: { flex: 1, fontFamily: font.medium, fontSize: 14, color: colors.text },
  courseDone: { color: colors.muted, textDecorationLine: 'line-through' },
  extra: { fontFamily: font.medium, fontSize: 12, color: colors.faint },
  label: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.4, color: colors.muted },
  left: { fontFamily: font.bold, fontSize: 13, color: colors.primary },
});
