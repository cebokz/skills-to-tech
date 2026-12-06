/**
 * The tailored CV for ONE job - a full page, like My CV (owner 2026-12-05).
 *
 *   /job-cv/<vacancyId>          the CV made earlier for this job
 *   /job-cv/<vacancyId>?make=1   make it now (AI tailoring), then show it
 *
 * Someone working on 10 jobs gets 10 different CVs, so the page proves this
 * one is for THIS job: "Tailored for Data Engineer @ Acme" and a "What we
 * changed for this job" card (job skills now on the CV, finished courses
 * added, new headline). Then "Send your CV for this job" (components/cv/ShareCv: PDF or Word,
 * WhatsApp / a friend / save), the CV itself, and Apply at the bottom.
 */
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useCv } from '../../../lib/cv-context';
import { useAuth } from '../../../lib/auth-context';
import { Button, Message, haptic } from '../../../components/ui';
import CvDocument from '../../../components/cv/CvDocument';
import ShareCv from '../../../components/cv/ShareCv';
import { colors, font, shadow } from '../../../theme';
import ScreenHeader from '../../../components/ScreenHeader';

const AMBER = '#B54708';
const fmt = (d) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** One estimate as a labelled bar. */
function Meter({ label, sub, value }) {
  if (value == null) return null;
  const tone = value >= 80 ? colors.success : value >= 50 ? colors.accent : AMBER;
  return (
    <View style={styles.meter}>
      <View style={styles.meterTop}>
        <Text style={styles.meterLabel}>{label}</Text>
        <Text style={[styles.meterPct, { color: tone }]}>{`${value}%`}</Text>
      </View>
      <View style={styles.meterTrack}>
        <View style={[styles.meterFill, { width: `${value}%`, backgroundColor: tone }]} />
      </View>
      <Text style={styles.meterSub}>{sub}</Text>
    </View>
  );
}

/**
 * How this CV stands for this job. Three SEPARATE estimates (owner 2026-12-06):
 * how well the CV shows what they have, how well they match the job, and
 * whether job websites can read the file. Never a promise (owner: "NEVER A
 * GUARANTEE"), never the employer's own score.
 */
function Standing({ t }) {
  const s = t.scores;
  const failed = (t.checks || []).filter((c) => !c.ok);
  return (
    <View style={[styles.changes, shadow.card]}>
      <Text style={styles.changesTitle}>How this CV looks for this job</Text>
      <Meter label="Your CV shows your skills" sub="How well this CV shows what you really have." value={s.optimisation} />
      <Meter label="You match the job" sub="How much of what the job asks for you have now." value={s.suitability} />
      <Meter label="Job websites can read it" sub="Checks on the real Word file: text, headings, dates." value={s.formatting} />
      {failed.length ? <Text style={styles.warnText}>{`To check: ${failed.map((c) => c.name).join(', ')}.`}</Text> : null}

      {t.knockouts?.length ? (
        <View style={styles.basic}>
          <Ionicons name="alert-circle" size={20} color={AMBER} />
          <View style={{ flex: 1 }}>
            <Text style={styles.basicTitle}>The job asks for something you do not show yet</Text>
            {t.knockouts.map((k) => (
              <Text key={k} style={styles.basicText}>{`• ${k}`}</Text>
            ))}
            <Text style={styles.basicText}>Employers may filter on this. You can still apply.</Text>
          </View>
        </View>
      ) : null}

      {t.gaps?.missing?.length ? (
        <View style={styles.change}>
          <Ionicons name="school" size={20} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={styles.changeText}>Skills to learn next for jobs like this</Text>
            <Text style={styles.headline}>{t.gaps.missing.join(', ')}</Text>
            <Text style={styles.linkNote}>We never put these on your CV until you finish a course.</Text>
          </View>
        </View>
      ) : null}

      {t.gaps?.unverified?.length ? (
        <View style={styles.change}>
          <Ionicons name="help-circle" size={20} color={colors.muted} />
          <View style={{ flex: 1 }}>
            <Text style={styles.changeText}>Do you have these? Add them to My CV if you do</Text>
            <Text style={styles.headline}>{t.gaps.unverified.join(', ')}</Text>
          </View>
        </View>
      ) : null}

      {t.askCandidate?.length ? (
        <View style={styles.change}>
          <Ionicons name="bulb" size={20} color="#B54708" />
          <View style={{ flex: 1 }}>
            <Text style={styles.changeText}>Make it stronger with real numbers</Text>
            {t.askCandidate.map((q) => (
              <Text key={q} style={styles.headline}>{`• ${q}`}</Text>
            ))}
          </View>
        </View>
      ) : null}

      <Text style={styles.estimate}>Our estimates only - not the employer’s score. No CV can promise an interview.</Text>
    </View>
  );
}

