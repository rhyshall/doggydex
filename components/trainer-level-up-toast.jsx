import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

import { DoggyDexTheme } from '@/constants/theme';
import { HAPTIC, playSoundEffect, SFX, triggerHaptic } from '@/lib/audio-manager';
import { ThemedText } from './themed-text';

export function TrainerLevelUpToast({ level, reduceMotion, onDismiss }) {

  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    // Start the existing cue with its visual, through the saved audio preferences.
    playSoundEffect(SFX.LEVEL_UP);
    triggerHaptic(HAPTIC.SUCCESS);
    const animation = Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: reduceMotion ? 0 : 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.delay(reduceMotion ? 2500 : 2140),
      Animated.timing(progress, { toValue: 0, duration: reduceMotion ? 0 : 180, useNativeDriver: true }),
    ]);
    animation.start(({ finished }) => { if (finished) onDismiss(); });
    return () => animation.stop();
  }, [level, onDismiss, progress, reduceMotion]);

  return (
    <View pointerEvents="none" style={styles.position}>
      <Animated.View
        accessible accessibilityRole="text" accessibilityLiveRegion="polite"
        accessibilityLabel={`Level up! Trainer Level ${level}`}
        style={[styles.card, { opacity: progress, transform: [
          { translateY: reduceMotion ? 0 : progress.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) },
          { scale: reduceMotion ? 1 : progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
        ] }]}
      >
        <MaterialIcons name="stars" size={16} color={DoggyDexTheme.colors.primary} />
        <View style={{ flex: 1 }}>
          <ThemedText style={styles.title}>Woof! Level {level}!</ThemedText>
        </View>
        <View style={styles.pointer} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Anchor to the mascot without intercepting quiz controls.
  position: { position: 'absolute', left: 53, bottom: 37, width: 112, alignItems: 'flex-start', zIndex: 1800, elevation: 12 },
  card: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 7, borderRadius: 16, backgroundColor: '#FFF6E8', borderWidth: 2, borderColor: DoggyDexTheme.colors.gold, ...DoggyDexTheme.shadow },
  title: { color: DoggyDexTheme.colors.primary, fontSize: 12, lineHeight: 16, fontWeight: '900', letterSpacing: 0.6 },
  pointer: { position: 'absolute', left: -7, bottom: 6, width: 11, height: 11, backgroundColor: '#FFF6E8', borderLeftWidth: 2, borderBottomWidth: 2, borderColor: DoggyDexTheme.colors.gold, transform: [{ rotate: '45deg' }] },
});
