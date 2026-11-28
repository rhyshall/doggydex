import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTrainerProfile } from '@/hooks/use-trainer-profile';
import { useQuizSync } from '@/hooks/use-quiz-sync';
import { quizSync, startQuizSync } from '@/lib/quiz-sync-store';
import { confirmedQuizMessages } from '@/lib/quiz-sync-presentation';
import { HAPTIC, playSoundEffect, SFX, triggerHaptic } from '@/lib/audio-manager';
import { useTrainerPathFlow } from './trainer-path-provider';
import { ThemedText } from './themed-text';
import { TrainerRankCelebration } from './trainer-rank-celebration';

const LEVEL_UP_PUNS = [
  "You're pawsome!",
  "You're fur-tastic!",
  "You're on a roll-over!",
  "You're un-fur-gettable!",
  "You're a su-paw-star!",
  "You're paws-itively brilliant!",
];

// The same durable receipt inbox is consumed by the mascot in a quiz and by a
// small recovery toast on Home. Mounting a new question never resets this queue.
export function ConfirmedQuizFeedback({ uid, runId, enabled = true, anchored = false, suppressCoatNotifications = false, onDiscovery, allowDiscovery = true, onLevelUp, onStarterBonus, allowPresentation = true, onPresentationChange, onLevelUpComplete, onRankPresentationChange, onDiscoveryComplete }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const bubbleAnchor = useRef(null);
  const [bubbleOffset, setBubbleOffset] = useState({ x: 0, y: 0 });
  const sync = useQuizSync(uid);
  const flow = useTrainerPathFlow();
  const legendaryStarted = useRef(null);
  const [legendaryFinished, setLegendaryFinished] = useState(null);
  const [legendaryRetry, setLegendaryRetry] = useState(0);
  const receipt = sync.receipts.find(item => !item.presented && (!runId || item.operation.runId === runId));
  const [position, setPosition] = useState({ id: null, index: 0 });
  const [active, setActive] = useState(AppState.currentState !== 'background');
  const [reduceMotion, setReduceMotion] = useState(false);
  const ackTimer = useRef(null);
  const ackOwner = useRef(null);
  const progress = useRef(new Animated.Value(0)).current;
  const sparkle = useRef(new Animated.Value(0)).current;
  const discoveryStarted = useRef(null);
  const mounted = useRef(false);
  const levelCompletion = useRef(null);
  const levelCompletionHandler = useRef(onLevelUpComplete);
  levelCompletionHandler.current = onLevelUpComplete;
  const [completedLevelReceipt, setCompletedLevelReceipt] = useState(null);
  const [discoveryFinished, setDiscoveryFinished] = useState(null);
  const completionStarted = useRef(null);
  const completionHandler = useRef(onDiscoveryComplete);
  completionHandler.current = onDiscoveryComplete;
  const [completionChecked, setCompletionChecked] = useState(null);
  const starterStarted = useRef(null);
  const [starterFinished, setStarterFinished] = useState(null);
  const serializedMessages = JSON.stringify(receipt ? confirmedQuizMessages(receipt) : []);
  const messages = useMemo(() => {
    const all = JSON.parse(serializedMessages).filter(message => !suppressCoatNotifications || !message.coat);
    // One celebration for the final level; identical receipt refreshes keep
    // the same message objects, so Firebase updates cannot restart animations.
    return anchored ? [...all.filter(message => message.level).slice(-1), ...all.filter(message => message.rank)] : all;
  }, [serializedMessages, anchored, suppressCoatNotifications]);
  const receiptRef = useRef(receipt);
  receiptRef.current = receipt;
  const id = receipt?.operation.id;
  const [admittedId, setAdmittedId] = useState(null);
  const presentationReady = !anchored || admittedId === id;
  useEffect(() => {
    if (id && enabled && active && allowPresentation) setAdmittedId(id);
  }, [id, enabled, active, allowPresentation]);
  useEffect(() => {
    onPresentationChange?.(Boolean(id && enabled && active && presentationReady));
    return () => onPresentationChange?.(false);
  }, [id, enabled, active, presentationReady, onPresentationChange]);
  const awaitingStarter = anchored && receipt?.reward.starterBonusXP > 0 && starterFinished !== id;
  const hasDiscovery = Boolean(receipt && !receipt.reward.legendaryBreedIds?.length && (receipt.reward.isNewBreed || receipt.reward.didCompleteBreed || receipt.reward.newlyUnlockedCoats?.length));
  const awaitingDiscovery = anchored && hasDiscovery && discoveryFinished !== id;
  const awaitingLegendary = anchored && Boolean(receipt?.reward.legendaryBreedIds?.length)
    && !receipt.legendaryPresented && legendaryFinished !== id;
  const index = position.id === id ? position.index : 0;
  const message = messages[index];
  const rankVisible = Boolean(presentationReady && enabled && active && !awaitingDiscovery && !awaitingStarter && !awaitingLegendary && message?.rank);
  const playedRanks = useRef(new Set());
  useEffect(() => {
    onRankPresentationChange?.(rankVisible);
    if (rankVisible) {
      const key = `${id}:${index}`;
      if (!playedRanks.current.has(key)) {
        playedRanks.current.add(key);
        void playSoundEffect(SFX.RANK_UP);
        void triggerHaptic(HAPTIC.RANK_UNLOCK);
      }
    }
    return () => onRankPresentationChange?.(false);
  }, [rankVisible, id, index, onRankPresentationChange]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!presentationReady || !enabled || !active || !awaitingStarter || !onStarterBonus || starterStarted.current === id) return;
    starterStarted.current = id;
    onStarterBonus(receipt, () => {
      if (mounted.current && starterStarted.current === id) setStarterFinished(id);
    });
  }, [presentationReady, enabled, active, awaitingStarter, onStarterBonus, receipt, id]);
  useEffect(() => {
    if (!presentationReady || !enabled || !active || awaitingStarter || (!allowDiscovery && (receipt?.reward.isNewBreed || receipt?.reward.didCompleteBreed)) || !awaitingDiscovery || !onDiscovery || discoveryStarted.current === id) return;
    discoveryStarted.current = id;
    onDiscovery(receipt, () => {
      if (mounted.current && discoveryStarted.current === id) setDiscoveryFinished(id);
    });
  }, [presentationReady, enabled, active, allowDiscovery, awaitingStarter, awaitingDiscovery, onDiscovery, id, receipt]);
  useEffect(() => {
    if (!presentationReady || !enabled || !active || !allowDiscovery || awaitingStarter || awaitingDiscovery || !awaitingLegendary || legendaryStarted.current === id) return;
    legendaryStarted.current = id;
    // Keep the receipt pending while the provider owns the full-screen reveal.
    // Its modal temporarily disables this component, but must not cancel the handoff.
    void flow.celebrateLegendary(receipt.reward.legendaryBreedIds, uid, {
      [receipt.operation.answer?.breedId]: receipt.reward.newlyUnlockedCoats?.[0],
    }).then(async shown => {
      if (!shown) throw Error('Legendary presentation interrupted');
      await quizSync.acknowledgeLegendary(uid, id);
      if (mounted.current && legendaryStarted.current === id) setLegendaryFinished(id);
    }).catch(error => {
      console.warn('[QUIZ] Could not present legendary discovery', error);
      setTimeout(() => {
        if (mounted.current && legendaryStarted.current === id) {
          legendaryStarted.current = null;
          setLegendaryRetry(value => value + 1);
        }
      }, 1500);
    });
  }, [presentationReady, enabled, active, allowDiscovery, awaitingStarter, awaitingDiscovery, awaitingLegendary, flow, receipt, uid, id, legendaryRetry]);
  const awaitingCompletion = anchored && Boolean(onDiscoveryComplete)
    && Boolean(receipt?.reward.isNewBreed || receipt?.reward.didCompleteBreed)
    && completionChecked !== id;
  useEffect(() => {
    if (!presentationReady || !enabled || !active || !id || awaitingStarter || awaitingDiscovery || awaitingLegendary
      || !awaitingCompletion || completionStarted.current === id) return;
    completionStarted.current = id;
    Promise.resolve().then(() => completionHandler.current?.(receipt)).catch(error => {
      // Recovery and end-of-run reconciliation retry a failed/offline check.
      console.warn('[QUIZ] Collection completion check deferred', error);
    }).finally(() => {
      if (mounted.current && completionStarted.current === id) setCompletionChecked(id);
    });
  }, [presentationReady, enabled, active, id, awaitingStarter, awaitingDiscovery, awaitingLegendary, awaitingCompletion, receipt]);

  const acknowledge = useCallback(() => {
    if (!uid || !id) return;
    const save = () => {
      if (ackOwner.current !== id) return;
      void quizSync.acknowledge(uid, id).catch(() => { if (ackOwner.current === id) ackTimer.current = setTimeout(save, 1500); });
    };
    save();
  }, [uid, id]);
  useEffect(() => {
    ackOwner.current = id;
    return () => { ackOwner.current = null; clearTimeout(ackTimer.current); };
  }, [id]);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReduceMotion(value); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!presentationReady || !enabled || !active || !id || awaitingDiscovery || awaitingStarter || awaitingLegendary || awaitingCompletion) return undefined;
    if (!message) {
      if ((messages.some(item => item.level) || receiptRef.current?.reward.classCompleted) && levelCompletionHandler.current && completedLevelReceipt !== id) {
        if (levelCompletion.current !== id) {
          levelCompletion.current = id;
          Promise.resolve(levelCompletionHandler.current(receiptRef.current)).then(() => {
            if (mounted.current && levelCompletion.current === id) setCompletedLevelReceipt(id);
          }).catch(error => console.warn('[QUIZ] Could not present level unlocks', error));
        }
        return undefined;
      }
      acknowledge(); return undefined;
    }
    if (message.rank) return undefined;
    progress.setValue(0);
    sparkle.setValue(0);
    if (message.sound && SFX[message.sound]) playSoundEffect(SFX[message.sound]);
    if (message.level) { triggerHaptic(HAPTIC.SUCCESS); onLevelUp?.(); }
    const animation = Animated.sequence([
      Animated.timing(progress, { toValue: 1, duration: reduceMotion ? 0 : 300, easing: Easing.out(Easing.back(1.2)), useNativeDriver: true }),
      Animated.delay((reduceMotion ? 3000 : 2200) + (message.level ? 1000 : 0)),
      Animated.timing(progress, { toValue: 0, duration: reduceMotion ? 0 : 500, useNativeDriver: true }),
    ]);
    const glint = Animated.sequence([
      Animated.delay(300),
      Animated.timing(sparkle, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(sparkle, { toValue: 0, duration: 450, useNativeDriver: true }),
    ]);
    // A timer owns completion, rather than relying on a native callback.
    const timer = setTimeout(() => {
      if (index + 1 < messages.length) setPosition({ id, index: index + 1 });
      else setPosition({ id, index: messages.length });
    }, message.level ? 4000 : 3000);
    animation.start();
    if (message.level && !reduceMotion) glint.start();
    return () => { clearTimeout(timer); animation.stop(); glint.stop(); };
  }, [presentationReady, enabled, active, id, message, messages.length, index, progress, sparkle, acknowledge, reduceMotion, awaitingDiscovery, awaitingStarter, awaitingLegendary, awaitingCompletion, onLevelUp, completedLevelReceipt, messages]);
  if (!presentationReady || !enabled || !active || !message || awaitingDiscovery || awaitingStarter || awaitingLegendary) return null;
  if (message.rank) return <TrainerRankCelebration key={`${id}:${index}`} rank={message.rank} reduceMotion={reduceMotion}
    onContinue={() => setPosition({ id, index: index + 1 })} />;
  return <View ref={bubbleAnchor} collapsable={false} onLayout={() => {
    if (!anchored) return;
    bubbleAnchor.current?.measureInWindow((x, y, measuredWidth) => {
      setBubbleOffset(current => ({
        x: current.x + Math.max(insets.left + 12 - x, Math.min(0, width - insets.right - 12 - x - measuredWidth)),
        y: current.y + Math.max(0, insets.top + 8 - y),
      }));
    });
  }} pointerEvents="none" style={anchored ? [styles.anchor, { width: Math.min(260, width - insets.left - insets.right - 40), transform: [{ translateX: bubbleOffset.x }, { translateY: bubbleOffset.y }] }] : styles.recovery}>
    <Animated.View accessibilityLiveRegion="polite" style={[styles.bubble, { opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [reduceMotion ? 1 : 0.9, 1] }) }] }]}>
      {message.level ? <>
        <View style={styles.headingRow}><MaterialIcons name="auto-awesome" size={12} color="#BD7B1D" /><ThemedText style={styles.heading}>WOOF! LEVEL UP!</ThemedText><MaterialIcons name="auto-awesome" size={12} color="#BD7B1D" /></View>
        <Animated.View style={{ transform: [{ scale: sparkle.interpolate({ inputRange: [0, 1], outputRange: [1, reduceMotion ? 1 : 1.05] }) }] }}><ThemedText style={styles.level}>LEVEL <Animated.Text style={[styles.levelNumber, { color: sparkle.interpolate({ inputRange: [0, 1], outputRange: ['#C26516', '#EAB744'] }) }]}>{message.level}!</Animated.Text></ThemedText></Animated.View>
        <ThemedText style={styles.message}>{LEVEL_UP_PUNS[Math.max(0, message.level - 2) % LEVEL_UP_PUNS.length]}</ThemedText>
        {!reduceMotion ? <Animated.View pointerEvents="none" style={[styles.sparkles, { opacity: sparkle, transform: [{ scale: sparkle.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.1] }) }] }]}><MaterialIcons name="auto-awesome" size={20} color="#E2A32C" /></Animated.View> : null}
        {!reduceMotion ? <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -6, bottom: 18, opacity: sparkle, transform: [{ scale: sparkle.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.1] }) }] }}><MaterialIcons name="auto-awesome" size={14} color="#E2A32C" /></Animated.View> : null}
      </> : <ThemedText style={[styles.text, message.coat && styles.coatText]}>{message.text}</ThemedText>}
      {anchored ? <View style={styles.pointer} /> : null}
    </Animated.View>
  </View>;
}

