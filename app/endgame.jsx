import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useTrainerProfile } from '@/hooks/use-trainer-profile';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { DoggyDexCompleteCelebration } from '@/components/doggydex-complete-celebration';
import { UltimateDogMasterCelebration } from '@/components/ultimate-dog-master-celebration';
import { ThemedText } from '@/components/themed-text';
import { claimNextEndgameCelebration } from '@/lib/endgame-store';
import { auth } from '@/lib/firebase-services';
import { DoggyDexTheme } from '@/constants/theme';

export default function EndgameScreen() {
  const { user, loading } = useTrainerProfile();
  if (loading) return <View style={styles.screen}><ActivityIndicator color={DoggyDexTheme.colors.gold} /></View>;
  if (!user) return <Redirect href="/login" />;
  return <ClaimedCelebration key={user.uid} uid={user.uid} />;
}

function ClaimedCelebration({ uid }) {
  const router = useRouter();
  const { resumeQuiz } = useLocalSearchParams();
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const [milestone, setMilestone] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const claim = useRef(null);
  const leaving = useRef(false);
  const continueQuiz = () => {
    if (leaving.current || auth.currentUser?.uid !== uid) return;
    leaving.current = true;
    if (resumeQuiz === '1' && router.canGoBack()) router.back();
    else router.replace('/quiz');
  };
  const viewDex = () => {
    if (leaving.current || auth.currentUser?.uid !== uid) return;
    leaving.current = true;
    router.replace({ pathname: '/doggydex', params: { collectionFilter: milestone?.kind === 'ultimateDogMaster' ? 'completed' : 'all' } });
  };
  useEffect(() => {
    if (!focused || reduceMotion === null) return undefined;
    let active = true;
    // Reuse the promise during Strict Mode's effect replay; never claim the
    // second award before the first has actually been presented.
    claim.current ||= claimNextEndgameCelebration(uid);
    claim.current.then(next => {
      if (!active || auth.currentUser?.uid !== uid) return;
      if (next) setMilestone(next);
      else if (resumeQuiz === '1' && router.canGoBack()) router.back();
      else router.replace('/doggydex');
    }).catch(() => { if (active) { claim.current = null; setError(true); } });
    return () => { active = false; };
  }, [uid, focused, reduceMotion, attempt, router, resumeQuiz]);
  useEffect(() => {
    if (!focused) return undefined;
    // The explicit collection button owns the native back action too.
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [focused]);
  if (!focused) return <View style={styles.screen} />;
  if (error) return <View style={styles.screen}>
    <ThemedText style={styles.notice}>Connect to the internet to open your collection celebration.</ThemedText>
    <Pressable accessibilityRole="button" style={styles.button} onPress={() => { setError(false); setAttempt(value => value + 1); }}><ThemedText style={styles.buttonText}>Try again</ThemedText></Pressable>
    <Pressable accessibilityRole="button" style={styles.button} onPress={viewDex}><ThemedText style={styles.buttonText}>View my DoggyDex</ThemedText></Pressable>
  </View>;
  if (!milestone || reduceMotion === null) return <View style={styles.screen}><ActivityIndicator size="large" color={DoggyDexTheme.colors.gold} /></View>;
  return milestone.kind === 'ultimateDogMaster'
    ? <UltimateDogMasterCelebration milestone={milestone} onView={viewDex} reduceMotion={reduceMotion} />
    : <DoggyDexCompleteCelebration milestone={milestone} onContinueQuiz={continueQuiz} onView={viewDex} reduceMotion={reduceMotion} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#100E0C', justifyContent: 'center', alignItems: 'center', padding: 24, gap: 18 },
  notice: { color: '#FFF6E8', textAlign: 'center' },
  button: { padding: 16, borderRadius: 18, backgroundColor: DoggyDexTheme.colors.primary, minHeight: 48 },
  buttonText: { color: '#FFFFFF', fontWeight: '800' },
});
