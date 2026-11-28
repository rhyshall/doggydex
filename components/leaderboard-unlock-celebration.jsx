import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { DoggyDexTheme } from '@/constants/theme';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { ThemedText } from './themed-text';
import { playSoundEffect, SFX } from '@/lib/audio-manager';
import { quizStyles } from '@/styles/quizStyles';
import { EyeOff } from './eye-off-icon';

// Presentation only: the provider owns acknowledgement and run eligibility.
export function LeaderboardUnlockCelebration({ busy, onContinue, exploration = false }) {
  const reduced = useReducedMotion();
  const entrance = useRef(new Animated.Value(1)).current;
  const trophy = useRef(new Animated.Value(1)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const sounded = useRef(false);
  useEffect(() => {
    if (sounded.current) return;
    sounded.current = true;
    playSoundEffect(exploration ? SFX.NOT_HERE_UNLOCK : SFX.LEADERBOARDS_UNLOCK);
  }, [exploration]);
  useEffect(() => {
    if (reduced !== false) {
      entrance.setValue(1); trophy.setValue(1); burst.setValue(0);
      return undefined;
    }
    entrance.setValue(0); trophy.setValue(0); burst.setValue(0);
    const animation = Animated.parallel([
      Animated.timing(entrance, { toValue: 1, duration: 240, useNativeDriver: true }),
      Animated.timing(trophy, { toValue: 1, duration: 420, easing: Easing.out(Easing.back(1.25)), useNativeDriver: true }),
      Animated.timing(burst, { toValue: 1, duration: 850, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [burst, entrance, reduced, trophy]);

  return <Animated.View style={[styles.content, { opacity: entrance, transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.emblem}>
      <View style={styles.glow} />
      <Animated.View style={[styles.medallion, { transform: [{ scale: trophy.interpolate({ inputRange: [0, 1], outputRange: [.78, 1] }) }] }]}>
        <MaterialIcons name={exploration ? "travel-explore" : "emoji-events"} size={64} color="#C78B19" />
      </Animated.View>
      <MaterialIcons name="auto-awesome" size={22} color="#D7A23D" style={styles.sparkle} />
      {reduced === false ? Array.from({ length: 8 }, (_, index) => {
        const angle = index * Math.PI / 4;
        return <Animated.View key={index} style={[styles.particle, {
          opacity: burst.interpolate({ inputRange: [0, .15, .7, 1], outputRange: [0, .8, .45, 0] }),
          transform: [
            { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [Math.cos(angle) * 30, Math.cos(angle) * 72] }) },
            { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [Math.sin(angle) * 30, Math.sin(angle) * 64] }) },
            { rotate: `${index * 35}deg` },
          ],
        }]} />;
      }) : null}
    </View>
    <View style={styles.heading}>
      <ThemedText accessibilityRole="header" style={styles.title}>{exploration ? 'Things Just Got Trickier!' : <>You&apos;re Ready to Compete!</>}</ThemedText>
      <ThemedText style={styles.subtitle}>{exploration ? 'Not Here' : 'Leaderboards Unlocked'}</ThemedText>
    </View>
    {exploration ? <>
      <ThemedText style={styles.body}>{"Not every exploration leads to a discovery! Sometimes the breed you're searching for won't appear among the four dogs."}</ThemedText>
      <View style={styles.instruction}>
        <ThemedText style={styles.body}>When this happens, tap</ThemedText>
        <View pointerEvents="none" accessible accessibilityLabel="Not Here button preview" style={quizStyles.notHereButton}>
          <EyeOff size={18} color="#A65D0A" />
          <ThemedText style={quizStyles.notHereLabel}>Not Here</ThemedText>
        </View>
        <ThemedText style={styles.body}>to make your guess.</ThemedText>
      </View>
    </> : <ThemedText style={styles.body}>You&apos;ve earned your place on the leaderboard! Starting with your next quiz, your scores can compete for the top spot.</ThemedText>}
    {!exploration ? <ThemedText style={styles.note}>Previous quiz scores won&apos;t be ranked.</ThemedText> : null}
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy, busy }} disabled={busy} onPress={onContinue} style={({ pressed }) => [styles.button, pressed && styles.pressed, busy && { opacity: .65 }]}>
      <ThemedText style={styles.buttonText}>{busy ? 'Saving…' : 'Keep Playing!'}</ThemedText>
    </Pressable>
  </Animated.View>;
}

const styles = StyleSheet.create({
  content: { alignItems: 'center', gap: 16, paddingVertical: 4 },
  emblem: { width: 160, height: 132, alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', width: 128, height: 128, borderRadius: 64, backgroundColor: '#F7E4B680' },
  medallion: { width: 100, height: 100, borderRadius: 50, backgroundColor: '#FFF0C9', borderWidth: 1, borderColor: '#E8C879', alignItems: 'center', justifyContent: 'center' },
  sparkle: { position: 'absolute', top: 12, right: 12 },
  particle: { position: 'absolute', left: 77, top: 63, width: 6, height: 6, borderRadius: 2, backgroundColor: '#D7A23D' },
  heading: { gap: 6, width: '100%' },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '800', textAlign: 'center', color: '#543B2E' },
  subtitle: { fontSize: 17, lineHeight: 23, fontWeight: '700', textAlign: 'center', color: '#96641B' },
  body: { fontSize: 16, lineHeight: 24, color: '#705644', textAlign: 'center' },
  instruction: { width: '100%', alignItems: 'center', gap: 6 },
  note: { fontSize: 14, lineHeight: 20, color: '#846D5C', textAlign: 'center' },
  button: { width: '100%', minHeight: 52, padding: 14, borderRadius: 16, backgroundColor: DoggyDexTheme.colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  pressed: { backgroundColor: '#E85F00' },
  buttonText: { fontSize: 18, lineHeight: 24, fontWeight: '800', color: '#FFFFFF', textAlign: 'center' },
});
