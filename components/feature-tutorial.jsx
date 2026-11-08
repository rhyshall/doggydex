import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase-services';
import { DoggyDexTheme } from '@/constants/theme';
import { ThemedText } from './themed-text';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

export function useFeatureTour({ uid, enabled, feature }) {
  const [step, setStep] = useState(0), [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(null);
  const lock = useRef(false);
  useEffect(() => { setStep(0); setDone(false); setError(null); }, [uid, feature]);
  const finish = useCallback(async () => {
    if (lock.current || !uid || auth.currentUser?.uid !== uid) return;
    lock.current = true; setBusy(true); setError(null);
    try {
      await setDoc(doc(db, 'users', uid), { [`${feature}TutorialCompleted`]: true }, { merge: true });
      if (auth.currentUser?.uid === uid) setDone(true);
    } catch { setError('Could not save. Please try again.'); }
    finally { lock.current = false; setBusy(false); }
  }, [uid, feature]);
  return { active: Boolean(enabled && uid && !done), step, busy, error, finish,
    next: () => { if (!lock.current) setStep(value => value === step ? Math.min(value + 1, 3) : value); } };
}

function PlayHalo({ rect }) {
  const reduced = useReducedMotion();
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    glow.setValue(0);
    if (reduced !== false) return undefined;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(glow, { toValue: 1, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
      Animated.timing(glow, { toValue: 0, duration: 1700, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [glow, reduced]);
  return <Animated.View testID="tutorial-play-halo" pointerEvents="none" style={[styles.playHalo, {
    top: rect.y - 7, left: rect.x - 7, width: rect.w + 14, height: rect.h + 14,
    opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [.45, .8] }),
    transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }) }],
  }]} />;
}

// This component only mounts after the target has been measured. Its animation
// must not run in FeatureTutorial while the native content view is still absent.
function TutorialEntrance({ quiz, children }) {
  const reduced = useReducedMotion();
  const entrance = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!quiz || reduced !== false) { entrance.setValue(1); return undefined; }
    entrance.setValue(0);
    const animation = Animated.timing(entrance, { toValue: 1, duration: 180, useNativeDriver: true, isInteraction: false });
    animation.start();
    return () => animation.stop();
  }, [entrance, quiz, reduced]);
  // Instructions are readable even if a native animation is interrupted.
  // Animate position only; never hide text inside an already-visible surface.
  return <Animated.View testID="tutorial-instructions" style={{ gap: quiz ? 10 : 6, transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }] }}>{children}</Animated.View>;
}

