/**
 * Jobs from recruiters - PREVIEW builds only (lib/preview.js). Owner 2026-12-13: they must look
 * EXACTLY like "Jobs for you" (same card, same styles - OpportunityCard's cardStyles) and live on
 * a second page of the Jobs tab you slide to (app/(app)/(tabs)/goal.js nudges people there).
 *
 * Candidates see ONLY the job spec: never the recruiter, agency or client.
 * "I'm interested" asks first: it is their consent to share their CV, name and email with the
 * recruiter who posted the job (the wording comes from the server). Tap again to take it back.
 *
 *   <RecruiterJobsPage jobs={jobs} consent={consent} onChange={setJobs} />
 *   loadRecruiterJobs(user) -> { jobs, consent }
 */
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { ask } from '../Ask';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { PREVIEW_HEADERS } from '../../lib/preview';
import { BlueFill } from '../brand';
import { haptic } from '../ui';
import OpportunityCard, { cardStyles as c } from './OpportunityCard';
import { colors, font, shadow } from '../../theme';

const DAY = 86400000;
const fmt = (ymd) => (ymd ? new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');
const daysLeft = (ymd) => (ymd ? Math.max(0, Math.ceil((new Date(`${ymd}T23:59:59`).getTime() - Date.now()) / DAY)) : null);
const RECRUITER_TONE = { dot: colors.primary, bg: colors.primarySoft, text: colors.primary };

export async function loadRecruiterJobs(user) {
  const token = await user.getIdToken();
  return api('/recruiter-jobs', { method: 'GET', token, headers: PREVIEW_HEADERS });
}

/** Ask first, then tell the recruiter (or take it back). Resolves with the new state. */
/** The candidate read "unfortunately..." - the job goes away for them (server: /recruiter-jobs/:id/seen). */
export async function markRejectionSeen(user, job) {
  const token = await user.getIdToken();
  await api(`/recruiter-jobs/${job.id}/seen`, { method: 'POST', token, headers: PREVIEW_HEADERS });
}

/**
 * "I'm interested" (owner 2026-12-13): first ask "are you ready to send your profile?" -
 *   Not yet · Shortlist it first (onShortlist: work on it, send later) · Yes, send it
 * Returns the new interested state (true once sent; it is never taken back).
 */
export async function toggleInterest(user, job, consent, { onShortlist } = {}) {
  // once sent it stays sent and shows as Applied - no take-back (owner 2026-12-13)
  if (job.interested) return true;
  const choice = await new Promise((done) =>
    ask(
      'Are you ready to send your profile?',
      `The recruiter will see your CV, how it has changed over time, your name and your email.${onShortlist ? '\n\nStill working on your courses? Shortlist it first, and send it when you are ready.' : ''}\n\n${consent || 'You agree that your CV, name and email are shared with the recruiter who posted this job.'}`,
      [
        { text: 'Not yet', style: 'cancel', onPress: () => done('no') },
        ...(onShortlist ? [{ text: 'Shortlist it first', onPress: () => done('shortlist') }] : []),
        { text: 'Yes, send it', onPress: () => done('send') },
      ],
      { cancelable: true, onDismiss: () => done('no') },
    ),
  );
  if (choice === 'shortlist') await onShortlist();
  if (choice !== 'send') return job.interested;
  const token = await user.getIdToken();
  const r = await api(`/recruiter-jobs/${job.id}/interest`, { method: 'POST', token, headers: PREVIEW_HEADERS });
  return r.interested;
}

/** One recruiter job - the same card as "Jobs for you". */
export function RecruiterJobCard({ job, consent, onChange }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const days = daysLeft(job.closingDate);
  const open = () => {
    haptic.tap();
    router.push(`/recruiter-job/${job.id}`);
  };
  async function interest() {
    setError('');
    setBusy(true);
    try {
      haptic.tap();
      const interested = await toggleInterest(user, job, consent);
      if (interested !== job.interested) {
        haptic.success();
        onChange({ ...job, interested });
      }
    } catch (e) {
      haptic.error();
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Pressable onPress={open} style={({ pressed }) => [c.card, shadow.card, pressed && { transform: [{ scale: 0.985 }] }]} accessibilityRole="button" accessibilityLabel={`${job.title}, from a recruiter`}>
      <View style={c.status}>
        <View style={[c.pill, { backgroundColor: RECRUITER_TONE.bg }]}>
          <View style={[c.dot, { backgroundColor: RECRUITER_TONE.dot }]} />
          <Text style={[c.pillText, { color: RECRUITER_TONE.text }]}>From a recruiter</Text>
        </View>
        {days != null ? <Text style={[c.days, days <= 10 && { color: '#B54708' }]}>{`${days} ${days === 1 ? 'day' : 'days'} left`}</Text> : null}
      </View>

      <View style={c.jobRow}>
        <View style={c.logo}>
          <BlueFill />
          <Text style={c.logoText}>{(job.title || '?').trim().charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={c.title} numberOfLines={2}>
            {job.title}
          </Text>
          <Text style={c.employer} numberOfLines={1}>
            {['Recruiter job', job.location].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>

      <View style={c.gap}>
        <Text style={styles.spec} numberOfLines={3}>
          {job.spec}
        </Text>
        <View style={c.facts}>
          {job.interested ? (
            <View style={[c.fact, { backgroundColor: colors.successSoft }]}>
              <Ionicons name="checkmark-circle" size={14} color="#067647" />
              <Text style={[c.factText, { color: '#067647' }]}>Applied · the recruiter has your CV</Text>
            </View>
          ) : null}
          {job.closingDate ? (
            <View style={c.fact}>
              <Ionicons name="calendar-outline" size={14} color="#344054" />
              <Text style={c.factText}>{`Closes ${fmt(job.closingDate)}`}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {error ? <Text style={c.error}>{error}</Text> : null}

      <View style={c.actions}>
        <Pressable onPress={interest} disabled={busy} style={[c.btn, c.btnMain, job.interested && c.btnInk]} accessibilityRole="button" accessibilityState={{ selected: !!job.interested }} hitSlop={4}>
          {job.interested ? null : <BlueFill />}
          {busy ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name={job.interested ? 'hand-left' : 'hand-left-outline'} size={18} color="#fff" />}
          <Text style={[c.btnText, { color: '#fff' }]}>{job.interested ? 'Applied ✓' : "I'm interested"}</Text>
        </Pressable>
        <Pressable onPress={open} style={c.details} hitSlop={4} accessibilityRole="button">
          <Text style={c.linkText}>Details</Text>
          <Ionicons name="arrow-forward" size={16} color={colors.primary} />
        </Pressable>
      </View>
    </Pressable>
  );
}

/** A recruiter job matched to this person: exactly the "Jobs for you" card, plus "I'm interested". */
function MatchedRecruiterJob({ job, consent, onChange }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  async function onPress() {
    setBusy(true);
    try {
      haptic.tap();
      const interested = await toggleInterest(user, job, consent);
      if (interested !== job.interested) {
        haptic.success();
        onChange({ ...job, interested });
      }
    } catch (e) {
      haptic.error();
      ask('Could not update', e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ marginBottom: 14 }}>
      <OpportunityCard o={job.opportunity} recruiter={{ interested: job.interested, onPress, busy }} />
    </View>
  );
}

/** The second page of the Jobs tab. */
export default function RecruiterJobsPage({ jobs, consent, onChange }) {
  if (!jobs) return <ActivityIndicator color={colors.primary} style={{ marginTop: 60 }} />;
  return (
    <View>
      <Text style={styles.h}>From recruiters</Text>
      <Text style={styles.sub}>Jobs that recruiters posted for Skills to Tech. {"Tap I'm interested and the recruiter can see your CV."}</Text>
      {jobs.length ? (
        jobs.map((j) => {
          const change = (nj) => onChange(jobs.map((x) => (x.id === nj.id ? nj : x)));
          // matched to them: the real "Jobs for you" card (have / missing / free courses / hours / extras / Shortlist)
          return j.opportunity ? <MatchedRecruiterJob key={j.id} job={j} consent={consent} onChange={change} /> : <RecruiterJobCard key={j.id} job={j} consent={consent} onChange={change} />;
        })
      ) : (
        <View style={styles.empty}>
          <Ionicons name="briefcase-outline" size={34} color={colors.faint} />
          <Text style={styles.emptyText}>{"No recruiter jobs right now. We'll show them here as soon as recruiters post them."}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  h: { fontFamily: font.extrabold, fontSize: 20, color: colors.text, letterSpacing: -0.5 },
  sub: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 4, marginBottom: 16 },
  spec: { fontFamily: font.medium, fontSize: 14, lineHeight: 21, color: colors.text },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 50, paddingHorizontal: 30 },
  emptyText: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center' },
});
