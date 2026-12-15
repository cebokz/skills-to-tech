/**
 * Leaderboard - win R1000 this month (swipe left from My CV; (tabs)/index.js).
 * Owner 2026-12-10: "people with the highest number of completed courses and
 * job applications win R1000 at the end of the month - that's the viral loop".
 * Rules and scoring: server/leaderboard-routes.js.
 *
 *   look      (owner 2026-12-15 "doesn't look as good as the rest of the app") the glass house:
 *             PageHeader + Smoke, Glass panes, the Free certs deep-blue lacquer for the prize, big
 *             light numbers, LightLine for how close you are to the next place. Graphite + brand blue
 *             only (no gold/silver/bronze): places differ by height, number and the crown.
 *   hero      the lacquer: one huge light R1000, a Live label, the countdown (days / hrs / min)
 *   podium    the top 3 - #1 in the middle, raised, crowned; empty places
 *             say "Could be you"
 *   you       not entered: your points so far + "Enter the competition"
 *             entered: rank, "N pts to pass #X" with a bar, stats,
 *             "Challenge a friend" (the viral loop - shares the app)
 *   earn      how points work (owner 2026-12-15, "forget apply"): +5 certificate, +3 badge, +2 course -
 *             each one only after the AI check accepts the proof
 *   live      the board reloads every 20 s while it's on screen; rows SLIDE to their new place when
 *             someone passes someone, with a ▲2 / ▼1 and the "+5 cert" they just earned
 *   board     4th place down; you highlighted
 *   rules     the official rules (required by Apple / Google for contests)
 *   off       no competition running (server switch config/competition):
 *             "Competitions coming soon!" and how to get a head start
 *
 * FEELING: "this is real, it's live, and I could actually win it."
 * `active`: true while the page is on screen - reloads each time you swipe here.
 */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { useCv } from '../../lib/cv-context';
import { Button, LinkText, Message, haptic } from '../ui';
import { FadeInUp } from '../motion';
import { Glass, LightLine } from '../glass';
import PageHeader from '../PageHeader';
import { TAB_BAR_SPACE } from '../TabBar';
import ClaimProof from './ClaimProof';
import { sharePoster } from '../PosterShare';
import { brand, colors, font, space } from '../../theme';

const SHARE = (process.env.EXPO_PUBLIC_SHARE_URL || 'https://skillstotech.web.app').replace(/\/$/, '');
const dayName = (d) =>
  new Date(`${d}T12:00:00`).toLocaleDateString('en-ZA', {
    day: 'numeric',
    month: 'long',
  });
const monthName = (m) => new Date(`${m}-15T12:00:00`).toLocaleDateString('en-ZA', { month: 'long' });

// GET uses the new scoring (certificates, badges, courses) - not deployed yet, so Expo Go asks the
// laptop helper (lib/api.js nextBuild); enter / leave are live already, then the board is read again.
async function fetchBoard(user, path = '/leaderboard', method = 'GET') {
  const token = await user.getIdToken();
  if (method === 'GET') return api(path, { method, token, nextBuild: true });
  await api(path, { method, token });
  return api('/leaderboard', { method: 'GET', token, nextBuild: true });
}
const pointsOf = (b) => ({
  course: b?.points?.course ?? 2,
  cert: b?.points?.cert ?? 5,
  badge: b?.points?.badge ?? 3,
});
const keyOf = (r) => `${r.name}|${r.city || ''}`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** "1 cert · 2 courses" - only what they have. */
const madeOf = (r) =>
  [r.certs ? plural(r.certs, 'cert', 'certs') : '', r.badges ? plural(r.badges, 'badge', 'badges') : '', r.courses ? plural(r.courses, 'course', 'courses') : ''].filter(Boolean).join(' · ') ||
  'Just started';

/** Who moved and what they earned, old board -> new board: { [key]: { up, gained } } */
function movesBetween(oldTop, newTop) {
  const was = new Map((oldTop || []).map((r) => [keyOf(r), r]));
  const out = {};
  for (const r of newTop || []) {
    const o = was.get(keyOf(r));
    if (!o) continue;
    const up = o.rank - r.rank;
    const gained = r.score - o.score;
    if (up || gained)
      out[keyOf(r)] = {
        up,
        gained,
        what: r.certs > (o.certs || 0) ? 'cert' : r.badges > (o.badges || 0) ? 'badge' : 'course',
      };
  }
  return out;
}