// Lives in the same native view as its targets so the spotlight can remain interactive.
export function FeatureTutorial({ tour, steps, ready = true, scrollRef, scrollOffset, quiz = false }) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { width, height } = useWindowDimensions();
  const root = useRef(null), latest = useRef(null);
  const [rect, setRect] = useState(null), [tipHeight, setTipHeight] = useState(180);
  const step = steps?.[tour.step];
  const eligible = Boolean(focused && tour.active && ready && step?.title?.trim() && step?.body?.trim() && step?.target);
  latest.current = { step, scrollOffset, eligible, stepIndex: tour.step };
  useEffect(() => {
    if (!eligible) { setRect(null); return undefined; }
    setRect(null);
    latest.current.step?.prepare?.();
    let cancelled = false;
    let attempts = 0;
    const measure = () => {
      if (cancelled || !latest.current.eligible) return;
      const target = latest.current.step?.target?.current;
      if (!target?.measureInWindow) { setRect(null); return; }
      const stepIndex = latest.current.stepIndex;
      root.current?.measureInWindow((ox, oy) => target.measureInWindow((x, y, w, h) => {
        if (cancelled || !latest.current.eligible || latest.current.stepIndex !== stepIndex || latest.current.step?.target?.current !== target) return;
        if (![ox, oy, x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) { setRect(null); return; }
        const top = y - oy;
        if (!latest.current.step?.completionPrompt && scrollRef?.current && attempts++ < 2 && (top < insets.top + 12 || top + Math.min(h, 160) > height - 210)) {
          setRect(null);
          scrollRef.current.scrollTo({ y: Math.max(0, (latest.current.scrollOffset?.current || 0) + top - insets.top - 24), animated: false });
          return;
        }
        const commitMeasurement = (frameX = x - 4, frameY = y - 4, frameWidth = w + 8) => {
        if (cancelled || !latest.current.eligible || latest.current.stepIndex !== stepIndex || latest.current.step?.target?.current !== target) return;
        if (![frameX, frameY, frameWidth].every(Number.isFinite) || frameWidth <= 0) { setRect(null); return; }
        const left = Math.max(6, frameX - ox), topEdge = Math.max(insets.top + 4, frameY - oy);
        const right = Math.min(width - 6, frameX - ox + frameWidth);
        const bottomEdge = Math.min(height - insets.bottom - 4, top + h + (latest.current.step?.frame ? 12 : 4));
        if (right <= left || bottomEdge <= topEdge) { setRect(null); return; }
        const next = { x: left, y: topEdge, w: right - left, h: bottomEdge - topEdge, target, stepIndex, viewportWidth: width, viewportHeight: height };
        if (next.h <= 0) { setRect(null); return; }
        setRect(previous => previous && previous.target === target && previous.stepIndex === stepIndex && previous.viewportWidth === width && previous.viewportHeight === height && ['x', 'y', 'w', 'h'].every(key => Math.abs(previous[key] - next[key]) < .5) ? previous : next);
        };
        const frame = latest.current.step?.frame?.current;
        if (latest.current.step?.frame) {
          if (!frame?.measureInWindow) { setRect(null); return; }
          frame.measureInWindow((fx, fy, fw) => {
            if (latest.current.step?.frame?.current === frame) commitMeasurement(fx, fy, fw);
          });
        } else commitMeasurement();
      }));
    };
    const timer = setInterval(measure, 120);
    measure();
    return () => { cancelled = true; clearInterval(timer); };
  }, [eligible, tour.step, width, height, insets.top, insets.bottom, scrollRef]);
  if (!eligible) return null;
  // This invisible measuring host has no backdrop, elevation, or touch surface.
  // The actual overlay is mounted only for this step's current visible target.
  const measured = rect && rect.stepIndex === tour.step && rect.target === step.target.current && rect.viewportWidth === width && rect.viewportHeight === height;
  const measurementHost = <View key="measure" ref={root} collapsable={false} pointerEvents="none" accessible={false} style={StyleSheet.absoluteFillObject} />;
  if (!measured) return measurementHost;
  const completion = step.completionPrompt === true;
  const bubbleWidth = Math.min(quiz ? 360 : 310, width - 24);
  const bubbleLeft = Math.max(12, Math.min(rect.x + rect.w - bubbleWidth, width - bubbleWidth - 12));
  const bottom = rect ? rect.y + rect.h : 0;
  const below = Math.max(0, height - insets.bottom - bottom - 18);
  const above = Math.max(0, rect.y - insets.top - 18);
  const placeBelow = step.placement === 'below' && below >= 80 || below >= tipHeight || below >= above;
  const tipSpace = placeBelow ? below : above;
  const tipTop = placeBelow ? bottom + 10 : rect.y - Math.min(tipHeight, tipSpace) - 10;
  const radius = Math.min(step.highlightRadius || 0, rect.w / 2, rect.h / 2);
  // A rounded hole in the dim layer, not a border over a rectangular hole.
  const right = rect.x + rect.w;
  const roundedHole = `M ${rect.x + radius} ${rect.y} H ${right - radius} Q ${right} ${rect.y} ${right} ${rect.y + radius} V ${bottom - radius} Q ${right} ${bottom} ${right - radius} ${bottom} H ${rect.x + radius} Q ${rect.x} ${bottom} ${rect.x} ${bottom - radius} V ${rect.y + radius} Q ${rect.x} ${rect.y} ${rect.x + radius} ${rect.y} Z`;
  return <>{measurementHost}<View testID="feature-tutorial-overlay" pointerEvents="box-none" style={styles.overlay}>
    <>
      {radius > 0 ? <Svg pointerEvents="none" accessible={false} width={width} height={height} style={StyleSheet.absoluteFillObject}><Path fill="#24170F77" fillRule="evenodd" d={`M 0 0 H ${width} V ${height} H 0 Z ${roundedHole}`} /></Svg> : null}
      <View style={[styles.shade, completion && styles.completionShade, radius > 0 && { backgroundColor: 'transparent' }, { top: 0, left: 0, right: 0, height: rect.y }]} />
      <View style={[styles.shade, completion && styles.completionShade, radius > 0 && { backgroundColor: 'transparent' }, { top: bottom, left: 0, right: 0, bottom: 0 }]} />
      <View style={[styles.shade, completion && styles.completionShade, radius > 0 && { backgroundColor: 'transparent' }, { top: rect.y, left: 0, width: rect.x, height: rect.h }]} />
      <View style={[styles.shade, completion && styles.completionShade, radius > 0 && { backgroundColor: 'transparent' }, { top: rect.y, left: rect.x + rect.w, right: 0, height: rect.h }]} />
      <View testID="tutorial-spotlight" pointerEvents={quiz || step.interactive ? 'none' : 'auto'} style={[styles.spotlight, quiz && { borderWidth: 0 }, { top: rect.y, left: rect.x, width: rect.w, height: rect.h }]} />
    </>
    {completion ? <PlayHalo rect={rect} /> : null}
    {completion ? <View pointerEvents="none" style={[styles.bubblePointer, { left: Math.max(bubbleLeft + 18, Math.min(rect.x + rect.w / 2 - 7, bubbleLeft + bubbleWidth - 25)), top: placeBelow ? tipTop - 6 : tipTop + Math.min(tipHeight, tipSpace) - 8 }]} /> : null}
    <ScrollView key={tour.step} testID="feature-tutorial-tooltip" style={[styles.tip, { top: tipTop, left: 12, right: 12, height: Math.min(tipHeight, tipSpace), maxHeight: tipSpace }, (completion || quiz) && { left: bubbleLeft, right: undefined, width: bubbleWidth, backgroundColor: '#FFF4DF' }]} contentContainerStyle={styles.tipContent} onContentSizeChange={(_, contentHeight) => { if (contentHeight > 0) setTipHeight(contentHeight); }}>
      <TutorialEntrance quiz={quiz}>
      {quiz ? <View style={styles.quizHeader}>
        <View accessible accessibilityLabel={`Tutorial step ${tour.step + 1} of ${steps.length}`} style={styles.paws}>
          {step.icons ? step.icons.map(name => <MaterialIcons key={name} name={name} size={23} color="#B66A27" accessible={false} />) : steps.map((_, index) => <MaterialIcons key={index} name="pets" size={17} color={index <= tour.step ? '#B66A27' : '#D9C9B5'} accessible={false} />)}
        </View>
        {tour.step === 0 ? <Pressable accessibilityRole="button" disabled={tour.busy} onPress={tour.finish} style={styles.skip}><ThemedText style={styles.skipText}>Skip tutorial</ThemedText></Pressable> : null}
      </View> : null}
      {!completion ? <ThemedText accessibilityRole="header" style={[styles.title, quiz && styles.quizTitle]}>{step.title}</ThemedText> : null}
      <ThemedText accessibilityLiveRegion={completion ? "polite" : undefined} style={[styles.copy, completion && styles.completionCopy, quiz && styles.quizCopy]}>{step.body}</ThemedText>
      {tour.error ? <ThemedText accessibilityLiveRegion="polite" style={styles.copy}>{tour.error}</ThemedText> : null}
      {!completion && !quiz ? <View style={styles.actions}>
        {tour.step === 0 ? <Pressable accessibilityRole="button" disabled={tour.busy} onPress={tour.finish} style={styles.action}><ThemedText>Skip</ThemedText></Pressable> : null}
        <ThemedText style={styles.count}>{tour.step + 1} / {steps.length}</ThemedText>
        <Pressable accessibilityRole="button" disabled={tour.busy || step.interactive} onPress={tour.step === steps.length - 1 ? tour.finish : tour.next} style={[styles.action, styles.next, step.interactive && { opacity: .6 }]}>
          <ThemedText style={styles.nextText}>{tour.busy ? 'Saving…' : step.interactive ? 'Tap a photo' : tour.step === steps.length - 1 ? 'Let’s go' : 'Next'}</ThemedText>
        </Pressable>
      </View> : null}
      {quiz && !step.interactive ? <Pressable accessibilityRole="button" disabled={tour.busy} onPress={tour.step === steps.length - 1 ? tour.finish : tour.next} style={[styles.action, styles.next, { alignSelf: 'flex-end', paddingHorizontal: 18 }, tour.step === steps.length - 1 && { alignSelf: 'stretch', alignItems: 'center', minHeight: 48 }]}>
        <ThemedText style={styles.nextText}>{tour.busy ? 'Saving…' : tour.step === steps.length - 1 ? 'Let’s go' : 'Next'}</ThemedText>
      </Pressable> : null}
      </TutorialEntrance>
    </ScrollView>
  </View></>;
}
const styles = StyleSheet.create({
  quizHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  paws: { flexDirection: 'row', gap: 7 },
  skip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  skipText: { fontSize: 14, lineHeight: 20, color: '#846D5C' },
  quizTitle: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  quizCopy: { fontSize: 16, lineHeight: 23, color: '#705644' },
  completionShade: { backgroundColor: '#24170F55' },
  completionCopy: { color: '#543B2E', fontSize: 15, lineHeight: 22, fontWeight: '500' },
  bubblePointer: { position: 'absolute', width: 14, height: 14, backgroundColor: '#FFF4DF', transform: [{ rotate: '45deg' }] },
  playHalo: { position: 'absolute', borderRadius: 24, borderWidth: 7, borderColor: '#F3A044', backgroundColor: 'transparent', shadowColor: '#F28B30', shadowOpacity: .8, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } },
  overlay: { ...StyleSheet.absoluteFillObject, zIndex: 20000, elevation: 30 },
  shade: { position: 'absolute', backgroundColor: '#24170F77' },
  spotlight: { position: 'absolute', borderWidth: 2, borderColor: DoggyDexTheme.colors.primary, borderRadius: 16 },
  tip: { position: 'absolute', borderRadius: 18, backgroundColor: DoggyDexTheme.colors.card, ...DoggyDexTheme.shadow },
  tipContent: { padding: 14, gap: 6 },
  title: { color: DoggyDexTheme.colors.text, fontWeight: '800', fontSize: 17, lineHeight: 23 },
  copy: { color: DoggyDexTheme.colors.textSecondary, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  action: { padding: 10, minHeight: 44, justifyContent: 'center' },
  next: { backgroundColor: DoggyDexTheme.colors.primary, borderRadius: 10 },
  nextText: { color: '#FFFFFF', fontWeight: '700' },
  count: { color: DoggyDexTheme.colors.textMuted, fontSize: 12 },
});
