import { useCallback, useEffect, useRef } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DoggyDexTheme } from '@/constants/theme';
import { quizStyles } from '@/styles/quizStyles';
import { ThemedText } from './themed-text';
import { EyeOff } from './eye-off-icon';
import { playSoundEffect, SFX } from '@/lib/audio-manager';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

export function NotHereIntroduction({ tour, visible }) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const entrance = useRef(new Animated.Value(0)).current;
  const presented = useRef(false);
  const animation = useRef(null);
  const onShow = useCallback(() => {
    if (!visible) return;
    // Re-renders, save retries and foregrounding must not replay this unlock.
    if (!presented.current) {
      presented.current = true;
      void playSoundEffect(SFX.NOT_HERE_UNLOCK);
    }
    animation.current?.stop();
    animation.current = Animated.timing(entrance, { toValue: 1, duration: reducedMotion !== false ? 0 : 280, useNativeDriver: true });
    animation.current.start();
  }, [entrance, reducedMotion, visible]);
  useEffect(() => () => animation.current?.stop(), []);
  if (!visible) return null;
  return <Modal transparent animationType="none" onShow={onShow} onRequestClose={() => {}}>
    <View accessibilityViewIsModal style={[styles.overlay, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20, paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }]}>
      <Animated.View style={[styles.card, { opacity: entrance, transform: [{ scale: reducedMotion !== false ? 1 : entrance.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }]}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.emblem}><MaterialIcons name="search" size={40} color="#B87822" /></View>
          <ThemedText style={styles.eyebrow}>NEW ABILITY UNLOCKED!</ThemedText>
          <ThemedText accessibilityRole="header" style={styles.title}>Not Here 🔎</ThemedText>
          <ThemedText style={styles.body}>{"Sometimes, the correct breed won't appear in any of the four photos!"}</ThemedText>
          <View style={styles.instruction}>
            <ThemedText style={styles.body}>If none of the dogs match, tap</ThemedText>
            <View pointerEvents="none" accessible accessibilityLabel="Preview of the Not Here button" style={quizStyles.notHereButton}>
              <EyeOff size={18} color="#A65D0A" />
              <ThemedText style={quizStyles.notHereLabel}>Not Here</ThemedText>
            </View>
            <ThemedText style={styles.body}>to make your guess.</ThemedText>
          </View>
          <ThemedText style={styles.body}>Look carefully — appearances can be deceiving!</ThemedText>
          {tour.error ? <ThemedText accessibilityRole="alert" style={styles.error}>{tour.error}</ThemedText> : null}
          <Pressable accessibilityRole="button" accessibilityState={{ busy: tour.busy, disabled: tour.busy }} disabled={tour.busy} onPress={tour.finish} style={({ pressed }) => [styles.button, (pressed || tour.busy) && styles.pressed]}>
            <ThemedText style={styles.buttonText}>{tour.busy ? 'Saving…' : 'Got It!'}</ThemedText>
          </Pressable>
        </ScrollView>
      </Animated.View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(28,20,14,0.55)' },
  card: { width: '100%', maxWidth: 380, maxHeight: '100%', borderRadius: 24, backgroundColor: '#FFF6E8', borderWidth: 1, borderColor: '#E7CDA8', overflow: 'hidden', ...DoggyDexTheme.shadow },
  content: { padding: 20, gap: 10, alignItems: 'center' },
  instruction: { width: '100%', alignItems: 'center', gap: 6 },
  emblem: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF0C9' },
  eyebrow: { fontSize: 13, lineHeight: 18, fontWeight: '800', color: DoggyDexTheme.colors.primary, textAlign: 'center' },
  title: { fontSize: 27, lineHeight: 34, fontWeight: '800', color: '#543B2E', textAlign: 'center' },
  body: { fontSize: 16, lineHeight: 23, color: '#705644', textAlign: 'center' },
  error: { fontSize: 13, lineHeight: 18, color: DoggyDexTheme.colors.error, textAlign: 'center' },
  button: { width: '100%', minHeight: 52, padding: 14, borderRadius: 16, backgroundColor: DoggyDexTheme.colors.primary, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 18, lineHeight: 24, fontWeight: '800', color: '#FFFFFF' },
  pressed: { opacity: .7 },
});
