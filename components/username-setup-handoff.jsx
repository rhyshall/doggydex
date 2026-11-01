import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Keyboard, StyleSheet, View } from 'react-native';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import UsernameSetupScreen from './username-setup-screen';

// Both compositions stay mounted in the same viewport. The root AppBackground
// never moves, and navigation cannot add a second animation or remount the form.
export function UsernameSetupHandoff({ requested, preparedUserId, onError, onCancel, children }) {
  const progress = useRef(new Animated.Value(0)).current;
  const welcome = useRef(children);
  const reduced = useReducedMotion();
  const [ready, setReady] = useState(false);
  const [complete, setComplete] = useState(false);
  const handleReady = useCallback(() => setReady(true), []);
  // Freeze incoming catalog/auth copy updates while the outgoing card fades.
  if (!requested) welcome.current = children;

  useEffect(() => {
    if (!requested) {
      progress.setValue(0);
      setComplete(false);
      return undefined;
    }
    Keyboard.dismiss();
    if (!ready || reduced === null) return undefined;
    const animation = Animated.timing(progress, {
      toValue: 1, duration: reduced ? 0 : 250,
      easing: Easing.inOut(Easing.cubic), useNativeDriver: true,
    });
    animation.start(({ finished }) => { if (finished) setComplete(true); });
    return () => animation.stop();
  }, [requested, ready, reduced, progress]);

  useEffect(() => {
    if (!requested) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onCancel();
      return true;
    });
    return () => subscription.remove();
  }, [requested, onCancel]);

  return <View style={styles.viewport}>
    {!complete ? <Animated.View
      pointerEvents={requested ? 'none' : 'auto'}
      accessibilityElementsHidden={requested}
      importantForAccessibility={requested ? 'no-hide-descendants' : 'auto'}
      style={[styles.layer, { opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}
    >{welcome.current}</Animated.View> : null}
    <Animated.View
      pointerEvents={complete ? 'auto' : 'none'}
      accessibilityElementsHidden={!complete}
      importantForAccessibility={complete ? 'auto' : 'no-hide-descendants'}
      style={[styles.layer, { opacity: progress }]}
    >
      <UsernameSetupScreen preparedUserId={preparedUserId} interactive={complete}
        onReady={handleReady} onPreparationError={onError} />
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  viewport: { flex: 1 },
  layer: { ...StyleSheet.absoluteFillObject },
});
