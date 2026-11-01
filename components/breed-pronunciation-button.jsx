import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Pressable, StyleSheet, View } from 'react-native';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { Feather } from '@expo/vector-icons';
import { getSpeechModule } from '@/lib/optional-speech';
import { createBreedPronunciation } from '@/lib/breed-pronunciation';

export function BreedPronunciationButton({ breedId, name, questionKey, active, alignToText = false }) {
  const [speech] = useState(getSpeechModule);
  const player = useRef(null);
  const [playing, setPlaying] = useState(false);
  const reduced = useReducedMotion();
  const highlight = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.timing(highlight, { toValue: playing ? 1 : 0, duration: reduced ? 0 : 180, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [playing, reduced, highlight]);
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    pulse.setValue(0);
    if (!playing || reduced !== false) return;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [playing, reduced, pulse]);
  if (speech && !player.current) player.current = createBreedPronunciation(speech);
  useEffect(() => {
    const current = player.current;
    if (!current) return undefined;
    // Invalidate both current playback and asynchronous voice lookups.
    setPlaying(false);
    void current.stop();
    return () => { void current.stop(); };
  }, [breedId, name, questionKey, active]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') { setPlaying(false); void player.current?.stop(); }
    });
    return () => subscription.remove();
  }, []);
  if (!name || !speech) return null;
  return <Pressable accessibilityRole="button" accessibilityLabel={`Hear breed pronunciation: ${name}`}
    accessibilityHint="Pronounces the displayed breed name in English" disabled={!active}
    onPress={() => {
      if (!active || AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      setPlaying(false);
      pulse.stopAnimation(); pulse.setValue(0);
      void player.current.speak(breedId, name, () => AccessibilityInfo.announceForAccessibility('Pronunciation is unavailable. Please try again.'), { onStart: () => setPlaying(true), onFinish: () => setPlaying(false) });
    }} style={[styles.touchTarget, alignToText && styles.textAligned]}>
    {({ pressed }) => <View style={[styles.circle, alignToText && styles.quizCircle, pressed && styles.pressed]}>
      <Animated.View pointerEvents="none" style={{ ...StyleSheet.absoluteFillObject, borderRadius: alignToText ? 20 : 15, backgroundColor: '#FFD8A3', opacity: highlight }} />
      {playing && reduced === false ? <Animated.View pointerEvents="none" style={[styles.ripple, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1] }) }] }]} /> : null}
      <Feather name="volume-2" size={alignToText ? 20 : 18} color={alignToText ? '#E77F12' : '#8A5C32'} />
    </View>}
  </Pressable>;
}

const styles = StyleSheet.create({
  touchTarget: { width: 44, height: 44, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  textAligned: { alignItems: 'flex-start', paddingLeft: 3 },
  circle: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#FFF1DB', borderWidth: 1, borderColor: '#E7CDA8', alignItems: 'center', justifyContent: 'center' },
  quizCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFEBCF', borderWidth: 1.75, borderColor: '#F39A35' },
  ripple: { ...StyleSheet.absoluteFillObject, borderRadius: 20, borderWidth: 2, borderColor: '#F39A35' },
  pressed: { backgroundColor: '#FFD8A3' },
});
