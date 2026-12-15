/**
 * The calm In progress tab - PREVIEW builds only (lib/preview.js).
 * Owner 2026-12-14: "courses only, showing time to closing date and for which job. Upload proof,
 * that's it. Group courses by job; when they are all done for a job we then see my ATS CV."
 *
 * FEELING: "these are my courses, this is how long I have - and look, that one is done."
 *
 * DESIGN
 *   - One card per job: the job, when it closes, then its courses. Nothing else.
 *   - Each course: its name, a quiet "Remove", then Open course and Upload proof side by side. The next
 *     one to do has the solid blue button. Done = a green tick.
 *     Remove asks first. Taking off a job's last course also offers to remove the job.
 *   - WOW: the last proof is accepted -> the courses fold away and "Make my ATS CV" appears.
 *     (A CV made earlier always stays reachable, even if a course is added later.)
 *   - Tap the job's name for everything else (apply, how it went, remove): app/(app)/my-job/[id].js.
 *   - Other courses: skills with no job on this page. They have no job plan to hold a proof, so they
 *     are marked as done instead.
 * Owner 2026-12-15: "this is your dashboard for courses - what you are studying, why, and by when you
 * must be finished, so when you are done you claim your new CV, tailor-made for that job to get through
 * the ATS so a human views it. Explain it in images, one view, very low learning curve."
 * Then (same day): "that was overwhelming - a group of courses per job, like a card: job title, days
 * to closing date, its courses with a clear chevron like the rest of the app; tap and there are places
 * to upload the certificate and links for projects. That's it."
 *   - top: CvPath, folded ("How you get seen": three pictures and one ATS sentence when opened)
 *   - each job: title, employer, days to closing; course rows with a chevron; tapped: Open the course,
 *     Upload your certificate (CalmProof, with project links), Remove. All done: "Claim my CV for this job".
 * TECHNOLOGY: useCv() shortlist / chasing / completeChase, CalmProof, HuntHero.priority (order).
 */
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useCv } from '../../lib/cv-context';
import { dueInfo } from '../../lib/chasing';
import { priority, daysTo } from './HuntHero';
import CalmProof from './CalmProof';
import { FadeInUp } from '../motion';
import { Message, haptic } from '../ui';
import { Glass } from '../glass';
import { BlueFill } from '../brand';
import { useCertGoals } from '../../lib/cert-goals';
import { ask } from '../Ask';
import CertProof, { POINTS } from './CertProof';
import { colors, font, radius } from '../../theme';

// a must-have course added later, one at a time, is stored as edge + kind 'job' (server plan-routes): it still counts
const isMust = (n) => !n.edge || n.kind === 'job';
const isDone = (n) => n.status === 'certified' || n.status === 'have';

