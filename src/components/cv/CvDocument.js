/**
 * The CV itself - the document an employer would see. Used on the My CV page
 * and inside the "printed page" share preview, so both are identical (and
 * cvHtml.js mirrors it for the PDF).
 *
 *   <CvDocument profile name photo skills onPhoto underline />
 *     underline: optional Animated.Value 0..1 - draws the blue line under the
 *                name (the "ready to send" moment)
 *     onPhoto:   optional - makes the photo tappable (change photo)
 *     future:    optional Set of lower-case names - certificates and skills
 *                the person is still working towards, drawn in blue with a
 *                lock (the locked "future CV", app/(app)/future-cv.js)
 */
import { Animated, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, brandFont as font } from '../../theme';

function Section({ title, children }) {
  return (
    <View style={styles.section}>
      <Text style={styles.h2}>{title}</Text>
      {children}
    </View>
  );
}

function Entry({ title, when, sub, bullets, links, future }) {
  return (
    <View style={[styles.entry, future && styles.futureEntry]}>
      <View style={styles.entryTop}>
        {future ? <Ionicons name="lock-closed" size={13} color={colors.primary} style={{ marginRight: -4 }} /> : null}
        <Text style={[styles.entryTitle, future && { color: colors.primary }]}>{title}</Text>
        {when ? <Text style={styles.when}>{when}</Text> : null}
      </View>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      {/* proof links (only on a job's tailored CV) */}
      {links?.map((l) => (
        <View key={l.url}>
          <Text style={styles.proof} onPress={() => Linking.openURL(l.url).catch(() => {})}>
            {`${l.label}: ${l.url.replace(/^https:\/\//, '')}`}
          </Text>
          {l.note ? <Text style={styles.proofNote}>{l.note}</Text> : null}
        </View>
      ))}
      {bullets?.map((b) => (
        <View key={b} style={styles.bullet}>
          <View style={styles.bulletDot} />
          <Text style={styles.bulletText}>{b}</Text>
        </View>
      ))}
    </View>
  );
}

