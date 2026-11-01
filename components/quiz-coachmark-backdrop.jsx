import { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';

// Keep the blur in the quiz's native window, below the separate coachmark Modal.
// Android blur cannot reliably sample the quiz from inside a modal window.
export function QuizCoachmarkBackdrop({ visible, reduceMotion = false }) {
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) { opacity.setValue(0); return undefined; }
    const animation = Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: reduceMotion ? 0 : visible ? 220 : 100,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [opacity, reduceMotion, visible]);

  if (!visible) return null;
  return <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.overlay, { opacity }]}>
    <BlurView
      style={StyleSheet.absoluteFill}
      intensity={16}
      tint="default"
      experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : 'none'}
      blurReductionFactor={4}
    />
    <View style={[StyleSheet.absoluteFill, styles.dim]} />
  </Animated.View>;
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 400 },
  dim: { backgroundColor: 'rgba(35,24,16,0.12)' },
});
