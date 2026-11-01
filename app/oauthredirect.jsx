import { auth } from '@/lib/firebase-services';
import { SplashTransition } from '@/components/splash-transition';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';

import { useRouter } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { isSignInTransitionPending } from '@/lib/auth-transition';

export default function OAuthRedirect() {
  const router = useRouter();

  useEffect(() => {
    WebBrowser.maybeCompleteAuthSession();

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        router.replace('/');
        return;
      }

      // A null initial auth snapshot can precede the Google credential exchange.
      if (!isSignInTransitionPending()) router.replace('/login');
    });

    return unsubscribe;
  }, [router]);

  return <SplashTransition message="Finishing sign-in…" />;
}
