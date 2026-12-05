import { Image } from 'expo-image';
import { PointAward, StreakBadge } from '@/components/streak-reward-content';
import { DoggyDexTheme } from '@/constants/theme';
import { getStreakBonusXP } from '@/lib/progression-rules';
import { memo, forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { playSoundEffect, triggerHaptic, SFX, HAPTIC } from '@/lib/audio-manager';
import { POINTS_DELAY, STREAK_CELEBRATION_DELAY, STREAK_REWARD_DURATION, COAT_REWARD_DURATION } from '@/lib/quiz-reward-presentation';

export { STREAK_REWARD_DURATION, COAT_REWARD_DURATION };
const REWARD_EXIT_DURATION = 220;
const REWARD_EXIT_RISE = 7;

// Keep the original flame streak badge and combined points award.
// Reward amounts still come from the existing progression calculation.
// A single native clock drives every phase, including the initial delay. Chained
// Animated.sequence/delay steps otherwise need JS to launch each native segment.
function rewardCurve(clock, delay, segments) {
  const inputRange = [0];
  const outputRange = [segments[0][1]];
  if (delay > 0) { inputRange.push(delay); outputRange.push(segments[0][1]); }
  for (let i = 1; i < segments.length; i += 1) {
    const [fromTime, fromValue] = segments[i - 1];
    const [toTime, toValue, easing] = segments[i];
    const samples = easing ? 16 : 1;
    for (let step = 1; step <= samples; step += 1) {
      const fraction = step / samples;
      inputRange.push(delay + fromTime + (toTime - fromTime) * fraction);
      outputRange.push(fromValue + (toValue - fromValue) * (easing ? easing(fraction) : fraction));
    }
  }
  return clock.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
}

function useRewardTimeline(position, reduceMotion, onFinished, exiting, streakBadge = false) {
  // Capture event settings once. Timer/score renders and preference changes must
  // not rewind an already visible reward to zero opacity.
  const timeline = useRef(null);
  if (!timeline.current) {
    const clock = new Animated.Value(0);
    const delay = Math.max(0, position.startedAt + (position.milestone ? STREAK_CELEBRATION_DELAY : POINTS_DELAY) - Date.now());
    const hold = position.bonusXP > 0 ? 600 : 0;
    const duration = streakBadge ? 1490 : 530 + hold;
    const out = Easing.out(Easing.cubic);
    const inOut = Easing.inOut(Easing.cubic);
    timeline.current = {
      clock, duration: delay + duration, reduceMotion,
      opacity: rewardCurve(clock, delay, streakBadge
        ? [[0, 0], [120, 1, inOut], [1270, 1], [1490, 0, inOut]]
        : [[0, 0], [70, 1, inOut], [310 + hold, 1], [530 + hold, 0, inOut]]),
      scale: rewardCurve(clock, delay, [[0, reduceMotion ? 1 : streakBadge ? 0.90 : 0.94],
        [120, reduceMotion ? 1 : streakBadge ? 1.10 : 1.06, out], [streakBadge ? 280 : 260, 1, inOut]]),
      translateY: rewardCurve(clock, delay, [[0, 0], [duration, reduceMotion ? 0 : -14, out]]),
      burst: rewardCurve(clock, delay, [[0, 0], [340, 1, out]]),
    };
  }
  const values = timeline.current;
  useEffect(() => {
    if (exiting) return undefined;
    const animation = Animated.timing(values.clock, {
      toValue: values.duration, duration: values.duration, easing: Easing.linear,
      useNativeDriver: true, isInteraction: false,
    });
    animation.start(({ finished }) => { if (finished) onFinished?.(position.id); });
    return () => animation.stop();
  }, [values, position.id, onFinished, exiting]);
  return values;
}

function FloatingPointAward({ position, reduceMotion, onFinished, exiting }) {
  const { opacity, translateY, scale } = useRewardTimeline(position, reduceMotion, onFinished, exiting);
  return <View style={[styles.anchor, { left: position.pointsLeft, top: position.pointsTop, width: position.pointsWidth }]}>
    <Animated.View style={[styles.reward, { opacity, transform: [{ translateY }, { scale }] }]}>
      <PointAward bonusXP={position.bonusXP} />
    </Animated.View>
  </View>;
}

function FloatingStreakBadge({ position, reduceMotion, onFinished, exiting }) {
  const { opacity, scale, burst, reduceMotion: eventReduceMotion } = useRewardTimeline(position, reduceMotion, onFinished, exiting, true);
  return <Animated.View style={[styles.anchor, { left: position.left, top: position.top, width: position.width, opacity, transform: [{ scale }] }]}>
    {!eventReduceMotion ? <View style={styles.burst}>{Array.from({ length: 4 }, (_, index) => {
      const angle = index * Math.PI / 2;
      return <Animated.View key={index} style={[styles.particle, { opacity: burst.interpolate({ inputRange: [0, .15, .65, 1], outputRange: [0, .85, .65, 0] }), transform: [
        { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [Math.cos(angle) * 18, Math.cos(angle) * 48] }) },
        { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [Math.sin(angle) * 10, Math.sin(angle) * 28 - 10] }) },
      ] }]} />;
    })}</View> : null}
    <StreakBadge streak={position.streak} width={position.width} majorMilestone={position.bonusXP > 0 && position.streak >= 10} withShadow={false} />
  </Animated.View>;
}

