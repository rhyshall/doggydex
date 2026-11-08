import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import { ThemedText } from './themed-text';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { getLocalImgAsset } from '@/lib/local-image-assets';

export const RARITY_LABELS = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', 'ultra-rare': 'Ultra Rare' };
export const RARITY_COLORS = { common: '#77634E', uncommon: '#227B69', rare: '#8657C5', 'ultra-rare': '#B87812' };

function DiscoveryCard({ slot, breed, revealed, selected, clue, disabled, onChoose, flipDuration, spotlight, compact, accent, onRevealComplete, cardHeight, squarePhoto, measuredLabelHeight = 0, onLabelLayout, imageSource }) {
  const flip = useRef(new Animated.Value(1)).current;
  const entrance = useRef(new Animated.Value(1)).current;
  const sparkle = useRef(new Animated.Value(0)).current;
  const lift = useRef(new Animated.Value(0)).current;
  const [faceUp, setFaceUp] = useState(false);
  const [cardWidth, setCardWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const photoSize = Math.max(28, (cardWidth || 70) - 14);
  const labelHeight = Math.max(36 * fontScale + 6, measuredLabelHeight);
  const reduced = useReducedMotion();
  const revealCallback = useRef(onRevealComplete);
  revealCallback.current = onRevealComplete;
  useEffect(() => {
    if (!compact || reduced !== false) { entrance.setValue(1); return undefined; }
    entrance.setValue(0);
    const animation = Animated.timing(entrance, { toValue: 1, duration: 220, delay: slot * 35, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [entrance, compact, reduced, slot]);
  useEffect(() => {
    sparkle.setValue(0);
    if (!faceUp || !revealed || !selected || reduced !== false) return;
    const animation = Animated.sequence([
      Animated.timing(sparkle, { toValue: 1, duration: 140, useNativeDriver: true }),
      Animated.timing(sparkle, { toValue: 0, duration: 360, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [faceUp, revealed, selected, reduced, sparkle]);
  const hiddenIdentity = spotlight && !selected;
  useEffect(() => {
    const animation = Animated.timing(lift, { toValue: selected && (spotlight || compact) ? 1 : 0, duration: reduced !== false ? 0 : 120, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [lift, selected, spotlight, compact, reduced]);
  useEffect(() => {
    let cancelled = false;
    flip.stopAnimation();
    flip.setValue(1);
    setFaceUp(false);
    if (!revealed) return undefined;
    if (reduced === null) return undefined;
    if (reduced) {
      setFaceUp(true);
      revealCallback.current?.(slot);
      return undefined;
    }
    // One visible face avoids Android's overlapping 3D/backface compositing.
    // Swap its contents only at the narrow midpoint, then settle face-up.
    const close = Animated.timing(flip, { toValue: 0.02, duration: flipDuration / 2, easing: Easing.in(Easing.cubic), useNativeDriver: true });
    const open = Animated.timing(flip, { toValue: 1, duration: flipDuration / 2, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    close.start(({ finished }) => {
      if (!finished || cancelled) return;
      setFaceUp(true);
      open.start(({ finished: opened }) => { if (opened && !cancelled) revealCallback.current?.(slot); });
    });
    return () => { cancelled = true; close.stop(); open.stop(); };
  }, [flip, revealed, reduced, flipDuration, slot, breed.id]);
  // Mount the selected photo before the flip compresses the native view.
  // Android gets stable image bounds; opacity only controls its reveal.
  const revealContents = revealed ? <>
        {squarePhoto ? <View collapsable={false} style={[styles.squarePhotoFrame, { width: photoSize, height: photoSize }]}><Image source={imageSource || getLocalImgAsset(breed.coats[0].filename)} style={{ width: photoSize, height: photoSize, flexShrink: 0 }} contentFit="cover" contentPosition="center" transition={0} priority="high" /></View> : <Image source={imageSource || getLocalImgAsset(breed.coats[0].filename)} style={[styles.image, compact && styles.compactImage, cardHeight && { height: Math.max(28, cardHeight - 46), aspectRatio: undefined }, hiddenIdentity && styles.glimpse]} contentFit="cover" contentPosition="center" transition={0} priority="high" />}
        {selected && reduced === false ? <Animated.View pointerEvents="none" style={[styles.revealSparkle, { opacity: sparkle, transform: [{ scale: sparkle.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.1] }) }] }]}><MaterialIcons name="auto-awesome" size={compact ? 18 : 24} color="#D69A45" /></Animated.View> : null}
        <ThemedText android_hyphenationFrequency="normal" textBreakStrategy="highQuality" onTextLayout={squarePhoto ? onLabelLayout : undefined} numberOfLines={squarePhoto ? undefined : compact ? 3 : undefined} style={[styles.name, compact && styles.compactName, squarePhoto && styles.squarePhotoName, squarePhoto && { minHeight: labelHeight }]}>{hiddenIdentity ? '???' : breed.name}</ThemedText>
        {selected ? <View style={styles.checkBadge}><MaterialIcons name="check-circle" size={compact ? 20 : 22} color="#D69A45" /></View> : <MaterialIcons name="lock" size={20} color="#846D5C" />}

  </> : null;
  return <Animated.View onLayout={squarePhoto ? event => setCardWidth(event.nativeEvent.layout.width) : undefined} style={[styles.card, compact && styles.compactCard, cardHeight && { height: cardHeight, aspectRatio: undefined }, squarePhoto && { height: photoSize + labelHeight + 18, aspectRatio: undefined }, selected && styles.selected, selected && styles.selectedGlow, { opacity: entrance.interpolate({ inputRange: [0, 1], outputRange: [.75, 1] }), transform: [{ scale: entrance.interpolate({ inputRange: [0, 1], outputRange: [.97, 1] }) }, { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, squarePhoto ? 0 : -6] }) }] }]}>
    {squarePhoto ? <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden style={{ position: 'absolute', left: 5, right: 5, top: 0, opacity: 0 }}><ThemedText onTextLayout={onLabelLayout} android_hyphenationFrequency="normal" textBreakStrategy="highQuality" style={styles.squarePhotoName}>{breed.name}</ThemedText></View> : null}
    <Pressable accessibilityRole="button" accessibilityLabel={revealed ? (hiddenIdentity ? 'Undiscovered dog, locked' : breed.name) : `Mystery dog ${slot + 1}${clue ? `, ${RARITY_LABELS[clue]}` : ''}`}
    accessibilityState={{ disabled, selected }} disabled={disabled} onPress={() => onChoose(slot)}
    style={({ pressed }) => [styles.touchTarget, pressed && styles.pressed]}>
    <Animated.View style={[styles.face, faceUp && revealed ? styles.front : styles.back,
      faceUp && revealed && selected && styles.selectedFront,
      compact && styles.compactFace,
      compact && faceUp && revealed && { borderColor: selected ? '#D69A45' : accent },
      { opacity: faceUp && revealed && !selected ? .72 : 1, transform: [{ scaleX: flip }] },
    ]}>
      {squarePhoto && revealed ? <View collapsable={false} pointerEvents="none" accessibilityElementsHidden={!faceUp} importantForAccessibility={faceUp ? 'auto' : 'no-hide-descendants'} style={[styles.squareRevealFace, styles.front, styles.compactFace, selected && styles.selectedFront, { paddingBottom: 7, opacity: faceUp ? 1 : 0 }]}>{revealContents}</View> : null}
      {faceUp && revealed ? (squarePhoto ? null : revealContents) : (
      <View style={styles.innerBorder}>
        
        <View style={[styles.seal, compact && styles.compactSeal, cardHeight && { width: 24, height: 24 }]}><MaterialIcons name="pets" size={compact ? 24 : 35} color="#F4D499" /></View>
        <ThemedText style={[styles.mystery, cardHeight && { fontSize: 22, lineHeight: 25 }]}>?</ThemedText>
        {clue ? <View style={[styles.clue, { backgroundColor: RARITY_COLORS[clue] }]}><ThemedText style={styles.clueText}>{RARITY_LABELS[clue]}</ThemedText></View>
          : !compact ? <ThemedText style={styles.hint}>A new friend</ThemedText> : null}
      </View>
      )}
    </Animated.View>
  </Pressable></Animated.View>;
}

const MemoizedDiscoveryCard = memo(DiscoveryCard);

// Hidden label measurement reserves space before flips; it is excluded from accessibility.
export function DiscoveryCards({ breeds, revealedSlots = [], selectedSlots = revealedSlots, clueSlot = null, clueRarity = null, disabled = false, onChoose, flipDuration = 620, spotlight = false, compact = false, accent = "#587C60", onRevealComplete, cardHeight, squarePhoto = false, imageSources }) {
  const [measuredLabelHeight, setMeasuredLabelHeight] = useState(0);
  const handlers = useRef({ onChoose, onRevealComplete });
  handlers.current = { onChoose, onRevealComplete };
  const choose = useCallback(slot => handlers.current.onChoose(slot), []);
  const reveal = useCallback(slot => handlers.current.onRevealComplete?.(slot), []);
  const onLabelLayout = useCallback(event => {
    const height = Math.ceil(event.nativeEvent.lines.reduce((sum, line) => sum + line.height, 0)) + 6;
    if (Number.isFinite(height)) setMeasuredLabelHeight(previous => Math.max(previous, height));
  }, []);
  return <View style={[styles.row, compact && styles.compactRow]}>{breeds.map((breed, slot) => <MemoizedDiscoveryCard key={slot} slot={slot} breed={breed} imageSource={revealedSlots.includes(slot) ? imageSources?.get(breed.id) : undefined}
    revealed={revealedSlots.includes(slot)} selected={selectedSlots.includes(slot)} clue={clueSlot === slot ? clueRarity : null}
    disabled={disabled || revealedSlots.includes(slot)} onChoose={choose} flipDuration={flipDuration} spotlight={spotlight} compact={compact} cardHeight={cardHeight} squarePhoto={squarePhoto} measuredLabelHeight={measuredLabelHeight} onLabelLayout={onLabelLayout} accent={accent} onRevealComplete={reveal} />)}</View>;
}

const styles = StyleSheet.create({
  compactRow: { gap: 6, paddingVertical: 0 },
  compactCard: { height: undefined, aspectRatio: .59, borderRadius: 10, shadowRadius: 3, elevation: 2 },
  compactFace: { borderRadius: 10, padding: 3, gap: 3 },
  compactImage: { height: undefined, aspectRatio: 1, borderRadius: 6 },
  squareRevealFace: { ...StyleSheet.absoluteFillObject, zIndex: 1, borderRadius: 10 },
  squarePhotoFrame: { flexShrink: 0, borderRadius: 6, overflow: 'hidden', alignSelf: 'center' },
  squarePhotoName: { flex: undefined, flexGrow: 0, flexShrink: 0, width: '100%', minHeight: 42, fontSize: 14, lineHeight: 18, fontWeight: '600', textAlign: 'center', textAlignVertical: 'center', includeFontPadding: false },
  compactName: { fontSize: 10, lineHeight: 12 },
  compactSeal: { width: 34, height: 34, borderRadius: 17 },
  revealSparkle: { position: 'absolute', top: 5, left: 5, zIndex: 2 },
  checkBadge: { position: 'absolute', right: 2, top: 2, borderRadius: 9, backgroundColor: '#FFFDF6' },
  row: { flexDirection: 'row', gap: 9, width: '100%', paddingVertical: 12 },
  card: { flex: 1, minWidth: 0, height: 214, borderRadius: 18, backgroundColor: '#593B30', shadowColor: '#412F25', shadowOpacity: .18, shadowRadius: 8, shadowOffset: { width: 0, height: 5 }, elevation: 5 },
  pressed: { transform: [{ translateY: -7 }, { scale: 1.02 }] },
  selected: { backgroundColor: '#FFFDF6' },
  touchTarget: { flex: 1 },
  selectedGlow: { shadowColor: '#D69A45', shadowOpacity: .23, shadowRadius: 7, elevation: 4 },
  face: { ...StyleSheet.absoluteFillObject, borderRadius: 18, overflow: 'hidden' },
  back: { backgroundColor: '#593B30', padding: 7, borderWidth: 1, borderColor: '#D8B77F' },
  innerBorder: { flex: 1, borderRadius: 12, borderWidth: 1, borderColor: '#AC855B', alignItems: 'center', justifyContent: 'space-evenly', paddingHorizontal: 3 },
  seal: { width: 58, height: 58, borderRadius: 29, backgroundColor: '#77503B', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#A67A4E' },
  mystery: { color: '#FFECC9', fontSize: 30, lineHeight: 35, fontWeight: '900' },
  hint: { color: '#E8C897', fontSize: 10 },
  clue: { borderRadius: 7, paddingVertical: 4, paddingHorizontal: 5 },
  clueText: { fontSize: 11, color: '#FFFFFF', fontWeight: '800' },
  front: { alignItems: 'center', backgroundColor: '#FFFDF6', borderWidth: 2, borderColor: '#DDB87A', padding: 6, gap: 6 },
  selectedFront: { borderColor: '#D69A45', backgroundColor: '#FFF5E3' },
  image: { width: '100%', height: 115, borderRadius: 11 },
  glimpse: { opacity: .8 },
  name: { fontSize: 12, lineHeight: 16, textAlign: 'center', fontWeight: '800', color: '#51392E', flex: 1 },
});