/** must-haves now / after the courses / in the advert, from a plan (plan-routes view) */
export function planCounts(plan) {
  if (!plan) return null;
  const req = (plan.need || []).filter(isMust);
  const done = req.filter(isDone).length;
  const have = (plan.have || []).length;
  const out = [...(plan.skipped || []), ...(plan.toConfirm || [])];
  return { now: have + done, will: have + req.length, of: have + req.length + out.length, courses: req.length - done, outOfReach: out };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDay = (d) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const left = (d) => (d < 0 ? 'Closed' : d === 0 ? 'Closes today' : d === 1 ? '1 day left' : `${d} days left`);
const openLink = (url) => {
  haptic.tap();
  Linking.openURL(url).catch(() => {});
};

/** One course: open it, then upload proof (or a tick when it's done). `first` = the one to do next. */
/**
 * One course: a row with a chevron, like the rest of the app. Tapped: open the course, upload your
 * certificate (with links to your projects, e.g. GitHub - CalmProof), and a quiet Remove. Done = a tick.
 */
function Course({ name, url, done, doneText = 'Done', note, sub, icon = 'book-outline', removeLabel = 'Remove this course', action, onRemove }) {
  const [open, setOpen] = useState(false);
  if (done)
    return (
      <View style={styles.row}>
        <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
        <Text style={[styles.courseName, { color: colors.muted }]}>{name}</Text>
        <Text style={styles.doneText}>{doneText}</Text>
      </View>
    );
  return (
    <View>
      <Pressable
        onPress={() => (haptic.select(), setOpen((o) => !o))}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${name}${note ? `. ${note}` : ''}. ${open ? 'Close' : 'Open to upload your certificate'}`}
      >
        <Ionicons name={icon} size={18} color={colors.text} />
        <View style={{ flex: 1 }}>
          <Text style={styles.courseName}>{name}</Text>
          {sub ? <Text style={styles.sub}>{sub}</Text> : null}
          {note ? <Text style={styles.note}>{note}</Text> : null}
        </View>
        <View style={styles.chev}>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.primary} />
        </View>
      </Pressable>
      {open ? (
        <FadeInUp style={styles.body}>
          {url ? (
            <Pressable onPress={() => openLink(url)} style={({ pressed }) => [styles.btn, pressed && { opacity: 0.6 }]} accessibilityRole="link" accessibilityLabel={`Open the ${name} course`}>
              <Ionicons name="play-circle-outline" size={18} color={colors.text} />
              <Text style={styles.btnText}>Open the course</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={action.run} style={({ pressed }) => [styles.btn, styles.btnMain, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={`${action.title}: ${name}`}>
            <BlueFill />
            <Ionicons name={action.icon || 'cloud-upload-outline'} size={18} color="#fff" />
            <Text style={[styles.btnText, { color: '#fff' }]}>{action.title}</Text>
          </Pressable>
          {action.hint ? <Text style={styles.hint}>{action.hint}</Text> : null}
          <Text onPress={onRemove} style={styles.removeText} accessibilityRole="button" accessibilityLabel={`Remove ${name}`}>
            {removeLabel}
          </Text>
        </FadeInUp>
      ) : null}
    </View>
  );
}

/** One job: its title, days to the closing date, and its courses. Tap the title for the job's own page. */
function JobCourses({ job, onProof, onRemove }) {
  const { plan } = job;
  const need = plan?.need || [];
  const todo = need.filter((n) => !isDone(n));
  const made = !!plan?.cvGeneratedAt;
  const allDone = !!plan && !todo.length;
  const days = daysTo(job.closingDate);
  const openJob = () => (haptic.tap(), router.push({ pathname: '/my-job/[id]', params: { id: job.vacancyId } }));
  return (
    <Glass style={styles.card}>
      <Pressable onPress={openJob} style={({ pressed }) => [styles.head, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={`${job.title} at ${job.employer}. ${left(days)}. Open this job`}>
        <View style={{ flex: 1 }}>
          <Text style={styles.job} numberOfLines={2}>
            {job.title}
          </Text>
          <Text style={styles.employer} numberOfLines={1}>
            {job.employer}
          </Text>
        </View>
        <View style={styles.days}>
          <Text style={[styles.daysNum, days <= 7 && { color: '#B42318' }, days <= 0 && styles.today]}>{days <= 0 ? 'Today' : days}</Text>
          <Text style={styles.daysText}>{days <= 0 ? 'closes today' : days === 1 ? 'day to closing' : 'days to closing'}</Text>
        </View>
      </Pressable>

      {!plan ? <Text style={[styles.allDoneText, styles.pad]}>Tap the job to see its courses.</Text> : null}
      {need.length ? (
        <View style={styles.list}>
          {need.map((n) => (
            <Course
              key={n.key}
              name={n.name}
              url={n.resources?.[0]?.url}
              done={isDone(n)}
              note={n.status === 'rejected' ? 'Proof not accepted. Try again.' : ''}
              action={{ title: 'Upload your certificate', hint: 'You can add links to your projects too, e.g. GitHub.', run: () => onProof(job, n.key) }}
              onRemove={() => onRemove(job, n)}
            />
          ))}
        </View>
      ) : null}

      {allDone || made ? (
        <FadeInUp style={styles.ready}>
          <Pressable
            onPress={() => (haptic.tap(), router.push(`/job-cv/${job.vacancyId}${made ? '' : '?make=1'}`))}
            style={({ pressed }) => [styles.cv, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
          >
            <BlueFill />
            <Text style={styles.cvText}>{made ? 'Open my CV for this job' : 'Claim my CV for this job'}</Text>
          </Pressable>
        </FadeInUp>
      ) : null}
    </Glass>
  );
}

export default function CalmProgress() {
  const { chasing, shortlist, completeChase, removeChase, removeJobCourse, unshortlistJob } = useCv();
  const { goals, remove: removeGoal } = useCertGoals(); // free certs they're going for (Free certs page)
  const [certProof, setCertProof] = useState(null); // the goal whose proof is being uploaded
  const [proof, setProof] = useState(null); // { vacancyId, key, open }
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const jobs = [...shortlist].sort((a, b) => priority(a) - priority(b));
  const others = chasing.filter((c) => !c.vacancyId || !shortlist.some((s) => s.vacancyId === c.vacancyId));
  const proofJob = proof && shortlist.find((j) => j.vacancyId === proof.vacancyId);

  /** Run a removal and say what happened. */
  async function take(run, done) {
    setMsg('');
    setError('');
    try {
      await run();
      haptic.success();
      setMsg(done);
    } catch (e) {
      haptic.error();
      setError(e.message);
    }
  }
  function removeCourse(job, n) {
    haptic.tap();
    const off = { text: 'Remove course', style: 'destructive', onPress: () => take(() => removeJobCourse(job.vacancyId, n.key), `${n.name} removed.`) };
    if ((job.plan?.need || []).length > 1) return ask(`Remove ${n.name}?`, `It comes off ${job.title}. You can add it again from the job.`, [{ text: 'Keep it', style: 'cancel' }, off]);
    ask(`Remove ${n.name}?`, `It is the only course for ${job.title}. Do you want to remove the job too?`, [
      { text: 'Keep it', style: 'cancel' },
      off,
      { text: 'Remove job too', style: 'destructive', onPress: () => take(() => unshortlistJob(job.vacancyId), `${job.title} removed.`) },
    ]);
  }
  function removeOther(c) {
    haptic.tap();
    ask(`Remove ${c.name}?`, 'It comes off In progress.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Remove course', style: 'destructive', onPress: () => take(() => removeChase(c.id), `${c.name} removed.`) },
    ]);
  }

  function finishSkill(c) {
    haptic.tap();
    ask(`Finished ${c.name}?`, 'It joins your tech stack.', [
      { text: 'Not yet', style: 'cancel' },
      {
        text: 'Yes, done',
        onPress: async () => {
          setError('');
          try {
            const r = await completeChase(c.id);
            haptic.success();
            setMsg(r?.addedToBaseline ? `${c.name} is now in your tech stack.` : `${c.name} completed.`);
          } catch (e) {
            haptic.error();
            setError(e.message);
          }
        },
      },
    ]);
  }

  return (
    <View>
      {/* "How you get seen" (CvPath folded) is hidden - owner 2026-12-15: "no need for it" */}

      <Message error={error} success={msg} />

      <View style={{ gap: 10 }}>
        {jobs.map((j) => (
          <JobCourses key={j.vacancyId} job={j} onProof={(job, key) => (haptic.tap(), setMsg(''), setError(''), setProof({ vacancyId: job.vacancyId, key, open: true }))} onRemove={removeCourse} />
        ))}

        {/* free certificates and badges they picked on Free certs - on their CV plan, so also on Baseline */}
        {goals.length ? (
          <Glass style={styles.card}>
            <Text style={styles.job}>Free certificates</Text>
            <View style={styles.list}>
              {goals.map((g) => (
                <Course
                  key={g.id}
                  name={g.name}
                  icon="ribbon-outline"
                  done={g.certificate?.status === 'accepted'}
                  doneText={`On your CV · +${POINTS[g.kind] || 5}`}
                  url={/^https:\/\//.test(g.url || '') ? g.url : undefined}
                  sub={[g.provider, g.kind === 'Badge' ? `Free badge · ${POINTS.Badge} points` : `Free certification · ${POINTS.Certification} points`, g.by ? `get it by ${fmtDay(g.by)}` : null].filter(Boolean).join(' · ')}
                  note={g.certificate?.status === 'rejected' ? `Not accepted: ${g.certificate.reason}` : undefined}
                  removeLabel="Remove this certificate"
                  action={{
                    title: g.kind === 'Badge' ? 'Upload my badge' : 'Upload my certificate',
                    icon: 'cloud-upload-outline',
                    hint: 'We check it with AI before it counts.',
                    run: () => (haptic.tap(), setCertProof(g)),
                  }}
                  onRemove={() =>
                    ask(`Remove ${g.name}?`, 'It comes off your CV plan.', [
                      { text: 'Keep it', style: 'cancel' },
                      { text: 'Remove', style: 'destructive', onPress: () => (removeGoal(g.id), haptic.success(), setMsg(`${g.name} removed.`)) },
                    ])
                  }
                />
              ))}
            </View>
          </Glass>
        ) : null}

        {others.length ? (
          <Glass style={styles.card}>
            <Text style={styles.job}>Other courses</Text>
            {others.map((c) => (
              <Course key={c.id} name={c.name} url={c.resources?.[0]?.url} note={dueInfo(c).left} action={{ title: 'Mark as done', icon: 'checkmark-done', run: () => finishSkill(c) }} onRemove={() => removeOther(c)} />
            ))}
          </Glass>
        ) : null}
      </View>

      <CertProof goal={certProof} onClose={() => setCertProof(null)} onDone={(g) => setMsg(`${g.name} is on your CV.`)} />

      {proofJob ? (
        <CalmProof
          visible={proof.open}
          job={proofJob}
          courses={(proofJob.plan?.need || []).filter((n) => !isDone(n))}
          start={proof.key}
          onClose={() => setProof((p) => p && { ...p, open: false })}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16 },
  pad: { paddingTop: 12 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  job: { fontFamily: font.semibold, fontSize: 18, lineHeight: 23, color: colors.text, letterSpacing: -0.6 },
  employer: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 4 },
  days: { alignItems: 'flex-end', marginTop: -4 },
  daysNum: { fontFamily: font.light, fontSize: 32, lineHeight: 36, letterSpacing: -1.2, color: colors.text },
  today: { fontSize: 20, lineHeight: 26, letterSpacing: -0.8 },
  daysText: { fontFamily: font.regular, fontSize: 14, color: colors.muted, marginTop: -4 },
  list: { marginTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(23,26,32,0.1)' },
  courseName: { flex: 1, fontFamily: font.medium, fontSize: 15, lineHeight: 20, letterSpacing: -0.2, color: colors.text },
  doneText: { fontFamily: font.medium, fontSize: 13, color: colors.primary },
  sub: { fontFamily: font.regular, fontSize: 13, color: colors.muted, marginTop: 2 },
  note: { fontFamily: font.regular, fontSize: 13, color: '#B42318', marginTop: 2 },
  chev: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,91,235,0.1)' },
  body: { paddingLeft: 28, paddingBottom: 12, gap: 8 },
  btn: { flexDirection: 'row', gap: 8, minHeight: 44, borderRadius: radius.control, overflow: 'hidden', backgroundColor: 'rgba(23,26,32,0.06)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  btnMain: { backgroundColor: colors.primary },
  btnText: { fontFamily: font.semibold, fontSize: 15, color: colors.text },
  hint: { fontFamily: font.regular, fontSize: 12, lineHeight: 17, color: colors.muted },
  removeText: { fontFamily: font.regular, fontSize: 13, color: colors.muted, textDecorationLine: 'underline', marginTop: 4 },
  ready: { marginTop: 14, gap: 10 },
  allDoneText: { fontFamily: font.medium, fontSize: 15, color: colors.text },
  cv: { minHeight: 48, borderRadius: radius.control, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  cvText: { fontFamily: font.semibold, fontSize: 15, color: '#fff' },
});
