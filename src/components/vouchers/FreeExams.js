/**
 * Free certs - its own page ((app)/certs.js), opened from the ribbon button top right (NewsButtons).
 * Owner 2026-12-15: "its own page, it's very important and powerful". Before that it sat on the Competitions page (owner 2026-12-15: "there are tons of these but people
 * don't know how to get them and what they mean").
 *
 * FEELING: "this is real, it's free, and I know exactly what to do next."
 *   - only offers from the company's own website (server/vouchers), checked twice a week
 *   - each row: what kind (Free exam / Free for students / 50% off ...), the certificate, the deadline
 *   - tap: what it means for your career, who can get it, the steps, the official page
 *   - a plain warning: never pay anyone for a "free" voucher
 * Data: GET /vouchers (public). Until the next deploy, Expo Go reads it from this computer (nextBuild).
 */
import { sharePoster } from '../PosterShare';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../lib/api';
import { haptic } from '../ui';
import { FadeInUp } from '../motion';
import { Glass } from '../glass';
import { BlueFill } from '../brand';
import Sheet from '../Sheet';
import { brand, colors, font, radius } from '../../theme';
import { useCertGoals } from '../../lib/cert-goals';
import { showFutureCv } from '../../lib/future-cv';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (d) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const daysTo = (d) => Math.floor((Date.parse(`${d}T23:59:59+02:00`) - Date.now()) / 864e5);

function label(o) {
  if (o.status === 'holders_only') return 'Already have a code? Use it';
  if (o.kind === 'free_exam') return 'Free exam';
  if (o.kind === 'free_if_eligible') return o.audience === 'students' ? 'Free for students' : 'Free if you qualify';
  if (o.kind === 'discount') return o.percent ? `${o.percent}% off the exam` : 'Exam discount';
  if (o.kind === 'prize_draw') return 'Chance to win a free exam';
  return 'Free to learn';
}

function deadline(o) {
  const d = o.status === 'holders_only' ? o.examBy : o.getBy || o.examBy;
  if (!d) return o.source === 'checked' ? 'No end date' : '';
  const n = daysTo(d);
  const what = o.status === 'holders_only' || !o.getBy ? 'Write the exam by' : 'Get it by';
  return `${what} ${day(d)}${n <= 30 ? ` · ${n <= 0 ? 'last day' : n === 1 ? '1 day left' : `${n} days left`}` : ''}`;
}

const SHARE = (process.env.EXPO_PUBLIC_SHARE_URL || 'https://skillstotech.web.app').replace(/\/$/, '');
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const checkedOn = (t) => {
  const d = Math.floor((Date.now() - t) / 864e5);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 7 ? `on ${WEEKDAY[new Date(t).getDay()]}` : `${d} days ago`;
};
const isFree = (o) => o.status === 'open' && o.kind !== 'discount' && o.kind !== 'prize_draw';

function Row({ o, onOpen }) {
  const when = deadline(o);
  const { has } = useCertGoals();
  const going = has(o.id);
  const soon = /left|last day/.test(when);
  return (
    <Pressable onPress={() => onOpen(o)} style={({ pressed }) => pressed && { opacity: 0.75 }} accessibilityRole="button" accessibilityLabel={`${label(o)}. ${o.certification}, ${o.provider}. ${when}`}>
      <Glass style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.kind, o.kind === 'free_exam' && { color: colors.primary }]}>{`${o.provider} · ${label(o)}`}</Text>
          <Text style={styles.cert} numberOfLines={2}>
            {o.certification}
          </Text>
          {when ? <Text style={[styles.meta, soon && { color: '#B42318' }]}>{when}</Text> : null}
          {going ? (
            <View style={styles.goingRow}>
              <Ionicons name="checkmark-circle" size={14} color={colors.primary} />
              <Text style={styles.goingText}>Going for it · on your CV plan</Text>
            </View>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.faint} />
      </Glass>
    </Pressable>
  );
}

/**
 * The Free certs page ((app)/certs.js), opened from the ribbon at the top right of the main tabs.
 * Owner 2026-12-15: "make the page look as important and as engaging as it is".
 *   hero     night-blue card: how many free certificates today, what they're worth, checked when
 *   start    the one to do first, big, with "Show me how"
 *   urgent   a code you may already have, with its countdown
 *   more     the other free exams, free course badges, money off
 *   explain  exam vs badge, side by side
 *   share    "Know someone who needs this?" (the TikTok loop)
 * `tries` reloads it (pull down).
 */
