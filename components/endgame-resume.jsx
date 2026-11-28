import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { usePathname, useRootNavigationState, useRouter } from 'expo-router';
import { useTrainerProfile } from '@/hooks/use-trainer-profile';
import { useQuizSync } from '@/hooks/use-quiz-sync';
import { needsFirstDiscovery } from '@/lib/first-discovery-rules';
import { shouldOfferGuidedTutorial } from '@/lib/onboarding-rules';
import { hasUsername } from '@/lib/user-store';
import { reconcileEndgameMilestones } from '@/lib/endgame-store';
import { auth } from '@/lib/firebase-services';

// Recovery for existing completers and awards earned before an interruption.
// Quiz owns its handoff so the final breed's normal celebration always finishes.
export function EndgameResume({ verificationRequired }) {
  const { user, profile, loading, error } = useTrainerProfile();
  const quizSync = useQuizSync(user?.uid);
  const pathname = usePathname();
  const navigation = useRootNavigationState();
  const router = useRouter();
  const [foreground, setForeground] = useState(0);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') setForeground(value => value + 1); });
    return () => subscription.remove();
  }, []);
  const enabled = Boolean(user && quizSync.ready && !quizSync.pending.length
    && !quizSync.receipts.some(item => !item.presented || item.reward.legendaryBreedIds?.length && !item.legendaryPresented)
    && profile && !loading && !error && !verificationRequired
    && hasUsername(profile) && !needsFirstDiscovery(profile) && !shouldOfferGuidedTutorial(profile.onboarding)
    && ['/', '/doggydex', '/profile'].includes(pathname));
  useEffect(() => {
    if (!enabled || !navigation?.key) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      reconcileEndgameMilestones(user.uid).then(pending => {
        if (active && auth.currentUser?.uid === user.uid && pending.length) router.push('/endgame');
      }).catch(error => {
        if (__DEV__) console.warn('Collection milestone check deferred', error.code || error.message);
      });
    }, 600);
    return () => { active = false; clearTimeout(timer); };
  }, [enabled, user?.uid, pathname, navigation?.key, router, foreground]);
  return null;
}
