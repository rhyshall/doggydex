import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { ThemedText } from './themed-text';

export function CollectionMilestoneBadge({ kind, compact = false, style }) {
  const mastered = kind === 'ultimateDogMaster';
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!mastered || reduceMotion !== false || !focused) return undefined;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [mastered, reduceMotion, focused, glow]);
  const title = mastered ? 'Ultimate Dog Master' : 'All Breeds Discovered';
  return <View accessible accessibilityLabel={`${title} achieved`} style={[styles.badge, mastered && styles.master, compact && styles.compact, style]}>
    {mastered ? <Animated.View pointerEvents="none" style={[styles.glow, { opacity: reduceMotion !== false ? 0.25 : glow.interpolate({ inputRange: [0, 1], outputRange: [0.1, 0.5] }) }]} /> : null}
    <MaterialIcons name={mastered ? 'workspace-premium' : 'verified'} size={compact ? 20 : 25} color={mastered ? '#FFD879' : '#9C610C'} />
    {!compact ? <ThemedText style={[styles.label, mastered && styles.masterLabel]}>{mastered ? '👑 ' : ''}{title}</ThemedText> : null}
  </View>;
}

const styles = StyleSheet.create({
  badge: { maxWidth: '100%', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 16, borderWidth: 2, borderColor: '#FFA51F', backgroundColor: '#FFF0CB', overflow: 'hidden' },
  master: { backgroundColor: '#352711', borderColor: '#FFD879' },
  compact: { paddingHorizontal: 4, paddingVertical: 4, borderRadius: 10, marginLeft: 4 },
  glow: { ...StyleSheet.absoluteFillObject, backgroundColor: '#B17C28' },
  label: { flexShrink: 1, color: '#70470D', fontSize: 15, lineHeight: 22, fontWeight: '900', textAlign: 'center' },
  masterLabel: { color: '#FFE7AC' },
});
