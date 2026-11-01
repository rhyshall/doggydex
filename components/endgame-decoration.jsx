import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { BreedSilhouette } from './breed-silhouette';
import { CelebrationConfetti } from './celebration-confetti';
import { DoggyDexTheme } from '@/constants/theme';

export function EndgameBreedCards({ names = [], prestigious = false, reduceMotion }) {
  const drift = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return undefined;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(drift, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(drift, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [drift, reduceMotion]);
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    {names.slice(0, 8).map((name, index) => <Animated.View key={`${name}-${index}`} style={[styles.breedCard, prestigious && styles.masterCard, {
      top: `${7 + Math.floor(index / 2) * 25}%`, [index % 2 ? 'right' : 'left']: -28,
      transform: [{ rotate: `${(index % 2 ? 1 : -1) * (10 + index * 2)}deg` }, { translateY: reduceMotion ? 0 : drift.interpolate({ inputRange: [0, 1], outputRange: [index % 2 ? -7 : 7, index % 2 ? 7 : -7] }) }],
    }]}><BreedSilhouette name={name} color={prestigious ? '#FFD879' : '#AD7832'} /></Animated.View>)}
    {Array.from({ length: 18 }, (_, index) => <Animated.View key={index} style={[styles.spark, {
      left: `${(index * 37 + 3) % 100}%`, top: `${(index * 23 + 9) % 100}%`,
      opacity: reduceMotion ? 0.35 : drift.interpolate({ inputRange: [0, 1], outputRange: index % 2 ? [0.2, 0.8] : [0.8, 0.2] }),
      transform: [{ rotate: '45deg' }],
    }]} />)}
  </View>;
}

export function EndgameConfetti({ prestigious = false, reduceMotion }) {
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <View style={[styles.confetti, { top: '22%', left: '22%' }]}><CelebrationConfetti colors={['#FFA51F', '#FFE7AC', '#FFFFFF', '#FF6A00']} paws reduceMotion={reduceMotion} /></View>
    <View style={[styles.confetti, { top: prestigious ? '60%' : '45%', left: '78%' }]}><CelebrationConfetti colors={['#FFA51F', '#FFE7AC', '#FFFFFF']} paws reduceMotion={reduceMotion} /></View>
    {prestigious ? <View style={[styles.confetti, { top: '15%', left: '50%' }]}><CelebrationConfetti colors={['#FFD879', '#FFFFFF']} reduceMotion={reduceMotion} /></View> : null}
  </View>;
}

const styles = StyleSheet.create({
  breedCard: { position: 'absolute', width: 100, height: 90, justifyContent: 'center', alignItems: 'center', borderRadius: 20, borderWidth: 2, borderColor: DoggyDexTheme.colors.gold, backgroundColor: '#FFF6E8', opacity: 0.32 },
  masterCard: { backgroundColor: '#3D2D16', borderColor: '#FFD879', opacity: 0.5 },
  spark: { position: 'absolute', width: 4, height: 4, backgroundColor: DoggyDexTheme.colors.gold },
  confetti: { position: 'absolute', width: 1, height: 1 },
});
