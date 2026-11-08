import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { DoggyDexTheme } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { ThemedText } from './themed-text';

// Feedback never delays or disables Continue; only the caller's save lock does.
export function DiscoveryCompletion({ busy, onContinue, showLabel = true }) {
  const reduced = useReducedMotion();
  const entrance = useRef(new Animated.Value(1)).current;
  const sparkle = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced !== false) return;
    entrance.setValue(0);
    sparkle.setValue(0);
    const animation = Animated.parallel([
      Animated.timing(entrance, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.sequence([
        Animated.timing(sparkle, { toValue: 1, duration: 140, useNativeDriver: true }),
        Animated.timing(sparkle, { toValue: 0, duration: 460, useNativeDriver: true }),
      ]),
    ]);
    animation.start();
    return () => { animation.stop(); entrance.setValue(1); sparkle.setValue(0); };
  }, [reduced, entrance, sparkle]);
  return <View style={styles.container}>
    {showLabel ? <View style={styles.reward}>
      <Animated.View pointerEvents="none" accessible={false} style={{ opacity: sparkle, transform: [{ scale: sparkle.interpolate({ inputRange: [0, 1], outputRange: [.8, 1.15] }) }] }}>
        <MaterialIcons name="auto-awesome" size={22} color="#D69A45" />
      </Animated.View>
      <ThemedText accessibilityLiveRegion="polite" style={styles.label}>3 New Breeds Discovered!</ThemedText>
    </View> : null}
    <Animated.View style={{ opacity: entrance, transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }] }}>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={onContinue} style={({ pressed }) => [styles.button, pressed && { opacity: .85 }, busy && { opacity: .65 }]}>
        <ThemedText style={styles.buttonText}>{busy ? 'Saving…' : 'Continue'}</ThemedText>
      </Pressable>
    </Animated.View>
  </View>;
}
const styles = StyleSheet.create({
  container: { width: '100%', marginTop: 14 },
  reward: { minHeight: 32, paddingVertical: 6, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  label: { flexShrink: 1, color: '#925B17', fontSize: 18, lineHeight: 24, fontWeight: '700', textAlign: 'center' },
  button: { minHeight: 48, backgroundColor: DoggyDexTheme.colors.primary, padding: 12, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 16, lineHeight: 22, fontWeight: '800' },
});