function rulesText(b) {
  const month = monthName(b.month);
  return [
    ['Free to enter', 'No purchase or payment is needed. Tap "Enter the competition" in the app.'],
    ['Who can enter', 'Anyone with a Skills to Tech account who lives in South Africa. Staff of UMNCUBE (PTY) LTD and their families cannot win.'],
    [
      'When',
      b.endsOn
        ? `Competitions run only when we announce them in the app (South African time). This one runs from ${dayName(b.startsOn)} to 23:59 on ${dayName(b.endsOn)}.`
        : `Competitions run only when we announce them in the app. Each one lasts one calendar month (South African time). This one ends at 23:59 on the last day of ${month}.`,
    ],
    [
      'Points',
      `Only certificates and badges COMPLETED on or after the day the competition started${b.startsOn ? ` (${dayName(b.startsOn)})` : ''} count - the completion date printed on them is what matters. Older ones still go on your CV, they just don't score.\n${pointsOf(b).cert} points for each free certification you earn during the competition (an exam you passed, picked on Free certs in the app).\n${pointsOf(b).badge} points for each free badge you earn during the competition (an official course badge, picked on Free certs).\n${pointsOf(b).course} points for each course you complete during the competition for a job you added in the app.\nUpload your proof in In progress. We check every certificate and badge with AI before it counts: it must be the original from the provider, show your name and a date on or after the day you added it, and be the right one. A file can only be used once.`,
    ],
    [
      'Winner',
      `There is always exactly one winner: the person with the most points when the competition closes wins ${b.prize}. Never a tie - if points are equal, the person who reached that score first is ahead.`,
    ],
    ['Checks', "We check the winner's certificates and badges again before paying. False or copied proof means the points are removed and the person cannot win."],
    ['Prize', `The winner will be paid ${b.prize}. We contact the winner by email.`],
    ['Your name', 'The leaderboard shows your first name, the first letter of your surname and your city. You can leave the competition at any time.'],
    ['Apple and Google', 'This competition is run only by UMNCUBE (PTY) LTD. Apple and Google are not sponsors and are not involved in any way.'],
  ];
}

