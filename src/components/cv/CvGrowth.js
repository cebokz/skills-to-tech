/**
 * Your CV, section by section - today, and what it becomes (owner 2026-12-15).
 *
 * The Baseline tab IS this (owner: "when a user opens Baseline they see their
 * CV as is - the skills you have, the certifications you have, the education
 * etc - viewed as skills; when you gain more skills you see your CV section
 * will become this and that"). The locked future CV (app/(app)/future-cv.js)
 * is the same thing, opened right after "Add course" / "I'm going for this".
 *
 *   <CvGrowth just={skillName?} actions />
 *     just:    the course just added (leads the actions)
 *     actions: show "Start the course / Finished? Add your certificate"
 *              under the top (Baseline). future-cv.js has them in a bottom bar.
 *
 *   top      nothing on the way: YOUR CV TODAY · name · headline · "18 skills · 1 certificate"
 *            courses/certs on the way: LOCKED UNTIL YOU FINISH · name · headline + new (blue)
 *            · "2 courses · 1 free certificate · next by 12 Jan"
 *   folds    Profile (open) · Key skills · Certifications · Experience & projects · Education
 *            header: today's count, "+N" in blue when it grows
 *            open:   TODAY (grey) -> WHEN YOU FINISH (new parts blue, each with its date)
 *            Key skills today = every skill, by group, as chips (a ribbon = earned from a course)
 *   full     "See my full CV" - the whole document (locked preview when it has new parts)
 *
 * Owner (2026-12-15): each course on the way is a row with a chevron, not a
 * "+". Tap it: the course, the job it's for, its date, and ONE button -
 * "Upload proof of completion" (progress/CalmProof: the server checks the
 * certificate; accepted = minted on the CV, it leaves this list and shows as
 * a ribbon skill). If the date passes unfinished it simply drops off (the
 * server's existing clean-up); they can still add it later with a new CV.
 * A picked free cert opens to its official page and "Remove".
 * Honest: Education never changes from a course ("Stays the same"); Experience
 * gains a project only for job courses (their proof link goes on that job's CV).
 * TECHNOLOGY: no server, no AI - cv.profile + baseline + lib/future-cv + lib/cert-goals.
 */
import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import CalmProof from '../progress/CalmProof';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import CvDocument from './CvDocument';
import { Glass } from '../glass';
import { FadeInUp } from '../motion';
import { Button, haptic } from '../ui';
import { useCv, viewSkills } from '../../lib/cv-context';
import { useAuth } from '../../lib/auth-context';
import { keyOf, useWorkingOn } from '../../lib/future-cv';
import { useCertGoals } from '../../lib/cert-goals';
import { categoryLabel } from '../../lib/skills-format';
import { brand, colors, font, radius } from '../../theme';

const RANK = { 'Directly reported': 0, 'User reported': 1, 'Reasonably derived': 2, 'Requires confirmation': 3 }; // as My CV (cv/Profile)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmt = (d) => (d ? `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}` : '');
const listWords = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
/** "SQL and Python" - or, with many, "SQL, Python and 4 more" so it stays one glance. */
const named = (names) => (names.length <= 3 ? listWords(names) : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`);
const firstLine = (t) => (String(t || '').trim().match(/^.*?[.!?](\s|$)/)?.[0] || String(t || '')).trim();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// a skill earned by finishing a course (certificate on In progress, or "Completed course" on a goal skill)
const fromCourse = (s) => (s.evidenceTypes || []).includes('Certificate') || (s.evidence || []).some((e) => e.section === 'Your goal');

/** One CV section: tap to open. Today's count, and "+N" in blue when it grows. */
function Fold({ icon, title, count, adds, open, onToggle, children }) {
  return (
    <Glass style={styles.fold}>
      <Pressable
        onPress={() => (haptic.select(), onToggle())}
        style={({ pressed }) => [styles.foldHead, pressed && { opacity: 0.6 }]}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}${count != null ? `, ${count}` : ''}${adds ? `, ${adds} new when you finish` : ''}`}
      >
        <Ionicons name={icon} size={18} color={colors.text} />
        <Text style={styles.foldTitle}>{title}</Text>
        {count != null ? <Text style={styles.count}>{count}</Text> : null}
        {adds ? (
          <View style={styles.plus}>
            <Text style={styles.plusText}>{`+${adds}`}</Text>
          </View>
        ) : null}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
      </Pressable>
      {open ? <FadeInUp style={styles.foldBody}>{children}</FadeInUp> : null}
    </Glass>
  );
}

