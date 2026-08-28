import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DoggyDexTheme } from '@/constants/theme';
import { auth } from '@/lib/firebase-services';
import { MaterialIcons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const DOGGYDEX_LOGO = require('../img/doggydex.png');

export default function AboutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const version = Constants.expoConfig?.version || '1.0.0';

  useEffect(() => onAuthStateChanged(auth, (user) => {
    if (!user) router.replace('/doggydex');
  }), [router]);

  return (
    <ThemedView style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(insets.top + 14, 28),
            paddingBottom: Math.max(insets.bottom + 24, 32),
          },
        ]}
      >
        <View style={styles.header}>
          <Pressable
            accessibilityLabel="Back to home"
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <MaterialIcons name="arrow-back" size={24} color={DoggyDexTheme.colors.text} />
          </Pressable>
          <ThemedText style={styles.title}>About</ThemedText>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.card}>
          <Image source={DOGGYDEX_LOGO} style={styles.logo} contentFit="contain" />
          <ThemedText style={styles.tagline}>Guess dog breeds. Unlock every coat.</ThemedText>
          <ThemedText style={styles.description}>
            DoggyDex is a dog-breed quiz and collection game built for curious dog lovers.
          </ThemedText>
          <View style={styles.divider} />
          <ThemedText style={styles.version}>Version {version}</ThemedText>
        </View>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 14 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,246,232,0.96)',
    ...DoggyDexTheme.shadow,
  },
  title: { flex: 1, color: '#FFFFFF', fontSize: 28, lineHeight: 34, fontWeight: '900', textAlign: 'center' },
  headerSpacer: { width: 44 },
  card: {
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 24,
    borderRadius: DoggyDexTheme.radii.large,
    backgroundColor: 'rgba(255,246,232,0.96)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.8)',
    ...DoggyDexTheme.shadow,
  },
  logo: { width: '82%', maxWidth: 330, aspectRatio: 1.5 },
  tagline: {
    marginTop: -14,
    color: DoggyDexTheme.colors.text,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '900',
    textAlign: 'center',
  },
  description: {
    maxWidth: 420,
    marginTop: 14,
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  divider: { width: '100%', height: 1, marginVertical: 20, backgroundColor: '#E6D8C8' },
  version: { color: DoggyDexTheme.colors.textMuted, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  pressed: { opacity: 0.72 },
});