export function QuizSyncRecovery() {
  const { user } = useTrainerProfile();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const flow = useTrainerPathFlow();
  const sync = useQuizSync(user?.uid);
  const [legendaryBusy, setLegendaryBusy] = useState(false);
  const canRecover = ['/', '/doggydex', '/profile'].includes(pathname);
  useEffect(() => startQuizSync(), []);
  useEffect(() => {
    if (!canRecover || flow.presenting || legendaryBusy) return;
    const receipt = sync.receipts.find(item => item.presented && item.reward.legendaryBreedIds?.length && !item.legendaryPresented);
    if (!receipt) return;
    setLegendaryBusy(true);
    void flow.celebrateLegendary(receipt.reward.legendaryBreedIds, user?.uid).then(shown => {
      if (shown) return quizSync.acknowledgeLegendary(user.uid, receipt.operation.id);
    }).catch(() => new Promise(resolve => setTimeout(resolve, 1500))).finally(() => { setLegendaryBusy(false); });
  }, [canRecover, flow, sync.receipts, user?.uid, legendaryBusy]);
  if (!canRecover || flow.presenting) return null;
  return <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 8, left: 20, right: 20, zIndex: 2000 }}>
    <ConfirmedQuizFeedback key={user?.uid} uid={user?.uid} suppressCoatNotifications={pathname === '/'} />
    {sync.pending.length > 0 || sync.error ? <Pressable accessibilityRole="button" onPress={() => quizSync.wake(user?.uid)} style={styles.status}>
      <ThemedText style={styles.statusText}>{!sync.ready ? 'Could not read saved quiz progress. Tap to retry.' : sync.error ? 'Progress saved on this device. Tap to retry sync.' : 'Syncing saved quiz progress...'}</ThemedText>
    </Pressable> : null}
  </View>;
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', left: -72, bottom: 76, zIndex: 1800, elevation: 12 },
  recovery: { alignSelf: 'center', maxWidth: 300 },
  bubble: { padding: 13, borderRadius: 20, borderWidth: 2, borderColor: '#E7B966', backgroundColor: '#FFF6E8', shadowColor: '#E5AB36', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 4 },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heading: { fontSize: 10, lineHeight: 13, fontWeight: '800', color: '#A66B1C' },
  level: { fontSize: 29, lineHeight: 38, fontWeight: '900', color: '#C26516' },
  levelNumber: { fontSize: 39, lineHeight: 45, fontWeight: '900', color: '#C26516' },
  message: { fontStyle: 'italic', fontSize: 11, lineHeight: 13, fontWeight: '600', color: '#795639' },
  sparkles: { position: 'absolute', top: -9, right: 2 },
  text: { color: '#663D26', fontSize: 12, lineHeight: 16, fontWeight: '800' },
  coatText: { fontSize: 13, lineHeight: 17 },
  pointer: { position: 'absolute', left: 100, bottom: -7, width: 11, height: 11, backgroundColor: '#FFF6E8', borderRightWidth: 2, borderBottomWidth: 2, borderColor: '#E7B966', transform: [{ rotate: '45deg' }] },
  status: { padding: 8, backgroundColor: '#FFF6E8', borderRadius: 12 },
  statusText: { color: '#72533C', fontSize: 11, textAlign: 'center' },
});
