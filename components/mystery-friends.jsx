import { discoveryPresentation } from '@/lib/discovery-rarity';
import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { DoggyDexTheme } from '@/constants/theme';
import { getLocalImgAsset } from '@/lib/local-image-assets';
import { TrainerCardGrid } from './trainer-card-grid';
import { ThemedText } from './themed-text';
import { DiscoveryCompletion } from './discovery-completion';


// Presentation only: callers retain the persisted pick/continue state and lock.
export function MysteryFriends({ ids, catalog, selectedIds, revealId, busy, onChoose, onContinue, error, allChoices = false, wildcard = false, roundComplete = false }) {
  const [flippedId, setFlippedId] = useState(null);
  const reduced = useReducedMotion();
  const photoReveal = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const insets = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const visible = Boolean(revealId && flippedId === revealId);
  const completedIds = ids.filter(id => selectedIds.includes(id)).slice(0, 3);
  const showCompleted = roundComplete && completedIds.length === 3 && (visible || !revealId);
  const accent = '#D69A45';
  useEffect(() => {
    if (!revealId) setFlippedId(null);
  }, [revealId]);
  useEffect(() => {
    glow.setValue(0);
    photoReveal.setValue(1);
    if (!visible || reduced !== false) return undefined;
    photoReveal.setValue(0);
    const entrance = Animated.timing(photoReveal, { toValue: 1, duration: 280, useNativeDriver: true });
    entrance.start();
    const animation = Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0, duration: 420, useNativeDriver: true }),
    ]);
    animation.start();
    return () => { animation.stop(); entrance.stop(); };
  }, [visible, reduced, glow, photoReveal]);
  const breed = revealId && catalog[revealId];
  const presentation = discoveryPresentation(breed);
  return <View style={styles.container}>
    {busy ? <ThemedText accessibilityLiveRegion="polite" style={styles.saving}>Saving your discovery...</ThemedText> : null}
    {showCompleted ? <Animated.View style={{ opacity: photoReveal.interpolate({ inputRange: [0, 1], outputRange: [.6, 1] }) }}>
      <View style={styles.completedCards}>
        {completedIds.map(id => <View key={id} style={styles.completedCard}>
          <Image accessibilityLabel={catalog[id].name} source={getLocalImgAsset(catalog[id].coats[0].filename)} contentFit="cover" style={styles.completedPhoto} transition={0} />
          <MaterialIcons name="check-circle" size={22} color={accent} style={styles.completedCheck} />
          <ThemedText style={[styles.completedName, { minHeight: 36 * fontScale + 6 }]}>{catalog[id].name}</ThemedText>
        </View>)}
      </View>
      <DiscoveryCompletion busy={busy} onContinue={onContinue} />
      {error ? <ThemedText accessibilityLiveRegion="polite" style={styles.error}>{error}</ThemedText> : null}
    </Animated.View> : <TrainerCardGrid allChoices={allChoices} ids={ids} catalog={catalog} selectedIds={selectedIds} accent={accent} revealId={revealId}
      disabled={busy || Boolean(revealId) || roundComplete} onChoose={onChoose}
      onRevealComplete={id => { if (id === revealId) setFlippedId(id); }} />
    }
    <Modal visible={visible && !roundComplete} transparent statusBarTranslucent navigationBarTranslucent animationType={reduced === false ? 'fade' : 'none'} onRequestClose={() => {}}>
      <View accessibilityViewIsModal style={[styles.backdrop, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
        <ScrollView style={styles.dialog} contentContainerStyle={styles.content}>
          <View style={styles.sparkle}>
            <Animated.View pointerEvents="none" style={[styles.glow, { opacity: glow, backgroundColor: presentation.glow }]} />
            <MaterialIcons name="auto-awesome" size={presentation.sparkleSize} color={presentation.accent} />
          </View>
          <ThemedText accessibilityRole="header" style={styles.title}>{wildcard ? 'New Wildcard Friend!' : presentation.title}</ThemedText>
          {breed ? <>
            <Animated.View style={[styles.photoWrap, { maxWidth: Math.min(230, height * .32), opacity: photoReveal.interpolate({ inputRange: [0, 1], outputRange: [.6, 1] }), transform: [{ scale: photoReveal.interpolate({ inputRange: [0, 1], outputRange: [.94, 1] }) }] }]}><Image source={getLocalImgAsset(breed.coats[0].filename)} contentFit="cover" style={[styles.photo, { maxWidth: Math.min(230, height * .32), borderColor: accent }]} transition={0} /><Animated.View pointerEvents="none" style={[styles.photoSparkle, { opacity: glow }]}><MaterialIcons name="auto-awesome" size={24} color={presentation.accent} /></Animated.View></Animated.View>
            <ThemedText style={styles.name}>{breed.name}</ThemedText>
          </> : null}
          {error ? <ThemedText accessibilityLiveRegion="polite" style={styles.error}>{error}</ThemedText> : null}
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={onContinue} style={({ pressed }) => [styles.button, wildcard && styles.wildcardButton, pressed && !busy && styles.buttonPressed, busy && { opacity: .65 }]}>
            <ThemedText style={styles.buttonText}>{busy ? 'Saving…' : 'Continue'}</ThemedText>
          </Pressable>
        </ScrollView>
      </View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  completedCards: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  completedCard: { flex: 1, minWidth: 0, padding: 5, borderRadius: 12, borderWidth: 2, borderColor: '#D69A45', backgroundColor: '#FFF5E3' },
  completedPhoto: { width: '100%', aspectRatio: 1, borderRadius: 8 },
  completedCheck: { position: 'absolute', right: 3, top: 3, backgroundColor: '#FFFDF6', borderRadius: 11 },
  completedName: { minHeight: 42, marginTop: 6, marginBottom: 3, fontSize: 14, lineHeight: 18, fontWeight: '600', textAlign: 'center', color: '#51392E' },
  saving: { textAlign: 'center', color: DoggyDexTheme.colors.text, marginBottom: 10 },
  container: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  backdrop: { flex: 1, backgroundColor: '#24170FB8', paddingHorizontal: 24, justifyContent: 'center', alignItems: 'center' },
  dialog: { flexGrow: 0, width: '100%', maxWidth: 360, backgroundColor: DoggyDexTheme.colors.card, borderRadius: 24, borderWidth: 1, borderColor: DoggyDexTheme.colors.border },
  content: { alignItems: 'center', padding: 20, gap: 14 },
  sparkle: { alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', width: 70, height: 70, borderRadius: 35, backgroundColor: '#FFA51F30' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '800', textAlign: 'center', color: DoggyDexTheme.colors.text },
  photoWrap: { width: '100%' },
  photoSparkle: { position: 'absolute', right: -8, top: -8, backgroundColor: DoggyDexTheme.colors.card, borderRadius: 18, padding: 4 },
  photo: { width: '100%', aspectRatio: 1, borderRadius: 16, borderWidth: 2 },
  name: { fontSize: 20, lineHeight: 26, fontWeight: '800', textAlign: 'center', color: DoggyDexTheme.colors.text },
  button: { width: '100%', minHeight: 48, padding: 12, borderRadius: 14, backgroundColor: DoggyDexTheme.colors.primary, opacity: 1, alignItems: 'center', justifyContent: 'center' },
  wildcardButton: { backgroundColor: DoggyDexTheme.colors.primary, opacity: 1, shadowColor: '#8A4A18', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.18, shadowRadius: 4, elevation: 3 },
  buttonPressed: { backgroundColor: '#E88A12' },
  buttonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 16 },
  error: { color: DoggyDexTheme.colors.error, textAlign: 'center' },
});
