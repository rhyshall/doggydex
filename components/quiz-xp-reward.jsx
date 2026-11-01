import { Image } from 'expo-image';
import { PointAward, StreakBadge } from '@/components/streak-reward-content';
import { DoggyDexTheme } from '@/constants/theme';
import { getStreakBonusXP } from '@/lib/progression-rules';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { playSoundEffect, triggerHaptic, SFX, HAPTIC } from '@/lib/audio-manager';
import { POINTS_DELAY, POINTS_DURATION, STREAK_CELEBRATION_DELAY, STREAK_REWARD_DURATION, COAT_REWARD_DURATION } from '@/lib/quiz-reward-presentation';

export { STREAK_REWARD_DURATION, COAT_REWARD_DURATION };

// Keep the original flame streak badge and combined points award.
// Reward amounts still come from the existing progression calculation.
function FloatingPointAward({ position, reduceMotion, onFinished }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.94)).current;
  useEffect(() => {
    opacity.setValue(0);
    translateY.setValue(0);
    scale.setValue(reduceMotion ? 1 : 0.94);
    const extraHold = position.bonusXP > 0 ? 600 : 0;
    const animation = Animated.sequence([
      Animated.delay(Math.max(0, position.startedAt + POINTS_DELAY - Date.now())),
      Animated.parallel([
        Animated.sequence([
          Animated.timing(opacity, { toValue: 1, duration: 70, useNativeDriver: true }),
          Animated.delay(180 + extraHold),
          Animated.timing(opacity, { toValue: 0, duration: 280, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(scale, { toValue: reduceMotion ? 1 : 1.06, duration: 120, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.timing(scale, { toValue: 1, duration: 140, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        ]),
        Animated.timing(translateY, { toValue: reduceMotion ? 0 : -8, duration: POINTS_DURATION + extraHold, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]),
    ]);
    animation.start(({ finished }) => { if (finished) onFinished?.(position.id); });
    return () => animation.stop();
  }, [position, reduceMotion, opacity, translateY, scale, onFinished]);
  return <View style={[styles.anchor, { left: position.pointsLeft, top: position.pointsTop, width: position.pointsWidth }]}>
    <Animated.View style={[styles.reward, { opacity, transform: [{ translateY }, { scale }] }]}>
      <PointAward bonusXP={position.bonusXP} />

    </Animated.View>
  </View>;
}

function FloatingStreakBadge({ position, reduceMotion }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.85)).current;
  const burst = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.sequence([
      Animated.delay(Math.max(0, position.startedAt + STREAK_CELEBRATION_DELAY - Date.now())),
      Animated.parallel([
        Animated.timing(burst, { toValue: 1, duration: 340, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.sequence([
          Animated.timing(opacity, { toValue: 1, duration: 120, useNativeDriver: true }),
          Animated.delay(1100),
          Animated.timing(opacity, { toValue: 0, duration: 270, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(scale, { toValue: reduceMotion ? 1 : 1.08, duration: 120, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.timing(scale, { toValue: 1, duration: 140, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        ]),
      ]),
    ]);
    animation.start();
    return () => animation.stop();
  }, [position, reduceMotion, opacity, scale, burst]);
  return <Animated.View style={[styles.anchor, { left: position.left, top: position.top, width: position.width, opacity, transform: [{ scale }] }]}>
    {!reduceMotion ? <View style={styles.burst}>{Array.from({ length: 4 }, (_, index) => {
      const angle = index * Math.PI / 2;
      return <Animated.View key={index} style={[styles.particle, { opacity: burst.interpolate({ inputRange: [0, .15, .65, 1], outputRange: [0, .85, .65, 0] }), transform: [
        { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [Math.cos(angle) * 18, Math.cos(angle) * 48] }) },
        { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [Math.sin(angle) * 10, Math.sin(angle) * 28 - 10] }) },
      ] }]} />;
    })}</View> : null}
    <StreakBadge streak={position.streak} width={position.width} majorMilestone={position.bonusXP > 0 && position.streak >= 10} />
  </Animated.View>;
}

export const QuizXpReward = forwardRef(function QuizXpReward({ questionKey, reduceMotion = false, showPoints = true, onActivityChange }, ref) {
  const host = useRef(null);
  const requestId = useRef(0);
  const feedbackCompletion = useRef(null);
  const lastCoatId = useRef(null);
  const coatAnchor = useRef(null);
  const [position, setPosition] = useState(null);
  const [coatUnlocked, setCoatUnlocked] = useState(false);
  const coatOpacity = useRef(new Animated.Value(0)).current;
  const coatTranslateY = useRef(new Animated.Value(0)).current;
  const finishFeedback = useCallback(id => {
    if (feedbackCompletion.current?.id === id) feedbackCompletion.current.resolve(true);
  }, []);

  useImperativeHandle(ref, () => ({
    show(card, { streak = 0, bonusXP = 0, starterBonusXP = 0 } = {}) {
      feedbackCompletion.current?.resolve(false);
      const id = ++requestId.current;
      coatAnchor.current = { id };
      if (!card || !host.current) return;
      let resolve;
      const promise = new Promise(done => { resolve = done; });
      feedbackCompletion.current = { id, promise, resolve };
      const startedAt = Date.now();
      const milestone = getStreakBonusXP(streak) > 0;
      card.measureInWindow((cardX, cardY, width, height) => {
        if (id !== requestId.current || width <= 0 || height <= 0 || !host.current) { resolve(false); return; }
        host.current.measureInWindow((hostX, hostY, hostWidth) => {
          if (id !== requestId.current || hostWidth <= 0) { resolve(false); return; }
          const place = () => {
            const badgeWidth = Math.min(Math.max(width, 140), 190, hostWidth - 24);
            if (id !== requestId.current) { resolve(false); return; }
            const pointsWidth = width * 0.8;
            const pointsLeft = Math.max(12, Math.min(cardX - hostX + width * 0.1, hostWidth - pointsWidth - 12));
            const pointsTop = Math.max(0, cardY - hostY - 30);
            const pointsCenter = pointsLeft + pointsWidth / 2;
            // Sit beside the score bubble, using the inward side of the grid
            // so right-hand answers cannot push the coat name off screen.
            const coatWidth = Math.min(260, hostWidth - 24);
            const anchor = {
              left: Math.max(12, Math.min(pointsCenter - coatWidth / 2, hostWidth - coatWidth - 12)),
              top: Math.max(8, cardY - hostY - (milestone ? 190 : 90)),
              width: coatWidth,
            };
            coatAnchor.current = { ...coatAnchor.current, anchor };
            if (coatAnchor.current.name) setCoatUnlocked({ ...coatAnchor.current });
            const nextPosition = {
              id, streak, bonusXP, starterBonusXP, startedAt, milestone,
              cardLeft: cardX - hostX, cardTop: cardY - hostY, cardWidth: width,
              left: Math.max(12, Math.min(cardX - hostX + (width - badgeWidth) / 2, hostWidth - badgeWidth - 12)),
              top: Math.max(20, cardY - hostY - 120),
              width: badgeWidth,
              pointsWidth, pointsLeft, pointsTop,
            };
            setPosition(nextPosition);
          };
          place();
        });
      });
      return id;
    },
    whenFinished(id) {
      return id != null && feedbackCompletion.current?.id === id
        ? feedbackCompletion.current.promise : Promise.resolve(false);
    },
    showCoat(id, name, imageSource) {
      if (id == null || id !== requestId.current || id === lastCoatId.current || !name?.trim()) return;
      lastCoatId.current = id;
      coatAnchor.current = { ...coatAnchor.current, id, name: name.trim(), imageSource };
      if (coatAnchor.current.anchor) setCoatUnlocked({ ...coatAnchor.current });
    },
  }), []);

  useEffect(() => {
    if (!position || !showPoints) { onActivityChange?.(false); if (position) setPosition(null); return; }
    onActivityChange?.(true);
    const duration = Math.max(POINTS_DELAY + POINTS_DURATION + (position.bonusXP > 0 ? 600 : 0), position.milestone ? STREAK_CELEBRATION_DELAY + 1490 : 0);
    const timer = setTimeout(() => { onActivityChange?.(false); setPosition(current => current?.id === position.id ? null : current); }, Math.max(0, position.startedAt + duration - Date.now()));
    return () => { clearTimeout(timer); onActivityChange?.(false); };
  }, [position, showPoints, onActivityChange]);

  useEffect(() => () => { requestId.current += 1; feedbackCompletion.current?.resolve(false); }, []);
  useLayoutEffect(() => {
    requestId.current += 1;
    feedbackCompletion.current?.resolve(false);
    setPosition(null);
  }, [questionKey]);

  useEffect(() => {
    coatOpacity.setValue(0);
    coatTranslateY.setValue(reduceMotion ? 0 : 6);
    if (!coatUnlocked) return undefined;
    const animation = Animated.sequence([
      Animated.parallel([
        Animated.timing(coatOpacity, { toValue: 1, duration: 150, useNativeDriver: true }),
        Animated.timing(coatTranslateY, { toValue: 0, duration: 150, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
      Animated.delay(COAT_REWARD_DURATION - 350),
      Animated.timing(coatOpacity, { toValue: 0, duration: 200, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    ]);
    animation.start(({ finished }) => {
      if (finished) setCoatUnlocked(current => current?.id === coatUnlocked.id ? false : current);
    });
    return () => animation.stop();
  }, [coatUnlocked, coatOpacity, coatTranslateY, reduceMotion]);

  useEffect(() => {
    if (position && !position.milestone && !showPoints) finishFeedback(position.id);
  }, [position, showPoints, finishFeedback]);

  useEffect(() => {
    if (!showPoints || !position?.milestone) return;
    const timer = setTimeout(() => {
      playSoundEffect(SFX.STREAK);
      triggerHaptic(position.streak >= 10 ? HAPTIC.HEAVY : HAPTIC.MEDIUM);
    }, Math.max(0, position.startedAt + STREAK_CELEBRATION_DELAY - Date.now()));
    return () => clearTimeout(timer);
  }, [position, showPoints]);

  return <View ref={host} collapsable={false} pointerEvents="none" style={styles.overlay}>
    {position ? <>
      {showPoints && position.milestone ? <FloatingStreakBadge key={`streak-${position.id}`} position={position} reduceMotion={reduceMotion} /> : null}
      {showPoints ? <FloatingPointAward key={`points-${position.id}`} position={position} reduceMotion={reduceMotion} onFinished={finishFeedback} /> : null}
    </> : null}
    {/* Independent of the question: finish the toast without holding up play. */}
    {coatUnlocked ? <Animated.View accessible accessibilityLiveRegion="polite" accessibilityLabel={`New coat discovered: ${coatUnlocked.name}`} style={[styles.coatReward, coatUnlocked.anchor, { opacity: coatOpacity, transform: [{ translateY: coatTranslateY }] }]}>
      <Image source={coatUnlocked.imageSource} contentFit="contain" style={{ width: 48, height: 48, borderRadius: 8 }} transition={0} />
      <View style={styles.coatCopy}>
        <Text maxFontSizeMultiplier={1.2} style={styles.coatLabel}>NEW COAT DISCOVERED</Text>
        <Text maxFontSizeMultiplier={1.3} style={styles.coatName}>{coatUnlocked.name}</Text>
      </View>
    </Animated.View> : null}
  </View>;
});

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 40 },
  anchor: { position: 'absolute', alignItems: 'center' },
  burst: { position: 'absolute', top: 26, left: '50%' },
  particle: { position: 'absolute', width: 4, height: 4, borderRadius: 2, backgroundColor: DoggyDexTheme.colors.gold },
  reward: { alignItems: 'center', width: '100%' },
  starterBonus: { marginTop: 3, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 5, paddingVertical: 3, borderRadius: 8, backgroundColor: '#FFF2CF', borderWidth: 1, borderColor: '#E7C775' },
  starterBonusText: { flexShrink: 1, fontSize: 10, lineHeight: 13, fontWeight: '700', textAlign: 'center', color: '#8A5A00' },
  coatReward: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, backgroundColor: '#FFF1DF', borderWidth: 1, borderColor: '#F5BD83' },
  coatCopy: { flex: 1, minWidth: 0 },
  coatLabel: { color: '#A9581B', fontSize: 9, lineHeight: 13, letterSpacing: 0.8, fontWeight: '600' },
  coatName: { color: '#8B3D0B', fontSize: 14, lineHeight: 18, fontWeight: '700' },
});