function Rules({ board, open, onClose }) {
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={styles.rulesHead}>
          <Text style={styles.rulesTitle}>Competition rules</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close">
            <Ionicons name="close" size={24} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 48 }}>
          {rulesText(board).map(([h, t], i) => (
            <View key={h}>
              <Text style={styles.ruleH}>{`${i + 1}. ${h}`}</Text>
              <Text style={styles.ruleT}>{t}</Text>
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/** Days / hrs / min to the end of the month, ticking every 30 s. Quiet light numbers on the lacquer. */
function Countdown({ endsAt }) {
  const [now, setNow] = useState(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 30000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  const left = now ? Math.max(0, endsAt - now) : 0;
  const parts = [
    [Math.floor(left / 86400000), 'days'],
    [Math.floor((left % 86400000) / 3600000), 'hrs'],
    [Math.floor((left % 3600000) / 60000), 'min'],
  ];
  return (
    <View style={styles.countRow} accessibilityLabel={now ? `Ends in ${parts.map(([n, l]) => `${n} ${l}`).join(', ')}` : 'Ends soon'}>
      {parts.map(([n, l]) => (
        <View key={l} style={styles.countBox}>
          <Text style={styles.countNum}>{now ? String(n).padStart(2, '0') : '--'}</Text>
          <Text style={styles.countLabel}>{l}</Text>
        </View>
      ))}
    </View>
  );
}

/** An initial in a circle. lit = brand light (you, or #1); otherwise quiet graphite glass. */
function Avatar({ name, size, lit, empty }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }, empty && styles.avatarEmpty]}>
      {lit ? <LinearGradient colors={['#35B4FF', brand.blue, brand.deep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
      {empty ? (
        <Ionicons name="person-add-outline" size={size * 0.38} color={colors.faint} />
      ) : (
        <Text style={[styles.avatarText, { fontSize: size * 0.4 }, lit && { color: '#fff' }]}>{name ? name[0].toUpperCase() : '?'}</Text>
      )}
    </View>
  );
}

/** One podium place. place: 1 | 2 | 3 - told apart by height, number and the crown, never by colour alone. */
function Place({ r, place }) {
  const first = place === 1;
  const size = first ? 64 : 50;
  const height = first ? 88 : place === 2 ? 64 : 48;
  return (
    <FadeInUp key={r ? keyOf(r) : 'empty'} style={styles.place}>
      <View style={{ height: 22, justifyContent: 'flex-end' }}>{first ? <MaterialCommunityIcons name="crown-outline" size={22} color={brand.blue} /> : null}</View>
      <Avatar name={r?.name} size={size} lit={first && !!r} empty={!r} />
      <Text style={[styles.placeName, !r && { color: colors.faint }]} numberOfLines={1}>
        {r ? `${r.name}${r.me ? ' · you' : ''}` : 'Could be you'}
      </Text>
      <Text style={styles.placePts} numberOfLines={1}>
        {r ? `${r.score} pts` : ' '}
      </Text>
      <View style={[styles.pillar, { height }]}>
        <LinearGradient colors={first ? ['rgba(0,91,235,0.16)', 'rgba(0,91,235,0.03)'] : ['rgba(23,26,32,0.08)', 'rgba(23,26,32,0.02)']} style={StyleSheet.absoluteFill} />
        <Text style={[styles.pillarNum, first && { color: brand.blue }]}>{place}</Text>
      </View>
    </FadeInUp>
  );
}

const ROW_H = 60;

function Row({ r, move }) {
  return (
    <View style={[styles.row, r.me && styles.rowMe]}>
      <Text style={styles.rowRank}>{r.rank}</Text>
      <Avatar name={r.name} size={34} lit={r.me} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowName} numberOfLines={1}>
          {r.name}
          {r.me ? <Text style={styles.you}> · you</Text> : null}
        </Text>
        {/* just moved: what happened, in words and arrows (never colour alone); otherwise where + what */}
        {move && (move.up || move.gained > 0) ? (
          <Text style={styles.rowMoved} numberOfLines={1} accessibilityLiveRegion="polite">
            {[move.up > 0 ? `▲ up ${move.up}` : move.up < 0 ? `▼ down ${-move.up}` : '', move.gained > 0 ? `+${move.gained} ${move.what}` : ''].filter(Boolean).join(' · ')}
          </Text>
        ) : (
          <Text style={styles.rowSub} numberOfLines={1}>
            {[r.city, madeOf(r)].filter(Boolean).join(' · ')}
          </Text>
        )}
      </View>
      <Text style={styles.rowPts}>
        {r.score}
        <Text style={styles.rowPtsL}> pts</Text>
      </Text>
    </View>
  );
}

/** One row that slides to its place: when someone passes someone, you SEE them overtake. */
function Moving({ r, y, move }) {
  const [at] = useState(() => new Animated.Value(y));
  useEffect(() => {
    Animated.spring(at, {
      toValue: y,
      friction: 9,
      tension: 55,
      useNativeDriver: true,
    }).start();
  }, [at, y]);
  return (
    <Animated.View style={[styles.moving, { zIndex: move?.up > 0 ? 2 : 1, transform: [{ translateY: at }] }]}>
      <Row r={r} move={move} />
    </Animated.View>
  );
}

function MovingRows({ rows, moves }) {
  const first = rows[0]?.rank || 1;
  return (
    <View style={{ height: rows.length * ROW_H }}>
      {rows.map((r) => (
        <Moving key={keyOf(r)} r={r} y={(r.rank - first) * ROW_H} move={moves[keyOf(r)]} />
      ))}
    </View>
  );
}

/** The deep-blue lacquer (as on Free certs): the page's one important card. */
function Lacquer({ children }) {
  return (
    <View style={styles.hero}>
      <LinearGradient colors={['#0A1230', brand.deep, '#1487FF']} locations={[0, 0.62, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(255,255,255,0.14)', 'rgba(255,255,255,0)']} locations={[0, 0.5]} style={StyleSheet.absoluteFill} />
      {children}
    </View>
  );
}

/** No competition running (config/competition off on the server). */
function ComingSoon({ startsOn, prize }) {
  return (
    <>
      <FadeInUp>
        <Lacquer>
          <View style={styles.halo}>
            <Ionicons name="trophy" size={24} color="#fff" />
          </View>
          <Text style={styles.soonTitle}>{startsOn ? `Win ${prize || 'cash'} - starts ${dayName(startsOn)}` : 'Competitions are coming soon'}</Text>
          <Text style={styles.heroSub}>
            {startsOn
              ? 'Earn free tech certificates, badges and courses to score. Only ones you finish from the start day count - get ready now.'
              : "Win cash for earning free tech certificates, badges and courses. We'll tell you in the app the day the first one starts."}
          </Text>
        </Lacquer>
      </FadeInUp>
      <FadeInUp delay={80}>
        <Glass style={styles.card}>
          <Text style={styles.h2}>Get a head start</Text>
          {[
            ['briefcase-outline', 'Add the jobs you want on Jobs'],
            ['school-outline', 'Finish their courses, upload your certificates'],
            ['ribbon-outline', 'Go for a free certificate or badge on Free certs'],
          ].map(([icon, text]) => (
            <View key={icon} style={styles.soonRow}>
              <Ionicons name={icon} size={18} color={brand.blue} />
              <Text style={styles.soonText}>{text}</Text>
            </View>
          ))}
        </Glass>
      </FadeInUp>
    </>
  );
}

export default function Leaderboard({ active }) {
  const { user } = useAuth();
  const { cv } = useCv();
  const [board, setBoard] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [moves, setMoves] = useState({});
  const [claim, setClaim] = useState(false); // "which one are you claiming?"

  /** A new board: remember who moved and what they earned, for a few seconds. */
  const show = useCallback((b) => {
    setBoard((old) => {
      setMoves(old?.active && b?.active ? movesBetween(old.top, b.top) : {});
      return b;
    });
  }, []);

  const load = useCallback(
    async (path, method) => {
      try {
        show(await fetchBoard(user, path, method));
        setError('');
      } catch (e) {
        setError(e.message);
      }
    },
    [user, show],
  );

  // live: read the board now and every 20 s while it's on screen
  useEffect(() => {
    if (!active || !user) return;
    let on = true;
    const read = () =>
      fetchBoard(user)
        .then((b) => {
          if (!on) return;
          show(b);
          setError('');
        })
        .catch((e) => on && setError(e.message));
    read();
    const id = setInterval(read, 20000);
    return () => {
      on = false;
      clearInterval(id);
    };
  }, [active, user, show]);

  async function enter() {
    setBusy(true);
    await load('/leaderboard/enter', 'POST');
    haptic.success();
    setBusy(false);
  }

  async function leave() {
    setBusy(true);
    await load('/leaderboard/leave', 'POST');
    setBusy(false);
  }

  // the brand poster (WhatsApp Status, TikTok) with "Send as a link" too - components/PosterShare.js
  function challenge() {
    const me = board?.me;
    // first name only, letters (the server drops anything else)
    const firstName = String(cv?.profile?.fullName || user?.displayName || '')
      .trim()
      .split(/\s+/)[0]
      .replace(/[^\p{L}'-]/gu, '')
      .slice(0, 30);
    const line = me?.rank ? `🏆 I'm #${me.rank} on the Skills to Tech leaderboard this month.` : `🏆 I'm in the Skills to Tech ${board.prize} challenge this month.`;
    const message = [
      line,
      `Earn free tech certificates and courses - the top learner each month wins ${board.prize}. Can you beat me?`,
      // last, so WhatsApp shows the brand poster "<Name> challenged you to win R1000" (server/share-pages.js)
      `\n👉 Take the challenge:\n${SHARE}/p/compete?n=${encodeURIComponent(firstName)}`,
    ].join('\n');
    sharePoster({
      tag: 'Compete with me',
      title: firstName ? `${firstName} challenged you to win ${board.prize}` : `Win ${board.prize} this month`,
      sub: 'Earn free certificates and courses, get points, top the board.',
      cta: 'Join the competition',
      message,
      subject: 'Compete with me',
    });
  }

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const me = board?.me;
  const top = board?.top || [];
  // the next person to pass (when you're on the visible board)
  const ahead = me?.rank > 1 ? top.find((r) => r.rank === me.rank - 1) : null;
  const gap = ahead ? ahead.score - me.score + 1 : 0;
  const toNext = ahead ? Math.min(1, me.score / Math.max(1, ahead.score + 1)) : 1;

  const title = board && !board.active ? 'Competitions' : 'Leaderboard';
  const winner = board?.closed ? top[0] : null;
  const sub = board?.active
    ? board.closed
      ? `Closed · final results`
      : board.endsOn
        ? `Win ${board.prize} · closes ${dayName(board.endsOn)}`
        : `${monthName(board.month)} challenge · win ${board.prize}`
    : board?.soon
      ? `Starts ${dayName(board.startsOn)}`
      : 'Learn, earn points, win cash';

  return (
    <View style={styles.safe}>
      <PageHeader title={title} sub={sub} />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
        {board && !board.active ? <ComingSoon startsOn={board.soon ? board.startsOn : null} prize={board.prize} /> : null}

        {!board && !error ? <ActivityIndicator color={colors.primary} style={{ marginTop: 60 }} /> : null}
        {!board && error ? (
          <View style={{ gap: 12, paddingTop: 20 }}>
            <Message error={error} />
            <Button title="Try again" variant="secondary" onPress={() => load()} />
          </View>
        ) : null}

        {board?.active ? (
          <>
            {/* the prize: one huge light number, a live label, the clock */}
            <FadeInUp>
              <Lacquer>
                <View style={styles.heroTop}>
                  <View style={styles.halo}>
                    <Ionicons name="trophy" size={24} color="#fff" />
                  </View>
                  <View style={styles.live}>
                    {board.closed ? <Ionicons name="lock-closed" size={11} color="#fff" /> : <View style={styles.liveDot} />}
                    <Text style={styles.liveText}>{board.closed ? 'Closed' : 'Live'}</Text>
                  </View>
                </View>
                <Text style={styles.prize}>{board.prize}</Text>
                {board.closed ? (
                  <>
                    <Text style={styles.heroTitle}>{winner ? `Won by ${winner.name}${winner.me ? ' - that’s you!' : ''}` : 'This competition has closed'}</Text>
                    <Text style={styles.heroSub}>{winner ? `${winner.score} points${winner.city ? ` · ${winner.city}` : ''}. Watch for the next one.` : 'Watch for the next one.'}</Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.heroTitle}>{board.endsOn ? `for the top learner by ${dayName(board.endsOn)}` : `for the top learner in ${monthName(board.month)}`}</Text>
                    <Text style={styles.heroSub}>One winner. Free to enter.</Text>
                    {board.endsAt ? <Countdown endsAt={board.endsAt} /> : null}
                  </>
                )}
              </Lacquer>
            </FadeInUp>

            {/* you: where you stand and the one thing to do */}
            <FadeInUp delay={60}>
              <Glass style={styles.card}>
                {me.entered ? (
                  <>
                    <View style={styles.meTop}>
                      <View>
                        <Text style={styles.label}>Your rank</Text>
                        <Text style={styles.meRank}>{me.rank ? `#${me.rank}` : '—'}</Text>
                      </View>
                      <View style={{ flex: 1, alignItems: 'flex-end' }}>
                        {me.rank === 1 ? (
                          <View style={styles.leadPill}>
                            <MaterialCommunityIcons name="crown-outline" size={15} color={brand.blue} />
                            <Text style={styles.leadText}>{"You're in the lead"}</Text>
                          </View>
                        ) : ahead ? (
                          <>
                            <Text style={styles.gapNum}>{`${gap} ${gap === 1 ? 'pt' : 'pts'}`}</Text>
                            <Text style={styles.gapText}>{`to pass ${ahead.name}`}</Text>
                          </>
                        ) : (
                          <Text style={styles.gapText}>{me.score ? 'Keep climbing' : 'Earn your first point'}</Text>
                        )}
                      </View>
                    </View>
                    {me.rank !== 1 ? <LightLine value={Math.max(0.04, toNext)} /> : null}
                    <View style={styles.stats}>
                      {[
                        [me.score, 'points'],
                        [me.certs || 0, 'certs'],
                        [me.badges || 0, 'badges'],
                        [me.courses || 0, 'courses'],
                      ].map(([n, l]) => (
                        <View key={l} style={styles.stat}>
                          <Text style={styles.statN}>{n}</Text>
                          <Text style={styles.statL}>{l}</Text>
                        </View>
                      ))}
                    </View>
                    <Button title="Challenge a friend" icon="share-social-outline" onPress={challenge} />
                  </>
                ) : (
                  <>
                    <Text style={styles.meTitle}>{me.score ? `You already have ${me.score} ${me.score === 1 ? 'point' : 'points'}` : `Enter for a chance to win ${board.prize}`}</Text>
                    <Text style={styles.meHint}>{board.closed ? 'This one has closed. Watch for the next competition.' : 'Free to enter. Everything you finish from the start day counts.'}</Text>
                    {board.closed ? null : <Button title="Enter the competition" icon="arrow-forward" onPress={enter} loading={busy} />}
                  </>
                )}
                {error ? <Message error={error} /> : null}
              </Glass>
            </FadeInUp>

            {/* the podium */}
            <FadeInUp delay={120}>
              <Glass style={[styles.card, { paddingBottom: 0 }]}>
                <Text style={styles.h2}>Top 3</Text>
                <View style={styles.podium}>
                  <Place r={top[1]} place={2} />
                  <Place r={top[0]} place={1} />
                  <Place r={top[2]} place={3} />
                </View>
              </Glass>
            </FadeInUp>

            {/* how to earn (owner 2026-12-15): a certificate is the big one; then claim (not once closed) */}
            {board.closed ? null : (
              <FadeInUp delay={170}>
                <Glass style={styles.card}>
                  <Text style={styles.h2}>How to earn points</Text>
                  {[
                    [`+${pointsOf(board).cert}`, 'Certificate', 'A free exam you passed'],
                    [`+${pointsOf(board).badge}`, 'Badge', 'A free official course badge'],
                    [`+${pointsOf(board).course}`, 'Course', 'For a job you added'],
                  ].map(([pts, t, text]) => (
                    <View key={t} style={styles.earn}>
                      <Text style={styles.earnPts}>{pts}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.earnTitle}>{t}</Text>
                        <Text style={styles.earnText}>{text}</Text>
                      </View>
                    </View>
                  ))}
                  {/* claim points: pick exactly which in-progress course, then upload (owner 2026-12-15) */}
                  <Pressable
                    onPress={() => (haptic.tap(), setClaim(true))}
                    style={({ pressed }) => [styles.claim, pressed && { opacity: 0.7 }]}
                    accessibilityRole="button"
                    accessibilityLabel="Upload a certificate. Choose which course you are claiming for"
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.claimTitle}>Upload a certificate</Text>
                      <Text style={styles.claimSub}>Finished since the competition started. AI checks it.</Text>
                    </View>
                    <View style={styles.claimGo}>
                      <Ionicons name="chevron-forward" size={16} color="#fff" />
                    </View>
                  </Pressable>
                </Glass>
              </FadeInUp>
            )}

            {/* everyone else */}
            {top.length > 3 ? (
              <FadeInUp delay={220}>
                <Glass style={styles.card}>
                  <Text style={styles.h2}>Chasing the top 3</Text>
                  <MovingRows rows={top.slice(3)} moves={moves} />
                </Glass>
              </FadeInUp>
            ) : null}

            <View style={styles.footer}>
              <LinkText onPress={() => setRules(true)}>Competition rules</LinkText>
              {me.entered ? (
                <LinkText muted onPress={leave}>
                  Leave the competition
                </LinkText>
              ) : null}
            </View>
            <ClaimProof visible={claim} onClose={() => setClaim(false)} points={board?.points} startsOn={board?.startsOn} />
            <Rules board={board} open={rules} onClose={() => setRules(false)} />
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  scroll: {
    padding: space.page,
    paddingTop: 12,
    paddingBottom: TAB_BAR_SPACE + 24,
    gap: 14,
    flexGrow: 1,
  },

  // the prize (the Free certs lacquer)
  hero: { borderRadius: 24, overflow: 'hidden', padding: 22, paddingTop: 20 },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  halo: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#4ADE80' },
  liveText: { fontFamily: font.medium, fontSize: 12, color: '#fff' },
  prize: {
    fontFamily: font.light,
    fontSize: 84,
    lineHeight: 90,
    letterSpacing: -4,
    color: '#fff',
    marginTop: 14,
    marginLeft: -3,
  },
  heroTitle: {
    fontFamily: font.semibold,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.5,
    color: '#fff',
  },
  heroSub: {
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 22,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 6,
  },
  countRow: { flexDirection: 'row', gap: 8, marginTop: 18 },
  countBox: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
  },
  countNum: {
    fontFamily: font.light,
    fontSize: 28,
    lineHeight: 32,
    color: '#fff',
    fontVariant: ['tabular-nums'],
  },
  countLabel: {
    fontFamily: font.medium,
    fontSize: 12,
    color: 'rgba(255,255,255,0.65)',
  },

  // glass cards
  card: { padding: 18, gap: 14 },
  h2: {
    fontFamily: font.semibold,
    fontSize: 17,
    letterSpacing: -0.3,
    color: colors.text,
  },

  // you
  meTop: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  label: { fontFamily: font.medium, fontSize: 13, color: colors.muted },
  meRank: {
    fontFamily: font.light,
    fontSize: 48,
    lineHeight: 54,
    letterSpacing: -2,
    color: colors.text,
  },
  gapNum: {
    fontFamily: font.light,
    fontSize: 28,
    lineHeight: 32,
    letterSpacing: -1,
    color: brand.blue,
  },
  gapText: {
    fontFamily: font.medium,
    fontSize: 13,
    color: colors.muted,
    textAlign: 'right',
    marginBottom: 6,
  },
  leadPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,91,235,0.08)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    marginBottom: 8,
  },
  leadText: { fontFamily: font.semibold, fontSize: 13, color: brand.blue },
  stats: { flexDirection: 'row' },
  stat: { flex: 1, alignItems: 'center' },
  statN: {
    fontFamily: font.light,
    fontSize: 24,
    lineHeight: 28,
    color: colors.text,
  },
  statL: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  meTitle: {
    fontFamily: font.semibold,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.3,
    color: colors.text,
  },
  meHint: {
    fontFamily: font.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: -6,
  },

  // podium
  podium: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 8,
  },
  place: { flex: 1, alignItems: 'center' },
  avatar: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(23,26,32,0.07)',
  },
  avatarEmpty: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.faint,
  },
  avatarText: { fontFamily: font.semibold, color: colors.text },
  placeName: {
    fontFamily: font.semibold,
    fontSize: 14,
    color: colors.text,
    marginTop: 8,
    maxWidth: '100%',
  },
  placePts: {
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.muted,
    marginBottom: 8,
  },
  pillar: {
    width: '100%',
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    paddingTop: 8,
  },
  pillarNum: {
    fontFamily: font.light,
    fontSize: 26,
    lineHeight: 30,
    color: colors.text,
  },

  // earn + claim
  earn: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  earnPts: {
    width: 44,
    fontFamily: font.light,
    fontSize: 26,
    lineHeight: 30,
    letterSpacing: -1,
    color: brand.blue,
  },
  earnTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.text },
  earnText: {
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    marginTop: 1,
  },
  claim: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 2,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  claimTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.text },
  claimSub: {
    fontFamily: font.regular,
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  claimGo: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brand.blue,
  },

  // the board
  row: {
    height: ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  moving: { position: 'absolute', left: 0, right: 0, top: 0 },
  rowMe: { backgroundColor: 'rgba(0,91,235,0.07)' },
  rowRank: {
    width: 22,
    textAlign: 'center',
    fontFamily: font.light,
    fontSize: 17,
    color: colors.muted,
  },
  rowName: { fontFamily: font.semibold, fontSize: 14, color: colors.text },
  you: { fontFamily: font.semibold, fontSize: 13, color: brand.blue },
  rowSub: {
    fontFamily: font.regular,
    fontSize: 12,
    color: colors.muted,
    marginTop: 1,
  },
  rowMoved: {
    fontFamily: font.medium,
    fontSize: 12,
    color: brand.blue,
    marginTop: 1,
  },
  rowPts: { fontFamily: font.light, fontSize: 20, color: colors.text },
  rowPtsL: { fontFamily: font.regular, fontSize: 12, color: colors.muted },

  footer: { alignItems: 'center', gap: 4, marginTop: 2 },
  soonTitle: {
    fontFamily: font.semibold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.6,
    color: '#fff',
    marginTop: 16,
  },
  soonRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  soonText: {
    flex: 1,
    fontFamily: font.regular,
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
  },

  // rules
  rulesHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rulesTitle: { fontFamily: font.semibold, fontSize: 17, color: colors.text },
  ruleH: { fontFamily: font.semibold, fontSize: 14, color: colors.text },
  ruleT: {
    fontFamily: font.regular,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    marginTop: 4,
  },
});
