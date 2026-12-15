/**
 * Logged-in screens. CvProvider loads the user's CV profile once and shares
 * it with every screen here.
 *   (tabs)    the bottom-ribbon pages: My CV, Baseline, Jobs, In progress
 * TermsGate asks older accounts to accept the Terms once.
 * JobAlertsProvider puts a red dot on the Jobs tab when new jobs come in.
 * useSharedJob opens a job from a shared link (lib/shared-job-link.js).
 * useInvite accepts an accountability-partner invite the person agreed to
 * before signing up / logging in (lib/invite.js), then opens My friends.
 */
import { useEffect } from 'react';
import { ask } from '../../components/Ask';
import { Stack, router } from 'expo-router';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth-context';
import { onPendingInvite, takePendingInvite } from '../../lib/invite';
import { onSharedJob, takeSharedJob } from '../../lib/shared-job-link';
import { CvProvider } from '../../lib/cv-context';
import { JobAlertsProvider } from '../../lib/job-alerts';
import TermsGate from '../../components/TermsGate';
import { colors } from '../../theme';

/** Opens a job someone shared (WhatsApp link) once the person is signed in. */
function useSharedJob() {
  useEffect(() => {
    const open = async () => {
      const id = await takeSharedJob();
      // after the screen has settled, on top of the tabs (Back returns home)
      if (id) setTimeout(() => router.push(`/opportunity/${id}`), 400);
    };
    open();
    return onSharedJob(open);
  }, []);
}

/** Accepts a parked invite once signed in, then shows the partner on My friends. */
function useInvite() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user) return;
    const accept = async () => {
      const code = await takePendingInvite();
      if (!code) return;
      try {
        await api('/partners/accept', { body: { code }, token: await user.getIdToken() });
        setTimeout(() => router.navigate('/?page=friends'), 400);
      } catch (e) {
        ask('Invite', e.message);
      }
    };
    accept();
    return onPendingInvite(accept);
  }, [user]);
}

export default function AppLayout() {
  useSharedJob();
  useInvite();
  return (
    <CvProvider>
      <JobAlertsProvider>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.canvas },
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="job-cv/[id]" />
        </Stack>
        {/* accounts from before the sign-up Terms step agree once */}
        <TermsGate />
      </JobAlertsProvider>
    </CvProvider>
  );
}