export default function JobCv() {
  const { id, make } = useLocalSearchParams();
  const { cv, shortlist, makeJobCv, loadJobCv } = useCv();
  const { user } = useAuth();
  const job = shortlist.find((j) => j.vacancyId === id);
  const applyUrl = job?.applyUrl || job?.plan?.job?.applyUrl || null;

  const [data, setData] = useState(null); // { cv: { profile, skills }, tailoring, at }
  const [making, setMaking] = useState(false);
  const [error, setError] = useState('');

  async function build() {
    setError('');
    setMaking(true);
    try {
      const r = await makeJobCv(id);
      haptic.success();
      setData(r);
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setMaking(false);
    }
  }

  useEffect(() => {
    if (make === '1') {
      build();
      return;
    }
    loadJobCv(id)
      .then((r) => (r.cv ? setData(r) : build()))
      .catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, make]);

  const name = data?.cv?.profile?.fullName || user?.displayName || '';
  const t = data?.tailoring;
  const title = t?.job?.title || job?.title || 'this job';
  const employer = t?.job?.employer || job?.employer || '';
  // printed on the CV and in the file name: "Application for: Data Engineer at Acme Bank"
  const target = useMemo(() => ({ title, employer }), [title, employer]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader title="Your tailored CV" fallback="/progress" />

      {making || !data ? (
        <View style={styles.center}>
          {error ? (
            <>
              <Message error={error} />
              <View style={{ marginTop: 16, alignSelf: 'stretch' }}>
                <Button title="Try again" icon="refresh" onPress={build} />
              </View>
            </>
          ) : (
            <>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.wait}>{making ? `Tailoring your CV for ${title}${employer ? ` @ ${employer}` : ''}...` : 'Loading your CV...'}</Text>
              {making ? (
                <Text style={styles.waitSub}>
                  {"We are rewriting it in this job's words. We check every line against your real CV. This can take up to 2 minutes."}
                </Text>
              ) : null}
            </>
          )}
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.scroll}>
            {/* which job this CV is for */}
            <View style={styles.forJob}>
              <Text style={styles.eyebrow}>{t?.status === 'basic' ? 'YOUR CV FOR' : 'TAILORED FOR'}</Text>
              <Text style={styles.role}>{title}</Text>
              {employer ? <Text style={styles.employer}>{`@ ${employer}`}</Text> : null}
              {data.at ? <Text style={styles.made}>{`Made ${fmt(data.at)}`}</Text> : null}
            </View>

            {/* the AI was busy: say so honestly, never call it tailored */}
            {t?.status === 'basic' ? (
              <View style={styles.basic}>
                <Ionicons name="alert-circle" size={20} color={AMBER} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.basicTitle}>Not fully tailored yet</Text>
                  <Text style={styles.basicText}>
                    {"Our writing tool was busy. This is your own CV with this job's skills first. Try again to rewrite it for this job."}
                  </Text>
                  <Pressable onPress={build} style={styles.basicBtn} hitSlop={6} accessibilityRole="button">
                    <Ionicons name="refresh" size={16} color="#fff" />
                    <Text style={styles.basicBtnText}>Try again</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {/* what changed for this job */}
            {t ? (
              <View style={[styles.changes, shadow.card]}>
                <Text style={styles.changesTitle}>What we changed for this job</Text>
                {t.matched?.length ? (
                  <View style={styles.change}>
                    <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                    <View style={{ flex: 1 }}>
                      <Text
                        style={styles.changeText}
                      >{`${t.matched.length} of ${t.asked || t.matched.length} skills this job asks for are at the top of your CV`}</Text>
                      <View style={styles.chips}>
                        {t.matched.map((m) => (
                          <Text key={m} style={styles.chip}>
                            {m}
                          </Text>
                        ))}
                      </View>
                    </View>
                  </View>
                ) : null}
                {t.courses?.length ? (
                  <View style={styles.change}>
                    <Ionicons name="school" size={20} color={colors.primary} />
                    <Text style={[styles.changeText, { flex: 1 }]}>{`Courses you finished are on it: ${t.courses.join(', ')}`}</Text>
                  </View>
                ) : null}
                {t.proof?.length ? (
                  <View style={styles.change}>
                    <Ionicons name="link" size={20} color={colors.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.changeText}>{`Your proof ${t.proof.length === 1 ? 'link is' : 'links are'} on it`}</Text>
                      {t.proof.map((l) => (
                        <View key={l.url}>
                          <Text style={styles.headline} numberOfLines={1}>{`${l.label}: ${l.url.replace(/^https:\/\//, '')}`}</Text>
                          {l.note ? <Text style={styles.linkNote}>{l.note}</Text> : null}
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}
                {t.headline?.after && t.headline.after !== t.headline.before ? (
                  <View style={styles.change}>
                    <Ionicons name="create" size={20} color={colors.accent} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.changeText}>New headline for this job</Text>
                      <Text style={styles.headline}>{`"${t.headline.after}"`}</Text>
                    </View>
                  </View>
                ) : null}
                {t.summary ? (
                  <View style={styles.change}>
                    <Ionicons name="person" size={20} color={colors.accent} />
                    <Text style={[styles.changeText, { flex: 1 }]}>Your profile summary is written for this job</Text>
                  </View>
                ) : null}
                {t.reworded ? (
                  <View style={styles.change}>
                    <Ionicons name="briefcase" size={20} color={colors.accent} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.changeText}>{`${t.reworded} of ${t.bullets || t.reworded} work points use this job's words`}</Text>
                      <Text style={styles.headline}>Same facts from your CV. Nothing is made up. The most useful points come first.</Text>
                    </View>
                  </View>
                ) : null}
                <View style={styles.change}>
                  <Ionicons name="document-text" size={20} color={colors.muted} />
                  <Text style={[styles.changeText, { flex: 1 }]}>
                    {t.checks?.length
                      ? `Simple layout that job websites (ATS) can read. ${t.checks.filter((c) => c.ok).length} of ${t.checks.length} file checks passed.`
                      : 'Simple layout that job websites (ATS) can read.'}
                  </Text>
                </View>
              </View>
            ) : null}

            {/* how it stands: three separate estimates + what is still missing */}
            {t?.scores ? <Standing t={t} /> : null}

            {/* send it: PDF (recommended) or Word, WhatsApp / friend / save */}
            <View style={[styles.changes, shadow.card]}>
              <Text style={styles.changesTitle}>Send your CV for this job</Text>
              <ShareCv profile={data.cv.profile} name={name} skills={data.cv.skills} target={target} />
            </View>

            {/* the CV itself */}
            <View style={[styles.page, shadow.card]}>
              <CvDocument profile={data.cv.profile} name={name} photo={cv?.photo || null} skills={data.cv.skills} />
            </View>

            <Pressable onPress={build} style={styles.again} hitSlop={8}>
              <Ionicons name="refresh" size={16} color={colors.primary} />
              <Text style={styles.againText}>Make it again</Text>
            </Pressable>
          </ScrollView>

          {/* actions, always in reach */}
          {applyUrl ? (
            <SafeAreaView edges={['bottom']} style={styles.actions}>
              <Pressable onPress={() => (haptic.tap(), Linking.openURL(applyUrl).catch(() => {}))} style={styles.apply} hitSlop={6} accessibilityRole="button">
                <Text style={styles.applyText}>Apply for this job</Text>
                <Ionicons name="open-outline" size={16} color={colors.primary} />
              </Pressable>
            </SafeAreaView>
          ) : null}
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  wait: { fontFamily: font.bold, fontSize: 16, color: colors.text, textAlign: 'center', marginTop: 18 },
  waitSub: { fontFamily: font.medium, fontSize: 14, color: colors.muted, marginTop: 6 },
  scroll: { padding: 20, paddingBottom: 32, gap: 16 },
  forJob: { gap: 2 },
  eyebrow: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.6, color: colors.accent },
  role: { fontFamily: font.extrabold, fontSize: 24, lineHeight: 30, color: colors.text, letterSpacing: -0.4, marginTop: 4 },
  employer: { fontFamily: font.semibold, fontSize: 15, color: colors.muted },
  made: { fontFamily: font.medium, fontSize: 13, color: colors.faint, marginTop: 4 },
  basic: { flexDirection: 'row', gap: 10, backgroundColor: '#FFFAEB', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: '#FEDF89' },
  basicTitle: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  basicText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: '#344054', marginTop: 4 },
  basicBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 12,
    backgroundColor: colors.primary,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  basicBtnText: { fontFamily: font.bold, fontSize: 14, color: '#fff' },
  changes: { backgroundColor: colors.bg, borderRadius: 20, padding: 16, gap: 14 },
  changesTitle: { fontFamily: font.bold, fontSize: 16, color: colors.text },
  change: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  changeText: { fontFamily: font.semibold, fontSize: 14, lineHeight: 20, color: colors.text },
  headline: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: '#344054', marginTop: 4 },
  meter: { gap: 6 },
  meterTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  meterLabel: { fontFamily: font.semibold, fontSize: 14, color: colors.text },
  meterPct: { fontFamily: font.extrabold, fontSize: 16 },
  meterTrack: { height: 6, borderRadius: 3, backgroundColor: colors.field, overflow: 'hidden' },
  meterFill: { height: 6, borderRadius: 3 },
  meterSub: { fontFamily: font.regular, fontSize: 12, color: colors.muted },
  warnText: { fontFamily: font.medium, fontSize: 13, color: AMBER },
  estimate: { fontFamily: font.medium, fontSize: 12, lineHeight: 17, color: colors.faint },
  linkNote: { fontFamily: font.regular, fontStyle: 'italic', fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  chip: {
    fontFamily: font.semibold,
    fontSize: 13,
    color: '#067647',
    backgroundColor: colors.successSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  page: { backgroundColor: '#fff', borderRadius: 12, padding: 20 },
  again: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 6 },
  againText: { fontFamily: font.bold, fontSize: 14, color: colors.primary },
  actions: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 4,
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  apply: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12 },
  applyText: { fontFamily: font.bold, fontSize: 15, color: colors.primary },
});
