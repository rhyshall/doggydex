import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TrainerRankImage } from './trainer-rank-image';
import { ThemedText } from './themed-text';
import { DoggyDexTheme } from '@/constants/theme';

export function TrainerRankCelebration({ rank, reduceMotion, onContinue }) {
  const insets = useSafeAreaInsets();
  const entrance = useRef(new Animated.Value(0)).current;
  const continued = useRef(false);
  const [canContinue, setCanContinue] = useState(false);
  const continueTimer = useRef(null);
  const buttonFade = useRef(new Animated.Value(0)).current;
  useEffect(() => () => { clearTimeout(continueTimer.current); buttonFade.stopAnimation(); }, [buttonFade]);
  useEffect(() => {
    const animation = Animated.timing(entrance, { toValue: 1, duration: reduceMotion ? 0 : 280, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [entrance, reduceMotion]);
  return <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {}}
    onShow={() => {
      if (continueTimer.current !== null) return;
      Animated.timing(buttonFade, { toValue: 1, duration: 2500, useNativeDriver: true }).start();
      continueTimer.current = setTimeout(() => setCanContinue(true), 2500);
    }}>
    <View style={styles.backdrop} accessibilityViewIsModal>
      <ScrollView bounces={false} contentContainerStyle={[styles.scroll, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}>
        <Animated.View style={[styles.card, { transform: [{ scale: reduceMotion ? 1 : entrance.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }] }]}>
          <ThemedText style={styles.eyebrow}>LEVEL {rank.minLevel} REACHED</ThemedText>
          <TrainerRankImage rank={rank.name} size={112} />
          <ThemedText accessibilityRole="header" style={styles.title}>New Trainer Rank!</ThemedText>
          <ThemedText style={styles.rank}>{rank.name}</ThemedText>
          <ThemedText style={styles.description}>Your dog knowledge keeps growing!</ThemedText>
          <Pressable accessibilityRole="button" disabled={!canContinue} accessibilityState={{ disabled: !canContinue }} onPress={() => {
            if (!canContinue || continued.current) return;
            continued.current = true;
            onContinue();
          }} style={({ pressed }) => [styles.button, pressed && { opacity: 0.85 }]}>
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, { borderRadius: 16, backgroundColor: DoggyDexTheme.colors.primary, opacity: buttonFade }]} />
            <ThemedText style={styles.buttonText}>Continue</ThemedText>
          </Pressable>
        </Animated.View>
      </ScrollView>
    </View>
  </Modal>;
}
const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#0008' },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 20 },
  card: { width: '100%', maxWidth: 460, alignSelf: 'center', alignItems: 'center', padding: 24, gap: 16, backgroundColor: '#FFF9EF', borderRadius: 24, borderWidth: 2, borderColor: DoggyDexTheme.colors.gold },
  eyebrow: { fontSize: 13, lineHeight: 19, fontWeight: '700', color: '#795639', textAlign: 'center' },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800', color: DoggyDexTheme.colors.text, textAlign: 'center' },
  rank: { fontSize: 23, lineHeight: 30, fontWeight: '800', color: '#925B17', textAlign: 'center' },
  description: { fontSize: 16, lineHeight: 23, color: '#795639', textAlign: 'center' },
  button: { width: '100%', minHeight: 50, padding: 14, borderRadius: 16, backgroundColor: '#9A9690', alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 16, lineHeight: 22, fontWeight: '800' },
});