const Today = ({ grows, children }) => (
  <>
    {grows ? <Text style={styles.label}>TODAY</Text> : null}
    <View style={styles.today}>{children}</View>
  </>
);
const After = ({ children }) => (
  <>
    <View style={styles.afterLabel}>
      <Ionicons name="arrow-down" size={13} color={brand.blue} />
      <Text style={[styles.label, styles.blueLabel]}>WHEN YOU FINISH</Text>
      <Ionicons name="lock-closed" size={11} color={brand.blue} />
    </View>
    <View style={styles.after}>{children}</View>
  </>
);
const Faint = ({ children }) => <Text style={styles.faint}>{children}</Text>;

/** One thing being added, with its deadline: "+ SQL   by 12 Jan". */
function AddRow({ icon = 'add', title, sub, by }) {
  return (
    <View style={styles.addRow}>
      <Ionicons name={icon} size={15} color={brand.blue} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <Text style={styles.addTitle}>{title}</Text>
        {sub ? <Text style={styles.addSub}>{sub}</Text> : null}
      </View>
      {by ? <Text style={styles.by}>{`by ${fmt(by)}`}</Text> : null}
    </View>
  );
}

/**
 * Something on the way you can claim: the row (head) with a chevron; tapped, what it is, what it's for,
 * its date, and the one way to claim it. w = a course (lib/future-cv), g = a picked free cert (lib/cert-goals).
 */
