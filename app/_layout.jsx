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
import { MaterialIcons } from '@expo/vector-icons';
import { Asset } from 'expo-asset';
import * as Font from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import 'react-native-reanimated';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { initializeFirebaseAnalytics } from '@/lib/firebase';

// Hold the native background until the branded assets and root are ready.
// Auth/profile loading continues through the existing SplashTransition screens.
if (Platform.OS !== 'web') {
  SplashScreen.preventAutoHideAsync().catch(console.warn);
  SplashScreen.setOptions({ duration: 0, fade: false });
}

export const unstable_settings = {
  anchor: '(tabs)',
};

function forFade({ current }) {
  return {
    cardStyle: {
      opacity: current.progress,
    },
  };
}

export default function RootLayout() {
  const [startupReady, setStartupReady] = useState(Platform.OS === 'web');
  const colorScheme = useColorScheme();
  const verificationRequired = useEmailVerificationRequired();

  useEffect(() => {
    initializeFirebaseAnalytics().catch(() => {});
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    Promise.allSettled([
      Asset.loadAsync([
        require('../img/doggydex_splash.png'),
        require('../img/doggydex_splash_artwork.png'),
        require('../img/background.jpg'),
      ]),
      Font.loadAsync(MaterialIcons.font),
    ]).then((results) => {
      results.forEach((result) => {
        if (result.status === 'rejected') console.warn('Startup asset loading failed', result.reason);
      });
      // A failed local asset must not leave the native splash up indefinitely.
      if (active) setStartupReady(true);
    });
    return () => { active = false; };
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

  if (!startupReady) return null;

  return (
    <View style={styles.container} onLayout={() => {
      if (Platform.OS !== 'web') SplashScreen.hide();
    }}>
    <ThemeProvider value={colorScheme === 'dark' ? darkTheme : lightTheme}>
      <SplashProvider><AccountDeletionGate><TrainerPathProvider><AppBackground style={styles.container}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}>
          <Stack.Protected guard={!verificationRequired}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'none' }} />
          <Stack.Screen name="doggydex" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="login" options={{ headerShown: false, animation: 'none' }} />
          <Stack.Screen name="signup" options={{ headerShown: false, animation: 'none' }} />
          <Stack.Screen name="oauthredirect" options={{ headerShown: false, animation: 'none' }} />
          <Stack.Screen name="quiz" options={{ headerShown: false, animation: 'none' }} />
          <Stack.Screen name="endgame" options={{ headerShown: false, animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="leaderboards" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="profile" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="account" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="settings" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="about" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="privacy-policy" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="help" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="first-discovery" options={{ headerShown: false, animation: 'fade', gestureEnabled: false }} />
          <Stack.Screen name="username-setup" options={{ headerShown: false, animation: 'none' }} />
          <Stack.Screen
            name="modal"
            options={{
              presentation: 'transparentModal',
              title: 'Modal',
              contentStyle: { backgroundColor: 'transparent' },
            }}
          />
        </Stack.Protected>
          <Stack.Screen name="verify-email" options={{ headerShown: false, animation: 'none', gestureEnabled: false }} />
        </Stack>
        <FirstDiscoveryResume verificationRequired={verificationRequired} />
        <EndgameResume verificationRequired={verificationRequired} />
        <QuizSyncRecovery />
      </AppBackground></TrainerPathProvider></AccountDeletionGate></SplashProvider>
      <StatusBar style="auto" translucent backgroundColor="transparent" />
      <AudioProvider />
    </ThemeProvider>
    </View>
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
