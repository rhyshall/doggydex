import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { onAuthStateChanged, reload } from 'firebase/auth';
import { useRouter } from 'expo-router';
import { useNavigationState } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ThemedText } from '@/components/themed-text';
import { SplashTransition } from '@/components/splash-transition';
import { DoggyDexTheme } from '@/constants/theme';
import { auth } from '@/lib/firebase-services';
import { logoutUserSession } from '@/lib/auth-session';
import { finishSignInTransition } from '@/lib/auth-transition';
import { requiresEmailVerification, requestVerificationEmail, VERIFICATION_RESEND_DELAY } from '@/lib/email-verification';
import { getUserProfileUsername, hasUsername, upsertUserProfile } from '@/lib/user-store';

export default function VerifyEmailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const routeNames = useNavigationState(state => state.routeNames);
  const [destination, setDestination] = useState(null);
  const navigatingRef = useRef(false);
  useEffect(() => {
    if (!destination || navigatingRef.current || auth.currentUser?.uid !== destination.uid) return;
    if (!routeNames.includes(destination.name)) return;
    // Token/auth listeners can finish before Stack.Protected registers the route.
    // Dispatch only against the committed navigator, and only once.
    navigatingRef.current = true;
    router.replace(destination.href);
  }, [destination, routeNames, router]);
  const [user, setUser] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState('');
  const [sentAt, setSentAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const checkingRef = useRef(false);
  const mounted = useRef(true);
  const remaining = Math.max(0, Math.ceil((sentAt + VERIFICATION_RESEND_DELAY - now) / 1000));

  const continueAfterVerification = useCallback(async (currentUser) => {
    if (requiresEmailVerification(currentUser) || navigatingRef.current || auth.currentUser?.uid !== currentUser.uid) return;
    await currentUser.getIdToken(true);
    if (!mounted.current || auth.currentUser?.uid !== currentUser.uid) return;
    await upsertUserProfile(currentUser);
    const username = await getUserProfileUsername(currentUser.uid);
    if (mounted.current && auth.currentUser?.uid === currentUser.uid) {
      setDestination({ uid: currentUser.uid, name: hasUsername(username) ? '(tabs)' : 'username-setup', href: hasUsername(username) ? '/' : '/username-setup' });
    }
  }, []);

  const send = useCallback(async (currentUser) => {
    if (!currentUser || auth.currentUser?.uid !== currentUser.uid) return;
    setSending(true);
    try {
      const time = await requestVerificationEmail(currentUser);
      if (!mounted.current || auth.currentUser?.uid !== currentUser.uid) return;
      setSentAt(time || 0);
      setNow(Date.now());
      setNotice('Verification email sent.');
    } catch (error) {
      if (mounted.current && auth.currentUser?.uid === currentUser.uid) {
        if (error?.code === 'auth/too-many-requests') { setSentAt(Date.now()); setNow(Date.now()); }
        setNotice(error?.code === 'auth/too-many-requests'
          ? 'Too many requests. Please wait before resending.'
          : 'Could not send the email. Check your connection and try again.');
      }
    } finally { if (mounted.current) setSending(false); }
  }, []);

  const check = useCallback(async (showNotice = true) => {
    const currentUser = auth.currentUser;
    if (!currentUser || checkingRef.current || navigatingRef.current) return;
    checkingRef.current = true;
    setBusy(true);
    try {
      await reload(currentUser);
      if (!mounted.current || auth.currentUser?.uid !== currentUser.uid) return;
      if (requiresEmailVerification(currentUser)) {
        if (showNotice) setNotice('Your email is not verified yet. Open the link in your email, then try again.');
      } else await continueAfterVerification(currentUser);
    } catch {
      if (mounted.current) setNotice('Could not check verification. Check your connection and try again.');
    } finally {
      checkingRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }, [continueAfterVerification]);

  useEffect(() => {
    mounted.current = true;
    finishSignInTransition();
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (!currentUser) { setUser(null); setDestination({ uid: undefined, name: 'login', href: '/login' }); return; }
      setUser(currentUser);
      if (requiresEmailVerification(currentUser)) void send(currentUser);
      else void check(false);
    });
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') void check(false); });
    const onFocus = () => { void check(false); };
    const browserWindow = Platform.OS === 'web' && typeof window !== 'undefined'
      && typeof window.addEventListener === 'function'
      && typeof window.removeEventListener === 'function' ? window : null;
    browserWindow?.addEventListener('focus', onFocus);
    return () => {
      mounted.current = false;
      unsubscribe(); listener.remove();
      browserWindow?.removeEventListener('focus', onFocus);
    };
  }, [check, router, send]);

  useEffect(() => {
    if (!sentAt) return undefined;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [sentAt]);

  async function switchAccount() {
    setBusy(true);
    try { await logoutUserSession(); }
    catch { setNotice('Could not sign out. Please try again.'); }
    finally { if (mounted.current) setBusy(false); }
  }

  if (!user) return <SplashTransition />;
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.page, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
    <View style={styles.card}>
      <MaterialIcons name="mark-email-unread" size={44} color={DoggyDexTheme.colors.primary} />
      <ThemedText accessibilityRole="header" style={styles.title}>Verify your email</ThemedText>
      <ThemedText style={styles.body}>Open the verification link sent to:</ThemedText>
      <ThemedText style={styles.email}>{user.email}</ThemedText>
      <ThemedText style={styles.body}>Then return here to finish setting up your DoggyDex account.</ThemedText>
      <ThemedText style={styles.body}>Can&apos;t find the email? Check your junk or spam folder.</ThemedText>
      {notice ? <ThemedText accessibilityLiveRegion="polite" style={styles.notice}>{notice}</ThemedText> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => check(true)} style={[styles.primary, busy && styles.disabled]}>
        {busy ? <ActivityIndicator color="#FFF" /> : <ThemedText style={styles.primaryLabel}>I’ve verified my email</ThemedText>}
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy || sending || remaining > 0} onPress={() => send(user)} style={styles.secondary}>
        <ThemedText style={[styles.secondaryLabel, (sending || remaining > 0) && styles.disabled]}>{sending ? 'Sending...' : remaining > 0 ? `Resend email in ${remaining}s` : 'Resend verification email'}</ThemedText>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy || sending} onPress={switchAccount} style={styles.secondary}>
        <ThemedText style={styles.secondaryLabel}>Use a different account</ThemedText>
      </Pressable>
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20 },
  card: { width: '100%', maxWidth: 420, padding: 24, alignItems: 'center', borderRadius: 28, borderWidth: 1, borderColor: '#EBC79F', backgroundColor: DoggyDexTheme.colors.card, ...DoggyDexTheme.shadow },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800', color: '#64371F', textAlign: 'center', marginTop: 16 },
  body: { color: DoggyDexTheme.colors.textSecondary, textAlign: 'center', fontSize: 15, lineHeight: 22, marginTop: 12 },
  email: { color: '#64371F', fontSize: 16, fontWeight: '700', textAlign: 'center', marginTop: 8 },
  notice: { color: '#795337', fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 16 },
  primary: { alignSelf: 'stretch', minHeight: 50, borderRadius: 14, backgroundColor: '#D95A08', alignItems: 'center', justifyContent: 'center', padding: 12, marginTop: 22 },
  primaryLabel: { color: '#FFF', fontWeight: '700', fontSize: 16, textAlign: 'center' },
  secondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, marginTop: 6 },
  secondaryLabel: { color: '#795337', fontSize: 14, fontWeight: '600', textAlign: 'center' },
  disabled: { opacity: 0.55 },
});