function Claim({ head, w, g, onProof, onRemove }) {
  const [open, setOpen] = useState(false);
  const by = w?.by || g?.by;
  const title = w ? w.name : g.name;
  return (
    <View style={[styles.claim, open && styles.claimOpen]}>
      <Pressable
        onPress={() => (haptic.select(), setOpen((o) => !o))}
        style={({ pressed }) => [styles.claimHead, pressed && { opacity: 0.6 }]}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${title}${by ? `, by ${fmt(by)}` : ''}. ${open ? 'Close' : 'Open to see the course and claim it'}`}
      >
        <View style={{ flex: 1 }}>{head}</View>
        <View style={styles.chev}>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={brand.blue} />
        </View>
      </Pressable>
      {open ? (
        <FadeInUp style={styles.claimBody}>
          {w ? (
            <>
              <Text style={styles.kv}>
                <Text style={styles.k}>Course  </Text>
                {[w.course, w.provider].filter(Boolean).join(' · ')}
              </Text>
              {/^https:\/\//.test(w.url || '') ? (
                <Text style={styles.kvLink} onPress={() => (haptic.tap(), Linking.openURL(w.url).catch(() => {}))}>
                  Open the course
                </Text>
              ) : null}
              <Text style={styles.kv}>
                <Text style={styles.k}>For  </Text>
                {w.job ? [w.job, w.employer].filter(Boolean).join(' at ') : 'Your own goal'}
              </Text>
              {by ? (
                <Text style={styles.kv}>
                  <Text style={styles.k}>Finish by  </Text>
                  {fmt(by)}
                </Text>
              ) : null}
              <View style={{ marginTop: 12 }}>
                <Button title={w.vacancyId ? 'Upload proof of completion' : 'Mark it done in In progress'} icon="ribbon-outline" onPress={() => onProof(w)} />
              </View>
              <Text style={styles.note}>
                {w.vacancyId ? 'We check your certificate. Then it is on your CV for good. ' : ''}
                If the date passes before you finish, it drops off. You can still add it later with a new CV that shows the certificate.
              </Text>
            </>
          ) : (
            <>
              <Text style={styles.kv}>
                <Text style={styles.k}>From  </Text>
                {[g.provider, g.kind === 'Badge' ? 'free badge' : 'free certification'].filter(Boolean).join(' · ')}
              </Text>
              {by ? (
                <Text style={styles.kv}>
                  <Text style={styles.k}>Get it by  </Text>
                  {fmt(by)}
                </Text>
              ) : null}
              <View style={{ marginTop: 12 }}>
                {/^https:\/\//.test(g.url || '') ? (
                  <Button title={`Open ${g.provider || 'the'} official page`} icon="open-outline" onPress={() => (haptic.tap(), WebBrowser.openBrowserAsync(g.url).catch(() => {}))} />
                ) : (
                  <Button title="Open free certs" icon="ribbon-outline" onPress={() => (haptic.tap(), router.push('/certs'))} />
                )}
              </View>
              <Text style={styles.note}>
                {g.certificate?.status === 'rejected' ? 'Your certificate was not accepted. Try again in In progress. ' : 'Got it? Upload your certificate in In progress, and it goes on your CV. '}
                If the date passes, it drops off.
              </Text>
              <Text style={styles.kvLink} onPress={() => (haptic.tap(), router.navigate('/progress'))}>
                Upload my certificate
              </Text>
              <Text style={styles.remove} onPress={() => (haptic.tap(), onRemove(g.id))}>
                Remove from my future CV
              </Text>
            </>
          )}
        </FadeInUp>
      ) : null}
    </View>
  );
}

function Chip({ name, earned }) {
  return (
    <View style={[styles.chip, earned && styles.chipEarned]}>
      {earned ? <Ionicons name="ribbon" size={12} color={brand.blue} /> : null}
      <Text style={[styles.chipText, earned && { color: brand.deep }]}>{name}</Text>
    </View>
  );
}

/** Where the next step goes: the job's courses, In progress, or Free certs. */
export function useNextStep(just) {
  const working = useWorkingOn();
  const lead = working.find((w) => w.key === keyOf(just)) || working[0];
  const openCourses = () => {
    haptic.tap();
    if (lead?.vacancyId) router.push({ pathname: '/my-job/[id]', params: { id: lead.vacancyId } });
    else if (lead) router.navigate('/progress');
    else router.push('/certs');
  };
  const hasLink = /^https:\/\//.test(lead?.url || '');
  const start = () => {
    haptic.tap();
    Linking.openURL(lead.url).catch(openCourses);
  };
  return { lead, openCourses, start, hasLink };
}

export function NextStep({ just }) {
  const { lead, openCourses, start, hasLink } = useNextStep(just);
  if (!lead) return <Button title="Open free certs" icon="ribbon-outline" onPress={openCourses} />;
  return (
    <>
      <Button title={hasLink ? 'Start the course' : 'Open my courses'} icon={hasLink ? 'play' : 'school-outline'} onPress={hasLink ? start : openCourses} />
      <Pressable onPress={openCourses} style={({ pressed }) => [styles.finished, pressed && { opacity: 0.6 }]} accessibilityRole="button">
        <Ionicons name="ribbon-outline" size={16} color={colors.text} />
        <Text style={styles.finishedText}>Finished? Add your certificate</Text>
      </Pressable>
    </>
  );
}

/** Is anything on the way (a course or a picked free cert)? */
export function useAnythingOnTheWay() {
  const working = useWorkingOn();
  const { goals } = useCertGoals();
  return working.length + goals.filter((g) => g.certificate?.status !== 'accepted').length > 0;
}

export default function CvGrowth({ just, actions = false }) {
  const { cv, baseline, shortlist } = useCv();
  const { user } = useAuth();
  const working = useWorkingOn();
  const { goals: allGoals, remove } = useCertGoals();
  // an accepted free cert is earned - it is on the CV now (server cert-goal-routes), not "on the way"
  const goals = useMemo(() => allGoals.filter((g) => g.certificate?.status !== 'accepted'), [allGoals]);
  // claiming a course: the job's certificate upload (progress/CalmProof); a goal course goes to In progress
  const [proof, setProof] = useState(null);
  const onProof = (w) => {
    haptic.tap();
    const job = w.vacancyId && (shortlist || []).find((j) => j.vacancyId === w.vacancyId);
    if (job) setProof({ job, key: w.key });
    else router.navigate('/progress');
  };
  const [open, setOpen] = useState({ profile: true });
  const toggle = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const [full, setFull] = useState(false);

  const d = useMemo(() => {
    const p = cv?.profile || {};
    const established = viewSkills(baseline).established;
    const skillsNow = established
      .slice()
      .sort((a, b) => (b.confirmed ? 1 : 0) - (a.confirmed ? 1 : 0) || RANK[a.attributionStatus] - RANK[b.attributionStatus])
      .map((s) => s.displayName)
      .slice(0, 16);
    // every skill, grouped (biggest group first); skills earned from a course lead their group
    const g = {};
    for (const s of established) (g[s.displayCategory] ||= []).push({ name: s.displayName, earned: fromCourse(s) });
    const groups = Object.entries(g)
      .map(([cat, list]) => [cat, list.sort((a, b) => b.earned - a.earned)])
      .sort((a, b) => b[1].length - a[1].length);

    const certs = p.certifications || [];
    const owned = (n) => certs.some((c) => keyOf(c.name) === keyOf(n));
    // every certificate on the way: one per course, plus the free certs and badges they picked
    const newCerts = [
      ...working.filter((w) => !owned(w.course)).map((w) => ({ name: w.course, issuer: w.provider, kind: 'Course certificate', by: w.by, w })),
      ...goals.filter((x) => !owned(x.name)).map((x) => ({ name: x.name, issuer: x.provider, kind: x.kind === 'Badge' ? 'Free badge' : 'Free certification', by: x.by, free: true, g: x })),
    ];
    const skillNames = working.map((w) => w.name);
    const everything = [...skillNames, ...newCerts.filter((c) => c.free).map((c) => c.name)];
    const headline = p.headline || '';
    const headAdd = everything.length ? `${headline ? ' with ' : ''}${named(skillNames.length ? skillNames : everything)}` : '';
    const line = firstLine(p.bio);
    const lineAdd = everything.length ? `Certified in ${named(everything)}.` : '';
    const name = p.fullName || user?.displayName || '';
    return {
      p,
      name,
      total: established.length,
      skillsNow,
      groups,
      certs,
      newCerts,
      headline,
      headAdd,
      line,
      lineAdd,
      projects: working.filter((w) => w.vacancyId),
      grows: everything.length > 0,
      doc: cv?.profile
        ? {
            profile: {
              ...p,
              headline: `${headline}${headAdd}`,
              bio: [p.bio, lineAdd].filter(Boolean).join(' '),
              certifications: [...certs, ...newCerts.map((c) => ({ name: c.name, issuer: c.issuer, year: c.by ? `By ${fmt(c.by)}` : 'When you finish' }))],
            },
            name,
            photo: cv.photo || null,
            skills: [...skillNames, ...skillsNow], // what you're adding leads
            future: new Set([...skillNames.map((x) => x.toLowerCase()), ...newCerts.map((c) => c.name.toLowerCase())]),
          }
        : null,
    };
  }, [cv, baseline, user, working, goals]);

  const freeN = d.newCerts.filter((c) => c.free).length;
  const nextBy = [...working.map((w) => w.by), ...d.newCerts.map((c) => c.by)].filter(Boolean).sort()[0];
  const work = d.p.work || [];
  const edu = d.p.education || [];

  return (
    <>
      {/* who you are - and, with something on the way, who you become */}
      <FadeInUp>
        <View style={styles.afterLabel}>
          {d.grows ? <Ionicons name="lock-closed" size={12} color={brand.blue} /> : null}
          <Text style={[styles.label, d.grows ? styles.blueLabel : { marginBottom: 0, marginTop: 0 }]}>{d.grows ? 'YOUR CV WHEN YOU FINISH' : 'YOUR CV TODAY'}</Text>
        </View>
        {d.name ? <Text style={styles.name}>{d.name}</Text> : null}
        {d.headline || d.headAdd ? (
          <Text style={styles.heroLine}>
            {d.headline}
            <Text style={styles.add}>{d.headAdd}</Text>
          </Text>
        ) : null}
        <Text style={styles.heroMeta}>
          {d.grows
            ? [working.length ? plural(working.length, 'course', 'courses') : null, freeN ? plural(freeN, 'free certificate', 'free certificates') : null, nextBy ? `next by ${fmt(nextBy)}` : null]
                .filter(Boolean)
                .join('  ·  ')
            : [plural(d.total, 'skill', 'skills'), plural(d.certs.length, 'certificate', 'certificates')].join('  ·  ')}
        </Text>
        {actions && d.grows ? (
          <View style={{ marginTop: 6 }}>
            <NextStep />
          </View>
        ) : null}
      </FadeInUp>

      <FadeInUp delay={120}>
        <Fold icon="person-outline" title="Profile" adds={d.lineAdd ? 1 : 0} open={!!open.profile} onToggle={() => toggle('profile')}>
          <Today grows={d.grows}>
            {d.headline ? <Text style={[styles.todayHead, !d.grows && styles.solid]}>{d.headline}</Text> : null}
            {d.line ? <Text style={[styles.todayText, !d.grows && styles.solid]}>{d.line}</Text> : null}
            {!d.headline && !d.line ? <Faint>No profile line yet.</Faint> : null}
          </Today>
          {d.grows ? (
            <After>
              <Text style={styles.afterHead}>
                {d.headline}
                <Text style={styles.add}>{d.headAdd}</Text>
              </Text>
              <Text style={styles.afterText}>
                {d.line ? `${d.line} ` : ''}
                <Text style={styles.add}>{d.lineAdd}</Text>
              </Text>
              <View style={styles.adds}>
                {working.map((w) => (
                  <Claim key={w.key} w={w} onProof={onProof} head={<AddRow title={w.name} by={w.by} />} />
                ))}
                {d.newCerts
                  .filter((c) => c.free)
                  .map((c) => (
                    <Claim key={c.name} g={c.g} onRemove={remove} head={<AddRow icon="ribbon" title={c.name} by={c.by} />} />
                  ))}
              </View>
            </After>
          ) : (
            <Faint>Add a course to a job and see how this reads when you finish.</Faint>
          )}
        </Fold>

        <Fold icon="sparkles-outline" title="Key skills" count={d.total} adds={working.length} open={!!open.skills} onToggle={() => toggle('skills')}>
          <Today grows={working.length > 0}>
            {d.groups.length ? (
              d.groups.map(([cat, list]) => (
                <View key={cat} style={styles.group}>
                  <Text style={styles.groupTitle}>{`${categoryLabel(cat)} · ${list.length}`}</Text>
                  <View style={styles.chips}>
                    {list.map((s, i) => (
                      <Chip key={`${s.name}-${i}`} name={s.name} earned={s.earned} />
                    ))}
                  </View>
                </View>
              ))
            ) : (
              <Faint>No skills found in your CV yet.</Faint>
            )}
          </Today>
          {working.length ? (
            <After>
              <View style={styles.adds}>
                {working.map((w) => (
                  <Claim key={w.key} w={w} onProof={onProof} head={<AddRow title={w.name} sub={w.job ? `For ${w.job}` : null} by={w.by} />} />
                ))}
              </View>
              <Faint>{`+ your ${plural(d.total, 'skill', 'skills')} from today`}</Faint>
            </After>
          ) : null}
        </Fold>

        <Fold icon="ribbon-outline" title="Certifications" count={d.certs.length} adds={d.newCerts.length} open={!!open.certs} onToggle={() => toggle('certs')}>
          <Today grows={d.newCerts.length > 0}>
            {d.certs.length ? (
              d.certs.map((c, i) => (
                <Text key={i} style={[styles.todayText, !d.newCerts.length && styles.solid]}>
                  {[c.name, c.issuer, c.year].filter(Boolean).join(' · ')}
                </Text>
              ))
            ) : (
              <Faint>None yet.</Faint>
            )}
          </Today>
          {d.newCerts.length ? (
            <After>
              {d.newCerts.map((c) => (
                <Claim
                  key={c.name}
                  w={c.w}
                  g={c.g}
                  onProof={onProof}
                  onRemove={remove}
                  head={
                    <View style={[styles.cert, c.free && styles.certFree]}>
                      <View style={[styles.seal, c.free && { backgroundColor: brand.blue }]}>
                        <Ionicons name="ribbon" size={16} color={c.free ? '#fff' : brand.blue} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.certName}>{c.name}</Text>
                        <Text style={styles.certSub}>{[c.issuer, c.kind].filter(Boolean).join(' · ')}</Text>
                      </View>
                      {c.by ? <Text style={styles.by}>{`by ${fmt(c.by)}`}</Text> : null}
                    </View>
                  }
                />
              ))}
              {d.certs.length ? <Faint>{`+ your ${plural(d.certs.length, 'certificate', 'certificates')} from today`}</Faint> : null}
            </After>
          ) : (
            <Pressable onPress={() => (haptic.tap(), router.push('/certs'))} style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]} accessibilityRole="button">
              <Text style={styles.linkText}>Get a free certificate</Text>
              <Ionicons name="chevron-forward" size={15} color={brand.blue} />
            </Pressable>
          )}
        </Fold>

        <Fold icon="briefcase-outline" title="Experience & projects" count={work.length} adds={d.projects.length} open={!!open.work} onToggle={() => toggle('work')}>
          <Today grows={d.projects.length > 0}>
            {work.length ? (
              work.map((w, i) => (
                <Text key={i} style={[styles.todayText, !d.projects.length && styles.solid]}>
                  {[w.title, w.company].filter(Boolean).join(' · ')}
                </Text>
              ))
            ) : (
              <Faint>No work listed yet.</Faint>
            )}
          </Today>
          {d.projects.length ? (
            <After>
              <View style={styles.adds}>
                {d.projects.map((w) => (
                  <AddRow key={w.key} icon="code-slash" title={`Project: your ${w.name} work`} sub="Add your GitHub or portfolio link with your certificate" by={w.by} />
                ))}
              </View>
            </After>
          ) : null}
        </Fold>

        <Fold icon="school-outline" title="Education" count={edu.length} adds={0} open={!!open.edu} onToggle={() => toggle('edu')}>
          <Today>
            {edu.length ? (
              edu.map((e, i) => (
                <Text key={i} style={[styles.todayText, styles.solid]}>
                  {[e.qualification || e.institution, e.qualification ? e.institution : '', e.year].filter(Boolean).join(' · ')}
                </Text>
              ))
            ) : (
              <Faint>No education listed yet.</Faint>
            )}
          </Today>
          {d.grows ? <Faint>Stays the same. Your new certificates show under Certifications.</Faint> : null}
        </Fold>
      </FadeInUp>

      {/* the whole CV, one tap down */}
      {d.doc ? (
        <FadeInUp delay={250}>
          <Pressable onPress={() => (haptic.tap(), setFull((f) => !f))} style={({ pressed }) => [styles.more, pressed && { opacity: 0.6 }]} accessibilityRole="button">
            <Text style={styles.moreText}>{full ? 'Hide my full CV' : d.grows ? 'See my full future CV' : 'See my full CV'}</Text>
            <Ionicons name={full ? 'chevron-up' : 'chevron-down'} size={16} color={colors.text} />
          </Pressable>
          {full ? (
            <View style={styles.paper}>
              {d.grows ? (
                <View style={styles.stamp}>
                  <Ionicons name="lock-closed" size={12} color={brand.blue} />
                  <Text style={styles.stampText}>Preview</Text>
                </View>
              ) : null}
              <CvDocument {...d.doc} />
            </View>
          ) : null}
        </FadeInUp>
      ) : null}

      {proof ? (
        <CalmProof
          visible
          job={proof.job}
          courses={(proof.job.plan?.need || []).filter((n) => n.status === 'needed' || n.status === 'rejected')}
          start={proof.key}
          onClose={() => setProof(null)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontFamily: font.semibold, fontSize: 11, letterSpacing: 1.2, color: colors.muted, marginBottom: 6, marginTop: 2 },
  blueLabel: { color: brand.blue, marginBottom: 0, marginTop: 0 },
  afterLabel: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14, marginBottom: 6 },
  name: { fontFamily: font.semibold, fontSize: 24, lineHeight: 29, letterSpacing: -0.6, color: colors.text, marginTop: 2 },
  heroLine: { fontFamily: font.semibold, fontSize: 16, lineHeight: 22, color: colors.text, marginTop: 4 },
  heroMeta: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 8, marginBottom: 6 },
  add: { color: brand.blue, fontFamily: font.semibold },

  fold: { marginTop: 10 },
  foldHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 15 },
  foldTitle: { flex: 1, fontFamily: font.semibold, fontSize: 16, letterSpacing: -0.3, color: colors.text },
  count: { fontFamily: font.light, fontSize: 18, color: colors.text, letterSpacing: -0.4 },
  plus: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: 'rgba(0,91,235,0.1)' },
  plusText: { fontFamily: font.semibold, fontSize: 13, color: brand.blue },
  foldBody: { paddingHorizontal: 16, paddingBottom: 16 },

  today: { gap: 4 },
  todayHead: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: colors.muted },
  todayText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted },
  solid: { color: colors.text }, // nothing on the way: today is simply your CV, in full colour
  faint: { fontFamily: font.regular, fontSize: 13, lineHeight: 18, color: colors.muted, marginTop: 8 },
  after: { backgroundColor: '#fff', borderRadius: 12, padding: 14 },
  afterHead: { fontFamily: font.semibold, fontSize: 16, lineHeight: 22, color: colors.text },
  afterText: { fontFamily: font.regular, fontSize: 15, lineHeight: 22, color: '#344054', marginTop: 6 },

  group: { marginBottom: 10 },
  groupTitle: { fontFamily: font.medium, fontSize: 12, color: colors.muted, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(23,26,32,0.06)' },
  chipEarned: { backgroundColor: 'rgba(0,91,235,0.1)' },
  chipText: { fontFamily: font.medium, fontSize: 13, lineHeight: 17, color: colors.text },

  adds: { marginTop: 8, gap: 2 },
  addRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 6 },
  addTitle: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: brand.blue },
  addSub: { fontFamily: font.regular, fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 1 },
  by: { fontFamily: font.medium, fontSize: 12, color: colors.muted, marginTop: 3 },

  cert: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  certFree: { backgroundColor: 'rgba(0,91,235,0.06)', borderRadius: 10, paddingHorizontal: 10, marginHorizontal: -6, marginVertical: 3 },
  seal: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,91,235,0.1)' },
  certName: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20, color: brand.blue },
  certSub: { fontFamily: font.regular, fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 1 },

  claim: { borderRadius: 10, marginHorizontal: -6, paddingHorizontal: 6 },
  claimOpen: { backgroundColor: 'rgba(0,91,235,0.04)' },
  claimHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chev: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,91,235,0.1)' },
  claimBody: { paddingTop: 4, paddingBottom: 12, paddingLeft: 23 },
  kv: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.text, marginTop: 4 },
  k: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  kvLink: { fontFamily: font.semibold, fontSize: 14, color: brand.blue, marginTop: 4 },
  note: { fontFamily: font.regular, fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 10 },
  remove: { fontFamily: font.medium, fontSize: 13, color: colors.muted, marginTop: 12, textDecorationLine: 'underline' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10 },
  linkText: { fontFamily: font.semibold, fontSize: 14, color: brand.blue },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 16 },
  moreText: { fontFamily: font.semibold, fontSize: 14, color: colors.text },
  paper: { backgroundColor: '#fff', borderRadius: radius.card, padding: 20, paddingTop: 24 },
  stamp: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(0,91,235,0.08)',
  },
  stampText: { fontFamily: font.semibold, fontSize: 11, color: brand.blue },
  finished: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10 },
  finishedText: { fontFamily: font.semibold, fontSize: 14, color: colors.text },
});
