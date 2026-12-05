import { renderRouteTransition } from '@/components/route-transition';
import { TrainerPathProvider } from '@/components/trainer-path-provider';
import { QuizSyncRecovery } from '@/components/quiz-sync-feedback';
import { SplashProvider } from '@/components/splash-transition';
import { AccountDeletionGate } from '@/components/account-deletion-gate';
import { useEmailVerificationRequired } from '@/hooks/use-email-verification-required';
import { AppBackground } from '@/components/app-background';
import { FirstDiscoveryResume } from '@/components/first-discovery-resume';
import { EndgameResume } from '@/components/endgame-resume';
import { AudioProvider } from '@/components/audio-provider';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import 'react-native-reanimated';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { initializeFirebaseAnalytics } from '@/lib/firebase';



export const unstable_settings = {
  anchor: '(tabs)',
};

export default function RootLayout() {

  const colorScheme = useColorScheme();
  const verificationRequired = useEmailVerificationRequired();

  useEffect(() => {
    initializeFirebaseAnalytics().catch(() => {});
  }, []);

  const lightTheme = {
    ...DefaultTheme,
    colors: {
      ...DefaultTheme.colors,
      background: 'transparent',
    },
  };

  const darkTheme = {
    ...DarkTheme,
    colors: {
      ...DarkTheme.colors,
      background: 'transparent',
    },
  };

  return (
    <ThemeProvider value={colorScheme === 'dark' ? darkTheme : lightTheme}>
      <SplashProvider><AccountDeletionGate><TrainerPathProvider><AppBackground style={styles.container}>
        <Stack screenLayout={renderRouteTransition} screenOptions={{ headerShown: false, animation: 'none', contentStyle: { backgroundColor: 'transparent' } }}>
          <Stack.Protected guard={false}><Stack.Screen name="welcome" /></Stack.Protected>
          <Stack.Protected guard={!verificationRequired}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="doggydex" options={{ headerShown: false }} />
          <Stack.Screen name="quiz" options={{ headerShown: false }} />
          <Stack.Screen name="endgame" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="leaderboards" options={{ headerShown: false }} />
          <Stack.Screen name="profile" options={{ headerShown: false }} />
          <Stack.Screen name="trainer-collection" options={{ headerShown: false }} />
          <Stack.Screen name="account" options={{ headerShown: false }} />
          <Stack.Screen name="settings" options={{ headerShown: false }} />
          <Stack.Screen name="about" options={{ headerShown: false }} />
          <Stack.Screen name="privacy-policy" options={{ headerShown: false }} />
          <Stack.Screen name="help" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="signup" options={{ headerShown: false }} />
          <Stack.Screen name="oauthredirect" options={{ headerShown: false }} />
          <Stack.Screen name="first-discovery" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="username-setup" options={{ headerShown: false }} />
          <Stack.Screen
            name="modal"
            options={{
              presentation: 'transparentModal',
              title: 'Modal',
              contentStyle: { backgroundColor: 'transparent' },
            }}
          />
        </Stack.Protected>
          <Stack.Screen name="verify-email" options={{ headerShown: false, gestureEnabled: false }} />
        </Stack>
        <FirstDiscoveryResume verificationRequired={verificationRequired} />
        <EndgameResume verificationRequired={verificationRequired} />
        <QuizSyncRecovery />
      </AppBackground></TrainerPathProvider></AccountDeletionGate></SplashProvider>
      <StatusBar style="auto" />
      <AudioProvider />
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  background: {
    ...StyleSheet.absoluteFillObject,
  },
  backgroundImage: {
    transform: [{ translateY: -110 }],
  },
});
