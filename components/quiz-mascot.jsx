import { useEffect, useRef } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { Image } from 'expo-image';

// Measured alpha bounds in the 1254px PNG: x 62..1195, y 61..1155.
// Crop in the viewport so layout centers the artwork instead of the source canvas.
const scale = 68 / 1134;
export function QuizMascot({ celebration = 0, reduceMotion = false }) {
  const bounce = useRef(new Animated.Value(0)).current;
  const wag = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    bounce.setValue(0);
    wag.setValue(0);
    if (!celebration || reduceMotion) return;
    const animation = Animated.parallel([Animated.sequence([
      Animated.timing(bounce, { toValue: -7, duration: 130, useNativeDriver: true }),
      Animated.timing(bounce, { toValue: 0, duration: 170, useNativeDriver: true }),
    ]), Animated.sequence([
      Animated.timing(wag, { toValue: 1, duration: 90, useNativeDriver: true }),
      Animated.timing(wag, { toValue: -1, duration: 120, useNativeDriver: true }),
      Animated.timing(wag, { toValue: 0, duration: 90, useNativeDriver: true }),
    ])]);
    animation.start();
    return () => animation.stop();
  }, [celebration, reduceMotion, bounce, wag]);
  return <Animated.View pointerEvents="none" accessible={false} style={[styles.viewport, { transform: [{ translateY: bounce }, { rotate: wag.interpolate({ inputRange: [-1, 1], outputRange: ['-2deg', '2deg'] }) }] }]}>
    <Image source={require('../assets/images/username-mascot.png')} contentFit="contain" accessible={false} style={styles.image} />
  </Animated.View>;
}
const styles = StyleSheet.create({
  viewport: {
    width: 68,
    height: 1095 * scale,
    overflow: 'hidden',
    // The viewport's bottom matches the visible paws for card-edge positioning.
  },
  image: {
    position: 'absolute',
    width: 1254 * scale,
    height: 1254 * scale,
    left: -62 * scale,
    top: -61 * scale,
  },
});