export const QuizXpReward = memo(forwardRef(function QuizXpReward({ questionKey, reduceMotion = false, showPoints = true, onActivityChange }, ref) {
  const host = useRef(null);
  const requestId = useRef(0);
  const feedbackCompletion = useRef(null);
  const lastCoatId = useRef(null);
  const coatAnchor = useRef(null);
  const [position, setPosition] = useState(null);
  const visiblePosition = useRef(null);
  const pendingPosition = useRef(null);
  const finishedParts = useRef(new Set());
  const exitAnimation = useRef(null);
  const [exiting, setExiting] = useState(false);
  const [coatUnlocked, setCoatUnlocked] = useState(false);
  const coatOpacity = useRef(new Animated.Value(0)).current;
  const coatTranslateY = useRef(new Animated.Value(0)).current;
  const finishPart = useCallback((id, part) => {
    if (visiblePosition.current?.id !== id || exitAnimation.current) return;
    finishedParts.current.add(part);
    if (finishedParts.current.has('points') && (!visiblePosition.current.milestone || finishedParts.current.has('streak'))) {
      // Child native Animated nodes can restore their default opacity as they
      // detach. Hide the event-owned parent first, just as replacement does,
      // so a finished badge/particle cannot flash during native view removal.
      visiblePosition.current.layerOpacity.setValue(0);
      visiblePosition.current = null;
      setPosition(current => current?.id === id ? null : current);
    }
  }, []);
  const finishFeedback = useCallback(id => {
    if (feedbackCompletion.current?.id === id) feedbackCompletion.current.resolve(true);
    finishPart(id, 'points');
  }, [finishPart]);
  const finishStreak = useCallback(id => finishPart(id, 'streak'), [finishPart]);
  const publishPosition = useCallback(next => {
    pendingPosition.current = next;
    if (!visiblePosition.current) {
      visiblePosition.current = next;
      setPosition(next);
      return;
    }
    if (exitAnimation.current) return;
    setExiting(true);
    const { layerOpacity, layerTranslateY } = visiblePosition.current;
    const animation = Animated.parallel([
      Animated.timing(layerOpacity, { toValue: 0, duration: REWARD_EXIT_DURATION, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
      Animated.timing(layerTranslateY, { toValue: reduceMotion || visiblePosition.current.milestone ? 0 : -REWARD_EXIT_RISE, duration: REWARD_EXIT_DURATION, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    exitAnimation.current = animation;
    animation.start(({ finished }) => {
      if (!finished || exitAnimation.current !== animation) return;
      exitAnimation.current = null;
      const next = pendingPosition.current?.id === requestId.current ? pendingPosition.current : null;
      visiblePosition.current = next;
      setPosition(next);
      setExiting(false);
    });
  }, [reduceMotion]);
  useLayoutEffect(() => {
    finishedParts.current.clear();
  }, [position]);

  useImperativeHandle(ref, () => ({
    show(card, { streak = 0, bonusXP = 0, starterBonusXP = 0, milestoneAnchor } = {}) {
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
          const place = (anchorX, anchorY, anchorWidth, anchorHeight) => {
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
              // Each reward owns its native opacity/transform nodes. Never
              // reset the outgoing layer while its native view is detaching.
              layerOpacity: new Animated.Value(1),
              layerTranslateY: new Animated.Value(0),
              cardLeft: cardX - hostX, cardTop: cardY - hostY, cardWidth: width,
              left: Math.max(12, Math.min((anchorWidth > 0 ? anchorX - hostX + anchorWidth / 2 : cardX - hostX + width / 2) - badgeWidth / 2, hostWidth - badgeWidth - 12)),
              top: anchorHeight > 0 ? Math.max(12, anchorY - hostY + (anchorHeight - 100) / 2) : Math.max(20, cardY - hostY - 120),
              width: badgeWidth,
              pointsWidth, pointsLeft, pointsTop,
            };
            publishPosition(nextPosition);
          };
          if (milestone && milestoneAnchor?.measureInWindow) milestoneAnchor.measureInWindow(place);
          else place();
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
  }), [publishPosition]);

  useEffect(() => {
    if (!position || !showPoints) {
      if (position) {
        const animation = exitAnimation.current;
        exitAnimation.current = null;
        animation?.stop();
        visiblePosition.current = null;
        pendingPosition.current = null;
        requestId.current += 1;
        feedbackCompletion.current?.resolve(false);
        setExiting(false);
        setPosition(null);
      }
      return;
    }
    // Native completion callbacks own removal; a wall-clock timer can cut off
    // the last fade frames when measurement/rendering takes longer than usual.
  }, [position, showPoints]);

  const activityCallback = useRef(onActivityChange);
  activityCallback.current = onActivityChange;
  const active = Boolean(position) && showPoints;
  useEffect(() => { activityCallback.current?.(active); }, [active]);
  useEffect(() => () => activityCallback.current?.(false), []);

  useEffect(() => () => {
    requestId.current += 1;
    const animation = exitAnimation.current;
    exitAnimation.current = null;
    animation?.stop();
    feedbackCompletion.current?.resolve(false);
  }, []);
  useLayoutEffect(() => {
    requestId.current += 1;
    feedbackCompletion.current?.resolve(false);
    const animation = exitAnimation.current;
    exitAnimation.current = null;
    animation?.stop();
    pendingPosition.current = null;
    visiblePosition.current = null;
    setExiting(false);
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
      if (position.id !== requestId.current) return;
      playSoundEffect(SFX.STREAK);
      triggerHaptic(position.streak >= 10 ? HAPTIC.HEAVY : HAPTIC.MEDIUM);
    }, Math.max(0, position.startedAt + STREAK_CELEBRATION_DELAY - Date.now()));
    return () => clearTimeout(timer);
  }, [position, showPoints]);

  return <View ref={host} collapsable={false} pointerEvents="none" style={styles.overlay}>
    {position ? <Animated.View key={position.id} pointerEvents="none" style={[StyleSheet.absoluteFillObject, { opacity: position.layerOpacity, transform: [{ translateY: position.layerTranslateY }] }]}>
      {showPoints && position.milestone ? <FloatingStreakBadge key={`streak-${position.id}`} position={position} reduceMotion={reduceMotion} exiting={exiting} onFinished={finishStreak} /> : null}
      {showPoints ? <FloatingPointAward key={`points-${position.id}`} position={position} reduceMotion={reduceMotion} exiting={exiting} onFinished={finishFeedback} /> : null}
    </Animated.View> : null}
    {/* Independent of the question: finish the toast without holding up play. */}
    {coatUnlocked ? <Animated.View accessible accessibilityLiveRegion="polite" accessibilityLabel={`New coat discovered: ${coatUnlocked.name}`} style={[styles.coatReward, coatUnlocked.anchor, { opacity: coatOpacity, transform: [{ translateY: coatTranslateY }] }]}>
      <Image source={coatUnlocked.imageSource} contentFit="contain" style={{ width: 48, height: 48, borderRadius: 8 }} transition={0} />
      <View style={styles.coatCopy}>
        <Text maxFontSizeMultiplier={1.2} style={styles.coatLabel}>NEW COAT DISCOVERED</Text>
        <Text maxFontSizeMultiplier={1.3} style={styles.coatName}>{coatUnlocked.name}</Text>
      </View>
    </Animated.View> : null}
  </View>;
}));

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
