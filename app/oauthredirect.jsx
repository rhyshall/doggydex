import { auth } from '@/lib/firebase-services';
import { SplashTransition } from '@/components/splash-transition';
import * as WebBrowser from 'expo-web-browser';
import { useEffect } from 'react';

import { useRouter } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { isSignInTransitionPending } from '@/lib/auth-transition';
import { isAccountAgeVerified } from '@/lib/account-age';
import { useNavigationState } from '@react-navigation/native';

export default function OAuthRedirect() {
  const router = useRouter();
  const routeNames = useNavigationState(state => state.routeNames);

  useEffect(() => {
    WebBrowser.maybeCompleteAuthSession();

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        // The root guard must finish eligibility before registering game routes.
        if (isAccountAgeVerified(user.uid) && routeNames.includes('(tabs)')) router.replace('/');
        return;
      }

      // A null initial auth snapshot can precede the Google credential exchange.
      if (!isSignInTransitionPending()) router.replace('/login');
    });

    return unsubscribe;
  }, [router, routeNames]);

  return <SplashTransition message="Finishing sign-in…" />;
}