export default function CvDocument({ profile: p, name, photo, skills = [], onPhoto, underline, future }) {
  const isFuture = (n) => !!future?.has(String(n || '').toLowerCase());
  const initials = name
    .split(' ')
    .map((x) => x[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const contact = [p.location, p.email, p.phone].filter(Boolean);
  const when = (w) => [w.start, w.end || (w.current ? 'Present' : '')].filter(Boolean).join(' – ');
  const PhotoWrap = onPhoto ? Pressable : View;

  return (
    <View>
      <View style={styles.header}>
        <PhotoWrap onPress={onPhoto} accessibilityLabel={onPhoto ? 'Change profile photo' : undefined}>
          {photo ? (
            <Image source={{ uri: photo }} style={styles.photo} />
          ) : (
            <View style={[styles.photo, styles.photoEmpty]}>
              <Text style={styles.initials}>{initials || '?'}</Text>
            </View>
          )}
        </PhotoWrap>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{name}</Text>
          {underline ? <Animated.View style={[styles.underline, { transform: [{ scaleX: underline }] }]} /> : null}
          {p.headline ? <Text style={styles.headline}>{p.headline}</Text> : null}
        </View>
      </View>

      {contact.length || p.links.length ? (
        <View style={styles.contact}>
          {/* one line, dot-separated - same as the PDF (cvHtml.js) */}
          {contact.length ? <Text style={styles.contactText}>{contact.join('  ·  ')}</Text> : null}
          {p.links.map((l) => (
            <Text
              key={l.url}
              style={[styles.contactText, { color: colors.primary }]}
              onPress={() => Linking.openURL(/^https?:/.test(l.url) ? l.url : `https://${l.url}`).catch(() => {})}
            >
              {`${l.label}: ${l.url.replace(/^https?:\/\//, '')}`}
            </Text>
          ))}
        </View>
      ) : null}

      {p.bio ? (
        <Section title="PROFILE">
          <Text style={styles.body}>{p.bio}</Text>
        </Section>
      ) : null}

      {p.work.length ? (
        <Section title="EXPERIENCE">
          {p.work.map((w, i) => (
            <Entry
              key={`${w.title}${w.company}${i}`}
              title={w.title || 'Role'}
              when={when(w)}
              sub={[w.company, w.location].filter(Boolean).join(', ')}
              bullets={w.highlights}
            />
          ))}
        </Section>
      ) : null}

      {p.education.length ? (
        <Section title="EDUCATION">
          {p.education.map((e, i) => (
            <Entry key={i} title={e.qualification || e.institution} when={e.year} sub={e.qualification ? e.institution : ''} />
          ))}
        </Section>
      ) : null}

      {p.certifications.length ? (
        <Section title="CERTIFICATIONS">
          {p.certifications.map((c, i) => (
            <Entry key={i} title={c.name} when={c.year} sub={c.issuer} links={c.links} future={isFuture(c.name)} />
          ))}
        </Section>
      ) : null}

      {/* independent projects (a proof link with a description) - clearly not a job */}
      {p.projects?.length ? (
        <Section title="PROJECTS">
          {p.projects.map((x) => (
            <Entry
              key={x.url || x.name}
              title={x.name || 'Independent project'}
              sub={['Independent project', x.course ? `for the course ${x.course}` : ''].filter(Boolean).join(' · ')}
              bullets={[x.description]}
              links={x.url ? [{ label: 'Link', url: x.url }] : null}
            />
          ))}
        </Section>
      ) : null}

      {skills.length ? (
        <Section title="KEY SKILLS">
          <View style={styles.skills}>
            {skills.map((s) => (
              <Text key={s} style={[styles.skill, isFuture(s) && styles.futureSkill]}>
                {isFuture(s) ? (
                  <>
                    <Ionicons name="lock-closed" size={11} color={colors.primary} />
                    {` ${s}`}
                  </>
                ) : (
                  s
                )}
              </Text>
            ))}
          </View>
        </Section>
      ) : null}

      {p.achievements.length ? (
        <Section title="ACHIEVEMENTS">
          {p.achievements.map((a) => (
            <View key={a} style={styles.bullet}>
              <View style={styles.bulletDot} />
              <Text style={styles.bulletText}>{a}</Text>
            </View>
          ))}
        </Section>
      ) : null}

      {p.languages.length ? (
        <Section title="LANGUAGES">
          <Text style={styles.body}>{p.languages.join('  ·  ')}</Text>
        </Section>
      ) : null}
    </View>
  );
}

const PHOTO = 72;
const styles = StyleSheet.create({
  proof: { fontFamily: font.medium, fontSize: 12, color: colors.primary, marginTop: 2 },
  proofNote: { fontFamily: font.regular, fontStyle: 'italic', fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  photo: { width: PHOTO, height: PHOTO, borderRadius: PHOTO / 2 },
  photoEmpty: {
    backgroundColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  initials: { fontFamily: font.extrabold, fontSize: 24, color: colors.text },
  name: { fontFamily: font.extrabold, fontSize: 24, lineHeight: 28, color: colors.text, letterSpacing: -0.5 },
  underline: { height: 2.5, width: 56, borderRadius: 2, backgroundColor: colors.primary, marginTop: 6, marginBottom: 2, transformOrigin: 'left' },
  headline: { fontFamily: font.semibold, fontSize: 15, color: '#344054', marginTop: 4 },
  contact: { marginTop: 16, paddingBottom: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#D0D5DD', gap: 4 },
  contactText: { fontFamily: font.medium, fontSize: 13, lineHeight: 19, color: colors.muted },
  section: { marginTop: 22 },
  h2: { fontFamily: font.bold, fontSize: 11, letterSpacing: 1.6, color: colors.primary, marginBottom: 10 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 23, color: '#344054' },
  entry: { marginBottom: 16 },
  entryTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 },
  entryTitle: { flex: 1, fontFamily: font.bold, fontSize: 15, color: colors.text },
  when: { fontFamily: font.medium, fontSize: 12, color: colors.muted },
  sub: { fontFamily: font.medium, fontSize: 14, color: '#344054', marginTop: 2 },
  bullet: { flexDirection: 'row', gap: 10, marginTop: 6 },
  bulletDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.faint, marginTop: 10 },
  bulletText: { flex: 1, fontFamily: font.regular, fontSize: 14, lineHeight: 21, color: '#475467' },
  futureEntry: { backgroundColor: 'rgba(0,91,235,0.06)', borderRadius: 10, padding: 10, marginHorizontal: -10 },
  futureSkill: { color: colors.primary, borderColor: colors.primary, backgroundColor: 'rgba(0,91,235,0.06)' },
  skills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  skill: {
    fontFamily: font.medium,
    fontSize: 13,
    color: colors.text,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#C8D0DC',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    overflow: 'hidden',
  },
});
