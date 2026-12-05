import { renderRouteTransition } from '@/components/route-transition';
import { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { AgeEligibilityGate } from './age-eligibility-gate';
import { getAccountAge, subscribeAccountAge } from '@/lib/account-age';
import { auth } from '@/lib/firebase-services';
import { ensureStartupProfile } from '@/lib/startup-profile';
import { requiresEmailVerification } from '@/lib/email-verification';
import { StartupError } from './startup-shell';
import { AppBackground } from './app-background';

export function AccountAccessGate({ children }) {

  const [age, setAge] = useState(getAccountAge);
  const [profile, setProfile] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => subscribeAccountAge(setAge), []);
  useEffect(() => {
    let active = true;
    setProfile(null);
    if (age.status === 'ready') {
      const user = auth.currentUser;
      if (user?.uid === age.uid) {
        // Email verification still owns profile setup for password accounts.
        const setup = Promise.resolve().then(() => requiresEmailVerification(user) ? undefined : ensureStartupProfile(user));
        setup.then(() => { if (active && auth.currentUser?.uid === age.uid) setProfile(age.uid); })
          .catch(error => {
            console.warn('Startup profile failed', error);
            if (active && auth.currentUser?.uid === age.uid) setProfile('error');
          });
      }
    }
    return () => { active = false; };
  }, [age, attempt]);
  if (profile === 'error' && age.status === 'ready') return <StartupError
    message="We could not load your trainer profile. Please reconnect and retry."
    retry={() => { setProfile(null); setAttempt(value => value + 1); }} />;
  if (age.status === 'signed-out' && auth.currentUser) return <AgeEligibilityGate status="loading" />;
  if (age.status === 'signed-out') return <AppBackground>
    <Stack key="signed-out" initialRouteName="welcome" screenLayout={renderRouteTransition} screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: 'transparent' } }}>
    <Stack.Protected guard={true}>
      <Stack.Screen name="welcome" />
      <Stack.Screen name="login" />
      <Stack.Screen name="signup" />
      <Stack.Screen name="oauthredirect" />
    </Stack.Protected>
    <Stack.Protected guard={false}>
      {['(tabs)', 'doggydex', 'quiz', 'endgame', 'leaderboards', 'profile', 'trainer-collection', 'account', 'settings', 'about', 'privacy-policy', 'help', 'first-discovery', 'username-setup', 'modal', 'verify-email'].map(name => <Stack.Screen key={name} name={name} />)}
    </Stack.Protected>
    </Stack>
  </AppBackground>;
  // Never show an account-bound form for a stale or unresolved auth session.
  if (['ask', 'blocked', 'ready'].includes(age.status)
    && (!age.uid || auth.currentUser?.uid !== age.uid)) return <AgeEligibilityGate status="loading" />;
  if (age.status !== 'ready') return <AgeEligibilityGate key={age.uid || 'signed-out'} status={age.status}
    accountLabel={auth.currentUser?.uid === age.uid ? auth.currentUser?.email || auth.currentUser?.displayName : undefined} />;
  if (profile !== age.uid) return <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#160800' }}><ActivityIndicator accessibilityLabel="Loading trainer profile" color="#FF9F1C" /></View>;
  return children();
}