export default function FreeExams({ tries = 0 }) {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(0);

  useEffect(() => {
    let on = true;
    api('/vouchers', { method: 'GET', nextBuild: true })
      .then((r) => on && (setData({ offers: r.offers || [], at: r.scannedAt }), setFailed(false)))
      .catch(() => on && setFailed(true));
    return () => {
      on = false;
    };
  }, [tries, again]);

  const show = (o) => (haptic.tap(), setOpen(o));

  // could not load: say so (never "nothing is open", which would be untrue)
  if (!data && failed)
    return (
      <View style={styles.wrap}>
        <Text style={styles.none}>{"We couldn't load the free certificates just now."}</Text>
        <Pressable onPress={() => setAgain((n) => n + 1)} style={styles.retry} accessibilityRole="button">
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      </View>
    );
  if (!data) return <ActivityIndicator color={colors.primary} style={{ marginTop: 80 }} />;

  const offers = data.offers;
  const free = offers.filter(isFree);
  const start = offers.find((o) => o.status === 'open' && o.kind === 'free_exam') || free[0];
  const urgent = offers.filter((o) => o.status === 'holders_only');
  const exams = offers.filter((o) => o !== start && o.status === 'open' && (o.kind === 'free_exam' || o.kind === 'free_if_eligible'));
  const badges = offers.filter((o) => o !== start && o.status === 'open' && o.kind === 'free_training');
  const off = offers.filter((o) => o.status === 'open' && (o.kind === 'discount' || o.kind === 'prize_draw'));

  const share = () => {
    const names = free.slice(0, 4).map((o) => `✅ ${o.certification} (${o.provider})`);
    // link LAST: WhatsApp, LinkedIn... show it as the brand poster, and the poster opens it (server share-pages.js)
    const message = [`🎓 ${free.length} free tech certificates you can get right now:`, ...names, '', 'All official, with the steps to get them:', `${SHARE}/p/certs`].join('\n');
    sharePoster({ tag: 'Free certificates', title: `${free.length} free tech certificates you can get today`, sub: 'Official, from the companies themselves. Usually they cost thousands.', cta: 'Show me how to get them', message, subject: 'Free tech certificates' });
  };

  return (
    <View style={styles.wrap}>
      {/* hero: the number that makes you sit up */}
      <FadeInUp>
        <View style={styles.hero}>
          <LinearGradient colors={['#0A1230', brand.deep, '#1487FF']} locations={[0, 0.62, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <LinearGradient colors={['rgba(255,255,255,0.14)', 'rgba(255,255,255,0)']} locations={[0, 0.5]} style={StyleSheet.absoluteFill} />
          <View style={styles.heroTop}>
            <View style={styles.halo}>
              <Ionicons name="ribbon" size={26} color="#fff" />
            </View>
            <View style={styles.live}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>{data.at ? `Checked ${checkedOn(data.at)}` : 'Official offers'}</Text>
            </View>
          </View>
          <Text style={styles.heroNum}>{free.length}</Text>
          <Text style={styles.heroTitle}>{free.length === 1 ? 'free tech certificate you can get today' : 'free tech certificates you can get today'}</Text>
          <Text style={styles.heroSub}>Exams like these usually cost thousands of rands. Here they cost you nothing but your time.</Text>
          <View style={styles.trust}>
            <Ionicons name="shield-checkmark" size={15} color="rgba(255,255,255,0.85)" />
            <Text style={styles.trustText}>Only from Microsoft, AWS, Google, Oracle, Cisco and ISC2 themselves</Text>
          </View>
        </View>
      </FadeInUp>

      {/* start here: one clear next step */}
      {start ? (
        <FadeInUp delay={80} style={styles.section}>
          <Text style={styles.eyebrow}>Start here</Text>
          <Pressable onPress={() => show(start)} style={({ pressed }) => pressed && { opacity: 0.85 }} accessibilityRole="button">
            <Glass style={styles.start}>
              <Text style={[styles.kind, { color: colors.primary }]}>{`${start.provider} · ${label(start)}`}</Text>
              <Text style={styles.startTitle}>{start.certification}</Text>
              {start.meaning ? <Text style={styles.startText}>{start.meaning}</Text> : null}
              <View style={styles.facts}>
                {[start.steps?.length ? `${start.steps.length} steps` : null, deadline(start) || null, 'Free'].filter(Boolean).map((f) => (
                  <View key={f} style={styles.fact}>
                    <Text style={styles.factText}>{f}</Text>
                  </View>
                ))}
              </View>
              <View style={styles.go}>
                <BlueFill />
                <Text style={styles.goText}>Show me how</Text>
                <Ionicons name="arrow-forward" size={18} color="#fff" />
              </View>
            </Glass>
          </Pressable>
        </FadeInUp>
      ) : null}

      {/* a code you may already have, running out */}
      {urgent.map((o) => {
        const n = daysTo(o.examBy);
        return (
          <FadeInUp key={o.id} delay={140} style={styles.section}>
            <Pressable onPress={() => show(o)} style={({ pressed }) => pressed && { opacity: 0.85 }} accessibilityRole="button" accessibilityLabel={`${o.provider} ${o.certification}: already have a code? ${n} days left`}>
              <Glass style={styles.urgent}>
                <View style={styles.urgentNum}>
                  <Text style={styles.urgentBig}>{Math.max(0, n)}</Text>
                  <Text style={styles.urgentUnit}>{n === 1 ? 'day left' : 'days left'}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.urgentTitle}>{`Got a free ${o.provider} code?`}</Text>
                  <Text style={styles.urgentText}>{`Write ${o.certification} by ${day(o.examBy)}, or the free exam is gone.`}</Text>
                </View>
              </Glass>
            </Pressable>
          </FadeInUp>
        );
      })}

      {[
        ['More free exams', 'Pass the exam and the certificate is yours.', exams],
        ['Free courses with a badge', 'Learn for free and earn a badge from the company. A strong first line on your CV.', badges],
        ['Money off the exam', 'Not free, but cheaper.', off],
      ].map(([title, sub, list], gi) =>
        list.length ? (
          <FadeInUp key={title} delay={180 + gi * 60} style={styles.section}>
            <Text style={styles.h2}>{title}</Text>
            <Text style={styles.groupSub}>{sub}</Text>
            <View style={styles.list}>
              {list.map((o) => (
                <Row key={o.id} o={o} onOpen={show} />
              ))}
            </View>
          </FadeInUp>
        ) : null,
      )}
      {!offers.length ? <Text style={styles.none}>No free certificates are open right now. We check twice a week, so look again soon.</Text> : null}

      {/* what they mean */}
      <FadeInUp delay={320} style={styles.section}>
        <Text style={styles.h2}>Exam or badge?</Text>
        <View style={styles.tiles}>
          <Glass style={styles.tile}>
            <Ionicons name="school-outline" size={22} color={colors.text} />
            <Text style={styles.tileTitle}>Certification exam</Text>
            <Text style={styles.tileText}>{"The test employers look for. Like a driver's licence for a tech skill."}</Text>
          </Glass>
          <Glass style={styles.tile}>
            <Ionicons name="ribbon-outline" size={22} color={colors.text} />
            <Text style={styles.tileTitle}>Course badge</Text>
            <Text style={styles.tileText}>Proof you finished a company course. Your first step, and great on your CV.</Text>
          </Glass>
        </View>
      </FadeInUp>

      {/* pass it on */}
      {free.length ? (
        <FadeInUp delay={360} style={styles.section}>
          <Pressable onPress={share} style={({ pressed }) => pressed && { opacity: 0.8 }} accessibilityRole="button">
            <Glass style={styles.shareCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.shareTitle}>Know someone who needs this?</Text>
                <Text style={styles.shareText}>Send them the free certificates. It could change their year.</Text>
              </View>
              <View style={styles.shareBtn}>
                <Ionicons name="share-social-outline" size={20} color={colors.text} />
              </View>
            </Glass>
          </Pressable>
        </FadeInUp>
      ) : null}

      <View style={styles.warn}>
        <Ionicons name="alert-circle-outline" size={18} color={colors.muted} />
        <Text style={styles.warnText}>Never pay anyone for a free voucher. Real ones only come from the company itself, never from WhatsApp or Telegram.</Text>
      </View>

      <Sheet visible={!!open} onClose={() => setOpen(null)}>
        {open ? <Detail o={open} onClose={() => setOpen(null)} /> : null}
      </Sheet>
    </View>
  );
}

function Detail({ o, onClose }) {
  const when = deadline(o);
  const { add, has } = useCertGoals();
  const going = has(o.id);
  // "I'm going for this": it goes on their locked future CV (owner 2026-12-15: "so they salivate at that new cert")
  const goFor = () => {
    haptic.success();
    add(o);
    onClose();
    showFutureCv();
  };
  const go = () => {
    haptic.tap();
    WebBrowser.openBrowserAsync(o.url).catch(() => {});
  };
  return (
    <View style={styles.detail}>
      <Text style={styles.kind}>{label(o)}</Text>
      <Text style={styles.dTitle}>{o.certification}</Text>
      <Text style={styles.meta}>{[o.provider, when].filter(Boolean).join('  ·  ')}</Text>

      {o.meaning ? (
        <>
          <Text style={styles.dHead}>What it means for you</Text>
          <Text style={styles.dText}>{o.meaning}</Text>
        </>
      ) : null}
      {o.who ? (
        <>
          <Text style={styles.dHead}>Who can get it</Text>
          <Text style={styles.dText}>{o.who}</Text>
        </>
      ) : null}
      {o.steps?.length ? (
        <>
          <Text style={styles.dHead}>How to get it</Text>
          {o.steps.map((s, i) => (
            <View key={i} style={styles.step}>
              <Text style={styles.stepN}>{i + 1}</Text>
              <Text style={[styles.dText, { flex: 1 }]}>{s}</Text>
            </View>
          ))}
        </>
      ) : null}
      {o.source === 'checked' ? <Text style={styles.checked}>{`Checked by us on ${day(o.checkedAt)} ${o.checkedAt.slice(0, 4)}.`}</Text> : null}

      <Pressable onPress={go} style={({ pressed }) => [styles.btn, pressed && { opacity: 0.85 }]} accessibilityRole="link">
        <BlueFill />
        <Text style={styles.btnText}>{`Open ${o.provider}'s official page`}</Text>
        <Ionicons name="open-outline" size={17} color="#fff" />
      </Pressable>
      {o.status === 'open' || o.status === 'holders_only' ? (
        <Pressable onPress={going ? () => (haptic.tap(), onClose(), showFutureCv()) : goFor} style={({ pressed }) => [styles.goFor, pressed && { opacity: 0.7 }]} accessibilityRole="button">
          <Ionicons name={going ? 'checkmark-circle' : 'ribbon-outline'} size={18} color={colors.primary} />
          <Text style={styles.goForText}>{going ? 'On your CV plan - see it' : "I'm going for this - add it to my CV"}</Text>
        </Pressable>
      ) : null}
      <Pressable onPress={() => shareCert(o)} style={({ pressed }) => [styles.goFor, pressed && { opacity: 0.7 }]} accessibilityRole="button">
        <Ionicons name="share-social-outline" size={18} color={colors.primary} />
        <Text style={styles.goForText}>Share this free certificate</Text>
      </Pressable>
      <Pressable onPress={onClose} style={styles.close} accessibilityRole="button">
        <Text style={styles.closeText}>Close</Text>
      </Pressable>
    </View>
  );
}

/** One free certificate, shared as the brand poster with its words (the link opens /p/cert/:id). */
function shareCert(o) {
  const when = deadline(o);
  const message = [`🎓 Free: ${o.certification} (${o.provider})`, when ? `⏳ ${when}` : '', `\n👉 How to get it:\n${SHARE}/p/cert/${encodeURIComponent(o.id)}`].filter(Boolean).join('\n');
  const kind = o.kind === 'free_training' ? `Free badge from ${o.provider}` : o.kind === 'free_if_eligible' ? `Free from ${o.provider} if you qualify` : `Free exam from ${o.provider}`;
  sharePoster({ tag: 'Free certificate', title: o.certification, sub: [kind, when].filter(Boolean).join('  ·  '), cta: 'Show me how to get it', message, subject: o.certification });
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 4 },
  hero: { borderRadius: 24, overflow: 'hidden', padding: 22, paddingTop: 20 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  halo: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)' },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.12)' },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#4ADE80' },
  liveText: { fontFamily: font.medium, fontSize: 12, color: '#fff' },
  heroNum: { fontFamily: font.light, fontSize: 84, lineHeight: 90, letterSpacing: -4, color: '#fff', marginTop: 14, marginLeft: -3 },
  heroTitle: { fontFamily: font.semibold, fontSize: 21, lineHeight: 27, letterSpacing: -0.5, color: '#fff' },
  heroSub: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: 'rgba(255,255,255,0.8)', marginTop: 8 },
  trust: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, marginTop: 16, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.25)' },
  trustText: { flex: 1, fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: 'rgba(255,255,255,0.85)' },
  section: { marginTop: 26 },
  eyebrow: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginBottom: 8 },
  start: { padding: 20 },
  startTitle: { fontFamily: font.semibold, fontSize: 22, lineHeight: 28, letterSpacing: -0.6, color: colors.text, marginTop: 4 },
  startText: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.muted, marginTop: 8 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 14 },
  fact: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: 'rgba(23,26,32,0.06)' },
  factText: { fontFamily: font.medium, fontSize: 12, color: colors.text },
  go: { marginTop: 16, minHeight: 50, borderRadius: radius.control, overflow: 'hidden', flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  goText: { fontFamily: font.semibold, fontSize: 16, color: '#fff' },
  urgent: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 18 },
  urgentNum: { alignItems: 'center', minWidth: 62 },
  urgentBig: { fontFamily: font.light, fontSize: 40, lineHeight: 44, letterSpacing: -1.5, color: '#B42318' },
  urgentUnit: { fontFamily: font.regular, fontSize: 12, color: '#B42318' },
  urgentTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.text },
  urgentText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 2 },
  tiles: { flexDirection: 'row', gap: 10, marginTop: 10 },
  tile: { flex: 1, padding: 16, gap: 6 },
  tileTitle: { fontFamily: font.semibold, fontSize: 15, color: colors.text, marginTop: 4 },
  tileText: { fontFamily: font.regular, fontSize: 13, lineHeight: 19, color: colors.muted },
  shareCard: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18 },
  shareTitle: { fontFamily: font.semibold, fontSize: 16, color: colors.text },
  shareText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 2 },
  shareBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(23,26,32,0.06)' },
  groupSub: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 2 },
  h2: { fontFamily: font.semibold, fontSize: 18, letterSpacing: -0.4, color: colors.text },
  sub: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 6 },
  list: { gap: 10, marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  kind: { fontFamily: font.medium, fontSize: 13, color: colors.text },
  cert: { fontFamily: font.semibold, fontSize: 16, lineHeight: 21, letterSpacing: -0.2, color: colors.text, marginTop: 3 },
  meta: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 3 },
  retry: { alignSelf: 'flex-start', marginTop: 8, paddingVertical: 8 },
  retryText: { fontFamily: font.medium, fontSize: 15, color: colors.primary },
  none: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.text, marginTop: 14 },
  warn: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 22 },
  warnText: { flex: 1, fontFamily: font.regular, fontSize: 13, lineHeight: 19, color: colors.muted },
  detail: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 },
  dTitle: { fontFamily: font.semibold, fontSize: 21, lineHeight: 27, letterSpacing: -0.5, color: colors.text, marginTop: 4 },
  dHead: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 18, marginBottom: 4 },
  dText: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: colors.text },
  step: { flexDirection: 'row', gap: 10, marginTop: 6 },
  stepN: { width: 22, height: 22, borderRadius: 11, overflow: 'hidden', textAlign: 'center', lineHeight: 22, fontFamily: font.semibold, fontSize: 12, color: colors.text, backgroundColor: 'rgba(23,26,32,0.07)' },
  checked: { fontFamily: font.regular, fontSize: 13, color: colors.faint, marginTop: 16 },
  btn: { marginTop: 22, minHeight: 50, borderRadius: radius.control, overflow: 'hidden', flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: font.semibold, fontSize: 16, color: '#fff' },
  close: { alignItems: 'center', paddingVertical: 14 },
  goingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  goingText: { fontFamily: font.semibold, fontSize: 12, color: colors.primary },
  goFor: { marginTop: 10, minHeight: 48, borderRadius: radius.control, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,91,235,0.08)' },
  goForText: { fontFamily: font.semibold, fontSize: 15, color: colors.primary },
  closeText: { fontFamily: font.medium, fontSize: 15, color: colors.muted },
});
