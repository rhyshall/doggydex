import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase-services';
import { clearLocalAccountState } from '@/lib/auth-session';
import { ThemedText } from './themed-text';
import { AppBackground } from './app-background';
import { DoggyDexTheme } from '@/constants/theme';
import { SplashTransition } from './splash-transition';

// Mount outside progression providers so a deleted profile is never re-enrolled.
export function AccountDeletionGate({ children }) {
  const [state, setState] = useState({ loading: true });
  const sawDeletion = useRef(false);
  const [attempt, setAttempt] = useState(0), [cleanupError, setCleanupError] = useState(false);
  useEffect(() => {
    let stopStatus, active = true;
    const stopAuth = onAuthStateChanged(auth, async user => {
      stopStatus?.();
      if (!active) return;
      if (!user) {
        if (sawDeletion.current) {
          try { await clearLocalAccountState(); sawDeletion.current = false; }
          catch { if (active) setState({ loading: false, error: true }); return; }
        }
        if (active) setState({ loading: false }); return;
      }
      setState({ loading: true });
      stopStatus = onSnapshot(doc(db, 'accountDeletionJobs', user.uid), snapshot => {
        if (active && auth.currentUser?.uid === user.uid) {
          sawDeletion.current = snapshot.exists();
          setState({ loading: false, job: snapshot.data() });
        }
      }, () => {
        if (active) setState(previous => ({ ...previous, loading: false, error: true }));
      });
    });
    return () => { active = false; stopAuth(); stopStatus?.(); };
  }, [attempt]);
  async function leave() {
    try { await clearLocalAccountState(); await signOut(auth); }
    catch { setCleanupError(true); }
  }
  if (!state.loading && !state.job && !state.error) return children;
  if (state.loading) return <SplashTransition message="Checking your account…" />;
  const complete = state.job?.status === 'complete';
  return <AppBackground>
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
    {state.loading ? <ActivityIndicator color={DoggyDexTheme.colors.primary} accessibilityLabel="Checking account status" /> : <>
      <View style={styles.icon}>
        <MaterialIcons name={complete ? 'check-circle-outline' : state.error ? 'error-outline' : 'pets'} size={36} color={DoggyDexTheme.colors.primary} />
      </View>
      <ThemedText accessibilityRole="header" style={styles.title}>{complete ? 'Account deleted' : state.job ? 'Deleting your account' : 'Could not check account status'}</ThemedText>
      <ThemedText style={styles.message}>{complete ? 'Your DoggyDex account and online profile data have been deleted.' : state.job ? 'Your request is saved. Cleanup continues securely even if you close the app. Temporary failures are retried automatically.' : 'Please reconnect and retry before continuing.'}</ThemedText>
      {state.job && !complete && !state.error ? <ActivityIndicator color={DoggyDexTheme.colors.primary} /> : null}
      {cleanupError ? <ThemedText>Could not clear this device’s session. Please retry.</ThemedText> : null}
      {state.error ? <Pressable accessibilityRole="button" style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]} onPress={() => setAttempt(n => n + 1)}><ThemedText style={styles.buttonText}>Retry</ThemedText></Pressable> : null}
      {complete ? <Pressable accessibilityRole="button" style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]} onPress={leave}><ThemedText style={styles.buttonText}>Continue</ThemedText></Pressable> : null}
    </>}
        </View>
      </ScrollView>
    </SafeAreaView>
  </AppBackground>;
}
const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 440, padding: 28, gap: 18, alignItems: 'center', borderRadius: DoggyDexTheme.radii.large, backgroundColor: DoggyDexTheme.colors.card, borderWidth: 1, borderColor: DoggyDexTheme.colors.border, ...DoggyDexTheme.shadow },
  icon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFE9C4' },
  title: { fontSize: 26, lineHeight: 34, fontWeight: '800', textAlign: 'center', color: DoggyDexTheme.colors.text },
  message: { fontSize: 15, lineHeight: 23, textAlign: 'center', color: DoggyDexTheme.colors.textSecondary },
  button: { width: '100%', minHeight: 50, padding: 14, alignItems: 'center', justifyContent: 'center', borderRadius: DoggyDexTheme.radii.small, backgroundColor: DoggyDexTheme.colors.primary, marginTop: 4 },
  buttonPressed: { opacity: 0.82 },
  buttonText: { color: '#FFFFFF', fontSize: 16, lineHeight: 22, fontWeight: '800', textAlign: 'center' },
});
