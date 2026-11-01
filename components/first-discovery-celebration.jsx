import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import { CelebrationConfetti } from './celebration-confetti';
import { ThemedText } from './themed-text';
import { DoggyDexTheme } from '@/constants/theme';
import { getLocalImgAsset } from '@/lib/local-image-assets';
import { playSoundEffect, triggerHaptic, SFX, HAPTIC } from '@/lib/audio-manager';

export function FirstDiscoveryCelebration({ breed, coatId, imageSource, trainerStyle, first = false, firstDog = false, rarity = null, expedition = false, quick = false }) {
  const ultra = rarity === 'ultra-rare';
  const rare = rarity === 'rare';
  const major = first || firstDog || rare || ultra || expedition;
  const snappy = quick && !major;
  const accent = ultra ? '#BD811F' : rare ? '#8854C0' : DoggyDexTheme.colors.gold;
  // Older Companion reveals predate saved coat IDs and used numeric catalog order.
  const legacyCoat = !first && !coatId
    ? [...breed.coats].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))[0] : breed.coats[0];
  const coat = breed.coats.find(item => item.id === coatId) || legacyCoat;
  const progress = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let active = true;
    let animation;
    const feedback = setTimeout(() => {
      playSoundEffect(ultra ? SFX.DOGGYDEX_COMPLETE : rare || expedition ? SFX.TIER_UNLOCK : SFX.DISCOVERY);
      triggerHaptic(ultra ? HAPTIC.HEAVY : snappy ? HAPTIC.LIGHT : HAPTIC.SUCCESS);
    }, 0);
    const extraHaptic = ultra || rare || expedition ? setTimeout(() => triggerHaptic(ultra ? HAPTIC.HEAVY : HAPTIC.MEDIUM), ultra ? 500 : 350) : null;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => true).then(reduced => {
      if (!active) return;
      setReduceMotion(reduced);
      animation = Animated.timing(progress, { toValue: 1, duration: reduced ? 0 : first || firstDog ? 600 : ultra ? 1000 : major ? 800 : snappy ? 240 : 450, easing: Easing.out(major ? Easing.back(1.6) : Easing.cubic), useNativeDriver: true });
      animation.start();
    });
    return () => { active = false; animation?.stop(); clearTimeout(feedback); clearTimeout(extraHaptic); };
  }, [progress, rare, ultra, expedition, major, snappy, first, firstDog]);
  return <View style={styles.wrap}>
    <Animated.View style={[styles.card, { borderColor: accent, borderWidth: ultra ? 4 : 2, backgroundColor: ultra ? '#FFF0CD' : rare ? '#F5EAFF' : '#FFF6E8', ...(first || firstDog ? { shadowColor: accent, shadowOpacity: .28, shadowRadius: 16 } : {}), opacity: progress, transform: [{ scale: reduceMotion ? 1 : progress.interpolate({ inputRange: [0, 1], outputRange: [ultra ? .65 : major ? .8 : .96, 1] }) }] }]}>
      <MaterialIcons name="pets" size={26} color={DoggyDexTheme.colors.primary} />
      <ThemedText accessibilityRole="header" style={[styles.label, (first || firstDog) && styles.firstLabel, (rare || ultra) && { color: accent, fontSize: ultra ? 22 : 19, lineHeight: 27 }]}>{first || firstDog ? 'YOUR FIRST DISCOVERY' : ultra ? 'ULTRA RARE DISCOVERY!' : rare ? 'RARE DISCOVERY!' : 'A NEW FRIEND DISCOVERED!'}</ThemedText>
      <Image source={imageSource || getLocalImgAsset(coat.filename)} style={[styles.image, firstDog && styles.firstDogImage]} contentFit="cover" transition={0} priority="high" />
      <View style={styles.identity}>
        <ThemedText style={styles.name}>{breed.name}</ThemedText>
        <ThemedText style={styles.coat}>{coat.name}</ThemedText>
      </View>
      {trainerStyle ? <View style={styles.styleRow}><MaterialIcons name={trainerStyle.icon} size={20} color={DoggyDexTheme.colors.primary} /><ThemedText style={styles.styleText}>{trainerStyle.name}</ThemedText></View> : null}
    </Animated.View>
    {!snappy ? <CelebrationConfetti colors={[accent, DoggyDexTheme.colors.gold, '#FFE7AC']} paws reduceMotion={reduceMotion} /> : null}
  </View>;
}
const styles = StyleSheet.create({
  wrap: { width: '100%', alignItems: 'center' },
  card: { width: '100%', maxWidth: 380, alignItems: 'center', borderRadius: 24, padding: 18, gap: 8, backgroundColor: '#FFF6E8', borderWidth: 2, borderColor: DoggyDexTheme.colors.gold, ...DoggyDexTheme.shadow },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '900', color: DoggyDexTheme.colors.primary, textAlign: 'center' },
  firstLabel: { fontSize: 20, lineHeight: 27 },
  image: { width: '100%', aspectRatio: 1.3, borderRadius: 18 },
  firstDogImage: { aspectRatio: 1 },
  identity: { width: '100%', flexShrink: 0, gap: 8, paddingBottom: 2 },
  name: { fontSize: 23, lineHeight: 29, fontWeight: '900', textAlign: 'center', color: DoggyDexTheme.colors.text },
  coat: { fontSize: 14, lineHeight: 21, flexShrink: 0, textAlign: 'center', color: DoggyDexTheme.colors.textSecondary },
  styleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  styleText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: DoggyDexTheme.colors.textSecondary },
});
