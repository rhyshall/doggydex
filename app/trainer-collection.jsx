import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DoggyDexNavigation } from '@/components/doggydex-navigation';
import { DoggyDexTheme } from '@/constants/theme';
import { useProfileCollection } from '@/hooks/use-profile-collection';
import { auth } from '@/lib/firebase-services';
import { DoggyDexScreen } from './doggydex';

export default function TrainerCollectionRoute() {
  const { userId, trainerName } = useLocalSearchParams();
  const target = Array.isArray(userId) ? userId[0] : userId;
  const name = Array.isArray(trainerName) ? trainerName[0] : trainerName;
  const [attempt, setAttempt] = useState(0);
  return <TrainerCollection key={target + ':' + attempt} target={target} name={name} refresh={attempt > 0} retry={() => setAttempt(value => value + 1)} />;
}
function TrainerCollection({ target, name, refresh, retry }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const collection = useProfileCollection(target, { refresh });
  if (target && target === auth.currentUser?.uid) return <Redirect href="/doggydex" />;
  if (collection.records && collection.profile) return <DoggyDexScreen key={target} publicCollection={collection} />;
  const title = name ? name + "'s DoggyDex" : "Trainer's DoggyDex";
  return <ThemedView style={styles.screen}>
    <DoggyDexNavigation title={title} backLabel="Back to trainer profile" onBack={() => {
      if (router.canGoBack()) router.back();
      else router.replace(typeof target === 'string' && target && !target.includes('/') ? { pathname: '/profile', params: { uid: target } } : '/profile');
    }} />
    <View style={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.card}>
        {collection.loading ? <><ActivityIndicator accessibilityLabel="Loading trainer collection" size="large" color={DoggyDexTheme.colors.primary} /><ThemedText style={styles.message}>Loading collection...</ThemedText></> : <>
          <ThemedText accessibilityRole="header" style={styles.title}>Collection unavailable</ThemedText>
          <ThemedText accessibilityLiveRegion="polite" style={styles.message}>{collection.signInRequired ? 'Sign in to view trainer collections.' : collection.unavailable ? 'This trainer is no longer available.' : collection.message || 'Could not load this collection. Please try again.'}</ThemedText>
          <Pressable accessibilityRole="button" onPress={() => collection.signInRequired ? router.push('/login') : retry()} style={({ pressed }) => [styles.button, pressed && { opacity: 0.85 }]}><ThemedText style={styles.buttonText}>{collection.signInRequired ? 'Sign in' : 'Retry'}</ThemedText></Pressable>
        </>}
      </View>
    </View>
  </ThemedView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  content: { flex: 1, paddingHorizontal: 16, paddingTop: 24, alignItems: 'center', justifyContent: 'center' },
  card: { width: '100%', maxWidth: 480, padding: 24, gap: 16, borderRadius: 22, backgroundColor: '#FFF6E8', borderWidth: 1, borderColor: DoggyDexTheme.colors.border, alignItems: 'center', ...DoggyDexTheme.shadow },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '900', textAlign: 'center', color: DoggyDexTheme.colors.text },
  message: { fontSize: 14, lineHeight: 21, textAlign: 'center', color: DoggyDexTheme.colors.textSecondary },
  button: { minHeight: 44, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 14, backgroundColor: DoggyDexTheme.colors.primary, justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontWeight: '800' },
});
