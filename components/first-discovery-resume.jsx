import { useEffect } from 'react';
import { usePathname, useRootNavigationState, useRouter } from 'expo-router';
import { useTrainerProfile } from '@/hooks/use-trainer-profile';
import { shouldResumeFirstDiscovery } from '@/lib/first-discovery-rules';

export function FirstDiscoveryResume({ verificationRequired }) {
  const { user, profile, loading, error } = useTrainerProfile();
  const pathname = usePathname();
  const navigation = useRootNavigationState();
  const router = useRouter();
  const resume = Boolean(user) && shouldResumeFirstDiscovery({ profile, pathname, loading, error, verificationRequired });
  useEffect(() => {
    if (navigation?.key && resume) router.replace('/first-discovery');
  }, [navigation?.key, resume, pathname, router]);
  return null;
}
