import { NOT_HERE_ID, withExploration, isCorrectExplorationAnswer } from '@/lib/quiz-exploration';
import { NotHereIntroduction } from '@/components/not-here-introduction';
import { EyeOff } from '@/components/eye-off-icon';
import { useInterstitialTransition } from '@/hooks/use-interstitial-transition';
import { useConfirmBeforeQuitting } from '@/hooks/use-breed-phonetics';
import { MusicToggle } from '@/components/music-toggle';
import { useQuizSync } from '@/hooks/use-quiz-sync';
import { quizSync } from '@/lib/quiz-sync-store';
import { confirmedQuizEvents } from '@/lib/quiz-sync-presentation';
import { quizPersonalBest } from '@/lib/quiz-personal-best';
import { ConfirmedQuizFeedback } from '@/components/quiz-sync-feedback';
import { CoatDiscoveryNotification } from '@/components/coat-discovery-notification';
import { QuizBreedPrompt } from '@/components/quiz-breed-prompt';
import { loadQuizPlayerData } from '@/lib/quiz-player-data';
import { mapQuizCatalog, scheduleQuizPreparation } from '@/lib/quiz-scheduling';
import { prepareQuizCatalog } from '@/lib/catalog-snapshots';
import { FeatureTutorial, useFeatureTour } from '@/components/feature-tutorial';
import { useTrainerPathFlow } from '@/components/trainer-path-provider';
import { eligibleTier } from '@/lib/trainer-path-rules';
import { startTrainerQuiz, clearTrainerQuiz, currentTrainerQuiz } from '@/lib/trainer-path-store';
import { RunDiscoveryCard, RunDiscoveryTotals, RunDiscoveriesModal } from '@/components/run-discoveries';
import { QuizMascot } from '@/components/quiz-mascot';
import { useTrainerProfile } from '@/hooks/use-trainer-profile';
import { needsFirstDiscovery, isQuizBreedEligible } from '@/lib/first-discovery-rules';
import { getIndividuallyEligibleBreedIds } from '@/lib/personalized-progression';
import { CelebrationConfetti as RankConfetti } from '@/components/celebration-confetti';
import { TierUnlockCelebration } from '@/components/tier-unlock-celebration';
import { useTierUnlockCelebrations } from '@/hooks/use-tier-unlock-celebrations';
import { ThemedText } from '@/components/themed-text';
import { QuizXpReward } from '@/components/quiz-xp-reward';
import { loadQuizQuestionImages } from '@/lib/quiz-question-images';
import { createQuizImageLoader } from '@/lib/quiz-image-loader';
import { reconciledQuizTier, confirmedQuizUnlockLevel } from '@/lib/quiz-tier-check';
import { QuizCoachmarkBackdrop } from '@/components/quiz-coachmark-backdrop';
import { GuidedTutorialComplete, QuizTutorialHint, getQuizTutorialTip, onboardingStyles } from '@/components/player-onboarding';
import { useUserOnboarding } from '@/hooks/use-user-onboarding';
import { useQuizTutorial } from '@/hooks/use-quiz-tutorial';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { completeFirstQuizOnboarding, markFirstQuizStarted, saveGuidedTutorialProgress } from '@/lib/user-store';
import { shouldOfferGuidedTutorial } from '@/lib/onboarding-rules';
import { getGuidedAnswerResult, getGuidedQuestionMessage, getGuidedResultMessage } from '@/lib/guided-quiz-rules';
import { ThemedView } from '@/components/themed-view';
import { SplashTransition } from '@/components/splash-transition';
import { SmoothHeight } from '@/components/smooth-height';
import { TrainerRankImage } from '@/components/trainer-rank-image';
import { LifePawIcon } from '@/components/game-icon';
import { DOGGYDEX_CORAL_RED, DoggyDexTheme } from '@/constants/theme';
import { auth, db } from '@/lib/firebase-services';
import { requiresEmailVerification } from '@/lib/email-verification';
import { getLocalDecoyAssets, getLocalImgAsset } from '@/lib/local-image-assets';
import { getLevelProgress } from '@/lib/progression-store';
import { getBreedProgressRank, getStreakBonusXP, getStarterBonusXP } from '@/lib/progression-rules';
import { reconcileEndgameMilestones } from '@/lib/endgame-store';
import { preloadCorrectSound, preloadStreakSound, preloadNotHereSound, HAPTIC, playSoundEffect, SFX, startQuizMusic, stopQuizMusic, finishQuizMusic, triggerHaptic } from '@/lib/audio-manager';
// import { loadUserProgress, saveUserProgress } from '@/lib/progress-store';
import { indexVariantsByBreed } from '@/lib/storage-coat-variants';
import { quizStyles } from '@/styles/quizStyles';
import { MaterialIcons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';

import { onAuthStateChanged } from 'firebase/auth';
import { doc, collection as firestoreCollection, getDoc, setDoc } from 'firebase/firestore';
import { createQuizAnswerSequence } from '@/lib/quiz-answer-sequence';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, Dimensions, PixelRatio, ScrollView, Platform, Pressable, Animated as RNAnimated, Easing as RNEasing, View, useWindowDimensions } from 'react-native';
import Animated, { Easing as ReanimatedEasing, runOnJS, cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

const LOCAL_DECOY_VARIANTS = getLocalDecoyAssets().map(({ filename, asset }) => ({
  id: `decoy__${filename}`,
  breed: '',
  breedId: null,
  coat: '',
  imgFilename: filename,
  uri: asset,
  images: [asset],
  isDecoy: true,
}));
const DECOY_BREED_KEY = '__quiz_decoys__';

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const MIN_BREEDS_PER_QUESTION = 4;
const QUESTION_TRANSITION_DISTANCE = 6;
const QUESTION_TRANSITION_DURATION = 180;
const QUESTION_TRANSITION_EASING = ReanimatedEasing.inOut(ReanimatedEasing.cubic);
function weightedPick(items, weightFn) {
  if (!items.length) return null;
  const weights = items.map((item) => Math.max(0, weightFn(item)));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);

  if (totalWeight <= 0) {
    return items[Math.floor(Math.random() * items.length)];
  }

  let roll = Math.random() * totalWeight;
  for (let index = 0; index < items.length; index += 1) {
    roll -= weights[index];
    if (roll <= 0) {
      return items[index];
    }
  }

  return items[items.length - 1];
}

function pickImageUri(variant, previousUri) {
  const imagePool = Array.isArray(variant.images) && variant.images.length
    ? variant.images
    : [variant.uri];

  if (imagePool.length <= 1) {
    return imagePool[0];
  }

  const filteredPool = imagePool.filter((uri) => uri !== previousUri);
  const finalPool = filteredPool.length ? filteredPool : imagePool;
  return finalPool[Math.floor(Math.random() * finalPool.length)];
}

function toTitleCaseFromId(value) {
  return String(value || '')
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

const loadDecodedQuizImage = createQuizImageLoader((source, options) => Image.loadAsync(source, options));
function preloadQuizImageSource(source) {
  // Decode for a two-column card, not the original camera resolution.
  const edge = Math.min(1024, Math.max(512, Math.ceil(Dimensions.get('window').width * PixelRatio.get() / 2)));
  return loadDecodedQuizImage(source, { maxWidth: edge, maxHeight: edge });
}

async function preloadQuestionImages(question) {
  return loadQuizQuestionImages(question, preloadQuizImageSource);
}

function getQuizImageSource(choice) {
  const source = choice?.preloadedSource || choice?.uri;
  return typeof source === 'string' ? { uri: source } : source;
}

function getQuizImageSourceForAttempt(choice, attempt = 0) {
  if (attempt <= 0) return getQuizImageSource(choice);
  const imagePool = Array.isArray(choice?.images) && choice.images.length
    ? choice.images
    : [choice?.uri].filter(Boolean);
  const source = imagePool[attempt % imagePool.length] || choice?.uri;
  return typeof source === 'string' ? { uri: source } : source;
}

// Countdown/profile updates must not resubmit four native image views.
const QuizAnswerImage = memo(function QuizAnswerImage({ choice, attempt, wrong, onError }) {
  const source = useMemo(() => getQuizImageSourceForAttempt(choice, attempt), [choice, attempt]);
  const handleError = useCallback(event => onError(choice, attempt, event), [choice, attempt, onError]);
  return <Image transition={0} source={source} style={quizStyles.image} contentFit="cover" blurRadius={wrong ? 7 : 0} onError={handleError} />;
});

function QuestionPhotoRetry({ onRetry }) {
  if (!onRetry) return null;
  return <Pressable accessibilityRole="button" accessibilityLabel="Retry loading next question photos" onPress={onRetry} style={{ padding: 12, borderRadius: 12, backgroundColor: DoggyDexTheme.colors.card }}>
    <ThemedText style={{ color: DoggyDexTheme.colors.textSecondary, textAlign: 'center' }}>Could not load the next photos. Tap to retry.</ThemedText>
  </Pressable>;
}

function formatCoatLabel(value) {
  const label = String(value || '').trim();
  if (!label) return 'New coat';
  return label.replace(/\s+coat$/i, '');
}

function getUnlockRewardType(reward) {
  if (reward?.rewardKind === 'rank') return 'rank';
  if (['coat', 'breed', 'combined', 'complete'].includes(reward?.rewardKind)) {
    return reward.rewardKind;
  }

  if (reward?.didCompleteBreed) return 'complete';
  if (reward?.isNewBreed && reward?.newlyUnlockedCoats?.length) return 'combined';
  if (reward?.isNewBreed) return 'breed';
  return Array.isArray(reward?.newlyUnlockedCoats) && reward.newlyUnlockedCoats.length > 0
    ? 'coat'
    : null;
}

const COMPLETE_BURST_PARTICLES = Array.from({ length: 16 }, (_, index) => {
  const angle = (index / 16) * Math.PI * 2;
  const distance = 72 + (index % 3) * 14;
  return {
    x: Math.cos(angle) * distance,
    y: Math.sin(angle) * distance,
    isPaw: index % 3 === 0,
    size: 10 + (index % 3) * 2,
  };
});

function BreedCompleteImpact({ discoveredCoatCount, totalCoatCount }) {
  const completedCount = Math.max(1, Number(discoveredCoatCount) || Number(totalCoatCount) || 1);
  const totalCount = Math.max(completedCount, Number(totalCoatCount) || completedCount);
  const previousCount = Math.max(0, completedCount - 1);
  const [counterStage, setCounterStage] = useState('previous');
  const stampScale = useRef(new RNAnimated.Value(0.15)).current;
  const stampOpacity = useRef(new RNAnimated.Value(0)).current;
  const stampRotation = useRef(new RNAnimated.Value(-12)).current;
  const ringPulse = useRef(new RNAnimated.Value(0)).current;
  const counterScale = useRef(new RNAnimated.Value(1)).current;
  const particleAnimations = useRef(COMPLETE_BURST_PARTICLES.map(() => new RNAnimated.Value(0))).current;

  useEffect(() => {
    const timers = [];
    timers.push(setTimeout(() => {
      setCounterStage('transition');
      counterScale.setValue(0.9);
      RNAnimated.spring(counterScale, { toValue: 1, friction: 6, tension: 150, useNativeDriver: true }).start();
    }, 430));

    timers.push(setTimeout(() => {
      setCounterStage('complete');
      stampOpacity.setValue(1);
      RNAnimated.parallel([
        RNAnimated.spring(stampScale, { toValue: 1, friction: 4.2, tension: 190, useNativeDriver: true }),
        RNAnimated.spring(stampRotation, { toValue: -4, friction: 5, tension: 155, useNativeDriver: true }),
        RNAnimated.sequence([
          RNAnimated.timing(ringPulse, { toValue: 1, duration: 220, useNativeDriver: true }),
          RNAnimated.timing(ringPulse, { toValue: 0, duration: 520, useNativeDriver: true }),
        ]),
        RNAnimated.parallel(particleAnimations.map((value) => RNAnimated.timing(value, {
          toValue: 1,
          duration: 720,
          easing: RNEasing.out(RNEasing.cubic),
          useNativeDriver: true,
        }))),
      ]).start();
      triggerHaptic(HAPTIC.MEDIUM);
    }, 920));

    return () => timers.forEach((timerId) => clearTimeout(timerId));
  }, [counterScale, particleAnimations, ringPulse, stampOpacity, stampRotation, stampScale]);

  const counterText = counterStage === 'previous'
    ? `${previousCount} / ${totalCount}`
    : counterStage === 'transition'
      ? `${previousCount} / ${totalCount}  →  ${completedCount} / ${totalCount} ✓`
      : `${completedCount} / ${totalCount} ✓`;

  return (
    <View pointerEvents="none" style={quizStyles.breedCompleteImpactWrap}>
      <RNAnimated.View
        style={[
          quizStyles.breedCompleteRingPulse,
          {
            opacity: ringPulse,
            transform: [{ scale: ringPulse.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1.22] }) }],
          },
        ]}
      />
      <RNAnimated.View style={{ transform: [{ scale: counterScale }] }}>
        <ThemedText style={quizStyles.breedCompleteAnimatedProgress}>{counterText}</ThemedText>
      </RNAnimated.View>
      <View style={quizStyles.breedCompleteParticleLayer}>
        {COMPLETE_BURST_PARTICLES.map((particle, index) => {
          const progress = particleAnimations[index];
          return particle.isPaw ? (
            <RNAnimated.View
              key={`complete-paw-${index}`}
              style={{
                position: 'absolute',
                opacity: progress.interpolate({ inputRange: [0, 0.12, 0.72, 1], outputRange: [0, 1, 1, 0] }),
                transform: [
                  { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, particle.x] }) },
                  { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, particle.y] }) },
                  { scale: progress.interpolate({ inputRange: [0, 0.18, 1], outputRange: [0.3, 1, 0.75] }) },
                ],
              }}
            >
              <MaterialIcons name="pets" size={particle.size} color="#D39B2A" />
            </RNAnimated.View>
          ) : (
            <RNAnimated.View
              key={`complete-spark-${index}`}
              style={[
                quizStyles.breedCompleteGoldParticle,
                {
                  opacity: progress.interpolate({ inputRange: [0, 0.12, 0.72, 1], outputRange: [0, 1, 1, 0] }),
                  transform: [
                    { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, particle.x] }) },
                    { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, particle.y] }) },
                    { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '210deg'] }) },
                  ],
                },
              ]}
            />
          );
        })}
      </View>
      <RNAnimated.View
        style={[
          quizStyles.breedCompleteStamp,
          {
            opacity: stampOpacity,
            transform: [
              { scale: stampScale },
              { rotate: stampRotation.interpolate({ inputRange: [-12, -4], outputRange: ['-12deg', '-4deg'] }) },
            ],
          },
        ]}
      >
        <MaterialIcons name="pets" size={25} color="#9A6813" />
        <ThemedText style={quizStyles.breedCompleteStampText}>COMPLETE</ThemedText>
      </RNAnimated.View>
    </View>
  );
}

function DiscoverySparkle({ reduceMotion }) {
  const glow = useRef(new RNAnimated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    const animation = RNAnimated.sequence([
      RNAnimated.timing(glow, { toValue: 1, duration: 240, useNativeDriver: true }),
      RNAnimated.timing(glow, { toValue: 0, duration: 650, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [glow, reduceMotion]);
  return <RNAnimated.View pointerEvents="none" style={{ position: 'absolute', top: 16, right: 18, opacity: glow, transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.15] }) }] }}>
    <MaterialIcons name="auto-awesome" size={30} color="#E9B743" />
  </RNAnimated.View>;
}

function UnlockRewardFeedback({ reward, opacity, translateY, scale, canDismiss = false, onDismiss, reduceMotion = false }) {
  const rewardType = getUnlockRewardType(reward);
  if (!rewardType) return null;

  if (rewardType === 'rank') {
    const isChampion = reward.level === 75;
    return (
      <RNAnimated.View
        pointerEvents="auto"
        onStartShouldSetResponderCapture={() => true}
        onResponderTerminationRequest={() => false}
        onResponderRelease={canDismiss ? onDismiss : undefined}
        style={[quizStyles.unlockRewardOverlay, quizStyles.rankUpOverlay, { opacity }]}
      >
        <View style={[quizStyles.unlockRewardBackdrop, quizStyles.rankUpBackdrop]} />
        <RankConfetti />
        <RNAnimated.View style={{ transform: [{ translateY }, { scale }] }}>
          <View style={[quizStyles.rankUpCard, isChampion && quizStyles.rankUpChampionCard]}>
            <View style={quizStyles.rankUpRays} />
            <View style={quizStyles.rankUpBurst} />
            <MaterialIcons name="auto-awesome" size={27} color="#F4D35E" style={quizStyles.rankUpSparkleLeft} />
            <MaterialIcons name="stars" size={29} color="#E8A447" style={quizStyles.rankUpSparkleRight} />
            <MaterialIcons name="pets" size={21} color="#F4D35E" style={quizStyles.rankUpPawLeft} />
            <MaterialIcons name="pets" size={18} color="#FFE08A" style={quizStyles.rankUpPawRight} />
            <ThemedText style={quizStyles.rankUpEyebrow}>NEW TRAINER RANK!</ThemedText>
            <View style={quizStyles.rankUpBadge}>
              <ThemedText style={quizStyles.rankUpEmoji}>{reward.emoji}</ThemedText>
            </View>
            <ThemedText
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
              style={quizStyles.rankUpTitle}
            >
              {String(reward.name || '').toUpperCase()}
            </ThemedText>
            <ThemedText style={quizStyles.rankUpLevel}>Reached Level {reward.level}</ThemedText>
            {reward.allBreedsEligible ? (
              <ThemedText style={quizStyles.rankUpReward}>ALL BREEDS CAN NOW APPEAR!</ThemedText>
            ) : reward.newBreedCount > 0 ? (
              <ThemedText style={quizStyles.rankUpReward}>
                {reward.newBreedCount} new breeds can now appear!
              </ThemedText>
            ) : null}
            {reward.didCompleteBreed ? (
              <ThemedText style={quizStyles.rankUpSecondaryReward}>
                Breed complete: {reward.breedName}
              </ThemedText>
            ) : reward.isNewBreed ? (
              <ThemedText style={quizStyles.rankUpSecondaryReward}>
                Also discovered: {reward.breedName}
              </ThemedText>
            ) : null}
            {canDismiss ? <ThemedText style={quizStyles.rankUpContinue}>Tap to continue</ThemedText> : null}
          </View>
        </RNAnimated.View>
      </RNAnimated.View>
    );
  }

  const isBreedUnlock = rewardType === 'breed' || rewardType === 'combined';
  const isBreedComplete = rewardType === 'complete';
  const usesLargeCard = isBreedUnlock || isBreedComplete;
  const breedName = reward.breedName || reward.breed || 'New breed';
  const coatName = reward.newlyUnlockedCoatLabels?.[0] || reward.coatName || reward.newlyUnlockedCoats?.[0];
  const discoveredCoatCount = Array.isArray(reward.unlockedCoats) ? reward.unlockedCoats.length : null;
  const totalCoatCount = Number(reward.totalCoats) || null;

  return (
    <RNAnimated.View
      pointerEvents="auto"
        onStartShouldSetResponderCapture={() => true}
        onResponderTerminationRequest={() => false}
      onResponderRelease={canDismiss ? onDismiss : undefined}
      style={[
        quizStyles.unlockRewardOverlay,
        isBreedComplete && quizStyles.breedCompleteOverlay,
        { opacity },
      ]}
    >
      {rewardType !== 'coat' ? <View style={[
        quizStyles.unlockRewardBackdrop,
        isBreedComplete && quizStyles.breedCompleteBackdrop,
        isBreedUnlock && { backgroundColor: 'rgba(39, 29, 22, 0.42)' },
      ]} /> : null}
      <RNAnimated.View style={{ transform: [{ translateY }, { scale }] }}>
      {usesLargeCard ? (
        <View style={[
          quizStyles.breedMilestoneCard,
          isBreedComplete && quizStyles.breedCompleteCard,
        ]}>
          {isBreedUnlock ? <DiscoverySparkle reduceMotion={reduceMotion} /> : null}
          {isBreedComplete ? <View style={quizStyles.breedCompleteBurst} /> : null}
          {isBreedComplete ? <View style={quizStyles.breedCompleteBurstInner} /> : null}
          {isBreedComplete ? (
            <>
              <MaterialIcons name="auto-awesome" size={25} color="#F4D35E" style={quizStyles.breedCompleteSparkleTop} />
              <MaterialIcons name="stars" size={27} color="#E8A447" style={quizStyles.breedCompleteSparkleBottom} />
            </>
          ) : null}
          <View style={quizStyles.breedMilestoneSparkleLeft}>
            <MaterialIcons name="auto-awesome" size={18} color="#F4D35E" />
          </View>
          <View style={[
            quizStyles.breedMilestoneImageWrap,
            isBreedComplete && quizStyles.breedCompleteImageWrap,
          ]}>
            {reward.breedImageSource ? (
              <Image source={reward.breedImageSource} style={quizStyles.breedMilestoneImage} contentFit="cover" />
            ) : (
              <MaterialIcons name="pets" size={38} color="#FFFFFF" />
            )}
          </View>
          <View style={quizStyles.breedMilestoneCopy}>
            <ThemedText style={[
              quizStyles.breedMilestoneTitle,
              isBreedComplete && quizStyles.breedCompleteTitle,
            ]}>
              {isBreedComplete ? '🏆 BREED COMPLETE!' : '✨ NEW BREED DISCOVERED ✨'}
            </ThemedText>
            <ThemedText
              style={[
                quizStyles.breedMilestoneBreed,
                isBreedComplete && quizStyles.breedCompleteBreed,
              ]}
              numberOfLines={3}
            >
              {breedName}
            </ThemedText>
            <ThemedText
              style={quizStyles.breedMilestoneSubtitle}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.9}
            >
              {reward.practice ? 'Practice discovery · not saved' : isBreedComplete
                ? coatName ? `${formatCoatLabel(coatName)} unlocked` : 'DoggyDex collection complete'
                : rewardType === 'combined'
                  ? `${formatCoatLabel(coatName)} coat unlocked`
                  : 'Added to your DoggyDex'}
            </ThemedText>
            {/* Confirmed completion receipts include unlockedCoats, but may omit totalCoats.
                BreedCompleteImpact uses the completed count as the total in that case. */}
            {isBreedComplete && discoveredCoatCount > 0 ? (
              <BreedCompleteImpact
                discoveredCoatCount={discoveredCoatCount}
                totalCoatCount={totalCoatCount}
              />
            ) : null}
          </View>
          <View style={quizStyles.breedMilestoneSparkleRight}>
            <MaterialIcons name="auto-awesome" size={15} color="#FFE08A" />
          </View>
          {(isBreedUnlock || isBreedComplete || reward.isNewBreed) && canDismiss ? (
            <ThemedText style={quizStyles.breedMilestoneContinue}>Tap to continue</ThemedText>
          ) : null}
        </View>
      ) : (
        <View style={quizStyles.unlockToastCard}>
          <View style={quizStyles.unlockToastIconWrap}>
            <MaterialIcons name="pets" size={20} color="#FFFFFF" />
            <MaterialIcons name="auto-awesome" size={13} color="#FFE08A" style={quizStyles.unlockToastSparkle} />
          </View>
          <View style={quizStyles.unlockToastCopy}>
            <ThemedText style={quizStyles.unlockToastTitle}>🐾 NEW COAT UNLOCKED</ThemedText>
            <ThemedText
              style={quizStyles.unlockToastBreedName}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {breedName}
            </ThemedText>
            <ThemedText style={quizStyles.unlockToastCoatName} numberOfLines={2}>
              {formatCoatLabel(coatName)}
            </ThemedText>
            {discoveredCoatCount != null && totalCoatCount ? (
              <ThemedText style={quizStyles.unlockToastProgress}>
                {discoveredCoatCount} / {totalCoatCount} coats discovered
              </ThemedText>
            ) : null}
          </View>
        </View>
      )}
      </RNAnimated.View>
    </RNAnimated.View>
  );
}

const GAME_OVER_REWARD_EASING = RNEasing.bezier(0.22, 1, 0.36, 1);
const GAME_OVER_REWARD_TIMING = Object.freeze({
  xp: 1450,
  levelPause: 450,
  unlockStagger: 170,
  unlockSettle: 460,
});

const GAME_OVER_UNLOCK_PREVIEW_LIMIT = 3;

function GameOverRewardFlow({
  visible,
  pending = false,
  score,
  totalXp,
  xpStartTotal,
  xpEndTotal,
  events,
  skipSignal,
  onFinished,
}) {
  const [showUnlocks, setShowUnlocks] = useState(false);
  const [imagesReady, setImagesReady] = useState(false);
  const [discoveriesOpen, setDiscoveriesOpen] = useState(false);
  const [selectedDiscoveryImage, setSelectedDiscoveryImage] = useState(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [displayedTotalXp, setDisplayedTotalXp] = useState(Math.max(0, xpStartTotal || 0));
  const [levelUpLevel, setLevelUpLevel] = useState(null);
  const rewardOpacity = useRef(new RNAnimated.Value(0)).current;
  const rewardTranslateY = useRef(new RNAnimated.Value(16)).current;
  const rewardScale = useRef(new RNAnimated.Value(0.97)).current;
  const xpFill = useRef(new RNAnimated.Value(getLevelProgress(xpStartTotal).percentage)).current;
  const levelUpOpacity = useRef(new RNAnimated.Value(0)).current;
  const chipAnims = useRef(Array.from({ length: 2 }, () => new RNAnimated.Value(0))).current;
  const unlockAnims = useRef(Array.from({ length: GAME_OVER_UNLOCK_PREVIEW_LIMIT }, () => new RNAnimated.Value(0))).current;
  const onFinishedRef = useRef(onFinished);
  const xpAnimationRef = useRef(null);
  const xpListenerIdRef = useRef(null);
  const rewardTimersRef = useRef([]);

  useEffect(() => {
    onFinishedRef.current = onFinished;
  }, [onFinished]);

  const unlockEvents = useMemo(() => (
    (Array.isArray(events) ? events.filter((event) => ['breed', 'coat', 'combined', 'complete'].includes(event.type)) : [])
      .sort((left, right) => Number(['combined', 'complete', 'breed'].includes(right.type)) - Number(['combined', 'complete', 'breed'].includes(left.type)))
  ), [events]);
  const rankEvents = useMemo(() => (
    Array.isArray(events) ? events.filter((event) => event.type === 'rank')
      .sort((left, right) => Number(right.level) - Number(left.level)).slice(0, 1) : []
  ), [events]);
  const coatCount = unlockEvents.filter((event) => (
    event.type === 'coat' || event.type === 'combined' || (event.type === 'complete' && event.coatId)
  )).length;
  const breedCount = unlockEvents.filter((event) => (
    event.type === 'breed' || event.type === 'combined' || (event.type === 'complete' && event.isNewBreed)
  )).length;
  const totalUnlockCount = unlockEvents.length;
  const displayedProgress = getLevelProgress(displayedTotalXp);
  const startTotal = Math.max(0, Number(xpStartTotal) || 0);
  const endTotal = Math.max(startTotal, Number(xpEndTotal) || startTotal);
  const previewEvents = unlockEvents.slice(0, GAME_OVER_UNLOCK_PREVIEW_LIMIT);
  const moreCount = Math.max(0, totalUnlockCount - GAME_OVER_UNLOCK_PREVIEW_LIMIT);
  const runMessage = score >= 100
    ? 'Legendary Run!'
    : score >= 75
      ? 'Incredible Run!'
      : score >= 50
        ? 'Amazing Run!'
        : score >= 35
          ? 'Excellent Run!'
          : score >= 25
            ? 'Great Run!'
            : score >= 15
              ? 'Strong Run!'
              : score >= 10
                ? 'Nice Run!'
                : score >= 5
                  ? 'Good Start!'
                  : 'Keep Going!';

  useEffect(() => {
    if (!visible || pending || !skipSignal) return;
    rewardTimersRef.current.forEach((timerId) => clearTimeout(timerId));
    rewardTimersRef.current = [];
    xpAnimationRef.current?.stopAnimation();
    if (xpAnimationRef.current && xpListenerIdRef.current != null) {
      xpAnimationRef.current.removeListener(xpListenerIdRef.current);
    }
    xpAnimationRef.current = null;
    xpListenerIdRef.current = null;
    setDisplayedTotalXp(endTotal);
    xpFill.setValue(getLevelProgress(endTotal).percentage);
    setShowUnlocks(true);
    rewardOpacity.setValue(1);
    rewardTranslateY.setValue(0);
    rewardScale.setValue(1);
    chipAnims.forEach((value) => value.setValue(1));
    unlockAnims.forEach((value) => value.setValue(1));
    onFinishedRef.current?.();
  }, [chipAnims, endTotal, pending, rewardOpacity, rewardScale, rewardTranslateY, skipSignal, unlockAnims, visible, xpFill]);

  useEffect(() => {
    let isMounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (isMounted) setReduceMotion(Boolean(enabled));
    });
    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduceMotion);
    return () => {
      isMounted = false;
      subscription?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (!visible) {
      setShowUnlocks(false);
      setDiscoveriesOpen(false);
      setSelectedDiscoveryImage(null);
      setImagesReady(false);
      setDisplayedTotalXp(startTotal);
      setLevelUpLevel(null);
      rewardOpacity.setValue(0);
      rewardTranslateY.setValue(16);
      rewardScale.setValue(0.97);
      xpFill.setValue(getLevelProgress(startTotal).percentage);
      levelUpOpacity.setValue(0);
      chipAnims.forEach((value) => value.setValue(0));
      unlockAnims.forEach((value) => value.setValue(0));
      return undefined;
    }

    // Show already-confirmed rewards while the finish request is in flight.
    // Do not acknowledge the run until its final rewards have been animated.
    if (pending) {
      setDisplayedTotalXp(endTotal);
      xpFill.setValue(getLevelProgress(endTotal).percentage);
      setShowUnlocks(true);
      rewardOpacity.setValue(1);
      rewardTranslateY.setValue(0);
      rewardScale.setValue(1);
      chipAnims.forEach((value) => value.setValue(1));
      unlockAnims.forEach((value) => value.setValue(1));
      return undefined;
    }

    let isCancelled = false;
    const timers = [];
    const sources = unlockEvents.slice(0, GAME_OVER_UNLOCK_PREVIEW_LIMIT).map((event) => event.imageSource).filter(Boolean);
    Promise.all(sources.map((source) => Image.loadAsync(source).catch(() => null))).then(() => {
      if (!isCancelled) setImagesReady(true);
    });

    const xpAnimation = new RNAnimated.Value(startTotal);
    xpAnimationRef.current = xpAnimation;
    let lastRenderedXp = startTotal;
    const xpListenerId = xpAnimation.addListener(({ value }) => {
      if (isCancelled) return;
      const nextTotal = Math.min(endTotal, Math.max(startTotal, Math.floor(value + 0.0001)));
      if (nextTotal === lastRenderedXp) return;
      lastRenderedXp = nextTotal;
      const nextProgress = getLevelProgress(nextTotal);
      setDisplayedTotalXp(nextTotal);
      xpFill.setValue(nextProgress.percentage);
    });
    xpListenerIdRef.current = xpListenerId;

    const revealUnlocks = () => {
      if (isCancelled) return;
      setShowUnlocks(true);
      rewardOpacity.setValue(0);
      rewardTranslateY.setValue(16);
      rewardScale.setValue(0.97);
      RNAnimated.parallel([
        RNAnimated.timing(rewardOpacity, {
          toValue: 1,
          duration: 260,
          easing: GAME_OVER_REWARD_EASING,
          useNativeDriver: true,
        }),
        RNAnimated.timing(rewardTranslateY, {
          toValue: 0,
          duration: 300,
          easing: GAME_OVER_REWARD_EASING,
          useNativeDriver: true,
        }),
        RNAnimated.timing(rewardScale, {
          toValue: 1,
          duration: reduceMotion ? 0 : 420,
          easing: GAME_OVER_REWARD_EASING,
          useNativeDriver: true,
        }),
      ]).start();
      chipAnims.forEach((value, index) => {
        RNAnimated.timing(value, {
          toValue: 1,
          duration: reduceMotion ? 80 : 180,
          delay: reduceMotion ? 0 : index * 75,
          easing: GAME_OVER_REWARD_EASING,
          useNativeDriver: true,
        }).start();
      });
      unlockAnims.forEach((value, index) => {
        RNAnimated.sequence([
          RNAnimated.delay(reduceMotion ? 0 : 180 + index * GAME_OVER_REWARD_TIMING.unlockStagger),
          RNAnimated.timing(value, {
            toValue: 1,
            duration: reduceMotion ? 0 : 420,
            easing: GAME_OVER_REWARD_EASING,
            useNativeDriver: true,
          }),
        ]).start();
      });
      triggerHaptic(HAPTIC.LIGHT);

      const visibleUnlockCount = Math.min(totalUnlockCount, GAME_OVER_UNLOCK_PREVIEW_LIMIT);
      const finishDelay = reduceMotion
        ? 180
        : 180 + Math.max(0, visibleUnlockCount - 1) * GAME_OVER_REWARD_TIMING.unlockStagger + GAME_OVER_REWARD_TIMING.unlockSettle;
      timers.push(setTimeout(() => {
        if (!isCancelled) onFinishedRef.current?.();
      }, finishDelay));
    };

    const showLevelUp = (level) => {
      setLevelUpLevel(level);
      triggerHaptic(HAPTIC.SUCCESS);
      levelUpOpacity.stopAnimation();
      levelUpOpacity.setValue(1);
      RNAnimated.timing(levelUpOpacity, {
        toValue: 0,
        duration: reduceMotion ? 100 : 900,
        delay: reduceMotion ? 0 : 600,
        useNativeDriver: true,
      }).start();
    };

    const levelBoundaries = [];
    let boundaryCursor = startTotal;
    while (getLevelProgress(boundaryCursor).nextLevelTotalXP <= endTotal) {
      const boundary = getLevelProgress(boundaryCursor).nextLevelTotalXP;
      levelBoundaries.push(boundary);
      boundaryCursor = boundary;
    }
    const animationDistance = Math.max(1, endTotal - startTotal);
    const segmentTargets = [...levelBoundaries, endTotal];

    const animateSegment = (index, fromTotal) => {
      if (isCancelled) return;
      if (index >= segmentTargets.length || fromTotal >= endTotal) {
        setDisplayedTotalXp(endTotal);
        xpFill.setValue(getLevelProgress(endTotal).percentage);
        revealUnlocks();
        return;
      }

      const rawTarget = segmentTargets[index];
      const crossesLevel = levelBoundaries.includes(rawTarget);
      const animationTarget = crossesLevel ? rawTarget - 0.001 : rawTarget;
      const segmentDistance = Math.max(0, rawTarget - fromTotal);
      const segmentDuration = reduceMotion
        ? 80
        : Math.max(300, Math.round(GAME_OVER_REWARD_TIMING.xp * (segmentDistance / animationDistance)));

      xpAnimation.setValue(fromTotal);
      const animation = RNAnimated.timing(xpAnimation, {
        toValue: animationTarget,
        duration: segmentDuration,
        easing: GAME_OVER_REWARD_EASING,
        useNativeDriver: false,
      });
      animation.start(({ finished }) => {
        if (!finished || isCancelled) return;
        if (!crossesLevel) {
          setDisplayedTotalXp(endTotal);
          xpFill.setValue(getLevelProgress(endTotal).percentage);
          revealUnlocks();
          return;
        }

        xpFill.setValue(100);
        const nextLevel = getLevelProgress(rawTarget).level;
        showLevelUp(nextLevel);
        const pauseTimer = setTimeout(() => {
          if (isCancelled) return;
          setDisplayedTotalXp(rawTarget);
          xpFill.setValue(0);
          animateSegment(index + 1, rawTarget);
        }, reduceMotion ? 40 : GAME_OVER_REWARD_TIMING.levelPause);
        timers.push(pauseTimer);
      });
    };

    if (score === 0 || endTotal <= startTotal) {
      const noXpTimer = setTimeout(revealUnlocks, reduceMotion ? 60 : 180);
      timers.push(noXpTimer);
    } else {
      animateSegment(0, startTotal);
    }
    rewardTimersRef.current = timers;

    return () => {
      isCancelled = true;
      xpAnimation.stopAnimation();
      xpAnimation.removeListener(xpListenerId);
      timers.forEach((timerId) => clearTimeout(timerId));
      if (xpAnimationRef.current === xpAnimation) xpAnimationRef.current = null;
      if (xpListenerIdRef.current === xpListenerId) xpListenerIdRef.current = null;
      if (rewardTimersRef.current === timers) rewardTimersRef.current = [];
    };
  }, [
    rewardOpacity,
    pending,
    rewardScale,
    score,
    rewardTranslateY,
    endTotal,
    levelUpOpacity,
    chipAnims,
    reduceMotion,
    startTotal,
    totalUnlockCount,
    unlockEvents,
    unlockAnims,
    visible,
    xpFill,
  ]);

  if (!visible) return null;

  const xpWidth = xpFill.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  return (
    <SmoothHeight reduceMotion={reduceMotion}>
    <View style={quizStyles.gameOverRewardFlow}>
      {score > 0 && Number.isFinite(xpEndTotal) ? <View style={quizStyles.gameOverXpMini}>
        <View style={quizStyles.gameOverXpHeader}>
          <ThemedText style={quizStyles.gameOverMiniLabel}>Trainer Progress</ThemedText>
            <RNAnimated.View accessibilityElementsHidden={!levelUpLevel} importantForAccessibility={levelUpLevel ? 'auto' : 'no-hide-descendants'} style={{ opacity: levelUpOpacity, flexShrink: 1 }}>
              <ThemedText accessibilityLiveRegion="polite" style={quizStyles.gameOverLevelUp}>{levelUpLevel ? `Level Up! Level ${levelUpLevel}` : 'Level Up!'}</ThemedText>
            </RNAnimated.View>
        </View>
        <View style={quizStyles.gameOverXpMetaRow}>
          <View style={quizStyles.gameOverXpTotals}>
            <ThemedText style={quizStyles.gameOverLevelPill}>Trainer Level {displayedProgress.level}</ThemedText>
            <ThemedText style={quizStyles.gameOverXpTotal}>{displayedTotalXp.toLocaleString('en-US')} XP total</ThemedText>
          </View>
          <ThemedText style={quizStyles.gameOverXpValue}>{pending ? "XP syncing" : `+${Math.max(0, displayedTotalXp - startTotal).toLocaleString('en-US')} XP`}</ThemedText>
        </View>
        <View style={quizStyles.gameOverXpTrack}>
          <RNAnimated.View style={[quizStyles.gameOverXpFill, { width: xpWidth }]} />
        </View>
        <ThemedText style={quizStyles.gameOverXpSub}>
          {displayedProgress.currentLevelXP.toLocaleString('en-US')} / {displayedProgress.xpForNextLevel.toLocaleString('en-US')} XP
        </ThemedText>
      </View> : null}

      {showUnlocks && rankEvents.length > 0 ? (
        <View style={quizStyles.gameOverRankRecapList}>
          {rankEvents.map((rank) => (
            <View key={rank.id || `${rank.name}-${rank.level}`} style={quizStyles.gameOverRankRecap}>
              <TrainerRankImage rank={rank.name} size={34} />
              <View style={quizStyles.gameOverRankRecapCopy}>
                <ThemedText style={quizStyles.gameOverRankRecapLabel}>Rank achieved</ThemedText>
                <ThemedText style={quizStyles.gameOverRankRecapTitle}>{rank.name}</ThemedText>
                {rank.allBreedsEligible ? (
                  <ThemedText style={quizStyles.gameOverRankRecapReward}>All breeds available in the quiz</ThemedText>
                ) : rank.newBreedCount > 0 ? (
                  <ThemedText style={quizStyles.gameOverRankRecapReward}>
                    {rank.newBreedCount} new breeds unlocked for the quiz
                  </ThemedText>
                ) : null}
              </View>
              <ThemedText style={quizStyles.gameOverRankRecapLevel}>Lv. {rank.level}</ThemedText>
            </View>
          ))}
        </View>
      ) : null}

      {showUnlocks ? (
        totalUnlockCount <= 0 ? (
          rankEvents.length > 0 ? null : <RNAnimated.View
            style={[
              quizStyles.gameOverRewardEmpty,
              { opacity: rewardOpacity, transform: [{ translateY: rewardTranslateY }, { scale: rewardScale }] },
            ]}
          >
            <MaterialIcons name="stars" size={20} color={DoggyDexTheme.colors.gold} />
            <ThemedText style={quizStyles.gameOverRewardEmptyText}>
              {pending
                ? 'Your run rewards will appear as progress is saved.'
                : score === 0
                ? 'No correct answers this time. Try another run.'
                : 'No new unlocks this run.'}
            </ThemedText>
          </RNAnimated.View>
        ) : (
          <RNAnimated.View
            style={[
              quizStyles.gameOverSummaryCard,
              { opacity: rewardOpacity, transform: [{ translateY: rewardTranslateY }, { scale: rewardScale }] },
            ]}
          >
            <ThemedText style={quizStyles.gameOverSummaryTitle}>{runMessage}</ThemedText>
            <RunDiscoveryTotals breedCount={breedCount} coatCount={coatCount} chipAnims={chipAnims} />
            <View style={quizStyles.gameOverPreviewRow}>
              {previewEvents.map((event, index) => (
                <RunDiscoveryCard
                  key={event.id || event.type + '-' + index}
                  event={event}
                  entryAnim={unlockAnims[index]}
                  onImagePress={() => setSelectedDiscoveryImage(event)}
                />
              ))}
            </View>
            {moreCount > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`View all ${totalUnlockCount} discoveries`}
                onPress={() => setDiscoveriesOpen(true)}
                style={({ pressed }) => [quizStyles.gameOverMoreButton, pressed && quizStyles.gameOverMoreButtonPressed]}
              >
                <ThemedText style={quizStyles.gameOverMoreText}>
                  {`View all ${totalUnlockCount} discoveries`}
                </ThemedText>
                <MaterialIcons name="chevron-right" size={17} color={DoggyDexTheme.colors.primary} />
              </Pressable>
            ) : null}
          </RNAnimated.View>
        )
      ) : null}

      <RunDiscoveriesModal
        visible={discoveriesOpen || Boolean(selectedDiscoveryImage)}
        selectedImage={selectedDiscoveryImage}
        events={unlockEvents}
        breedCount={breedCount}
        coatCount={coatCount}
        reduceMotion={reduceMotion}
        onClose={() => {
          setDiscoveriesOpen(false);
          setSelectedDiscoveryImage(null);
        }}
      />
      {!pending && !imagesReady && unlockEvents.length > 0 ? (
        <ThemedText style={quizStyles.gameOverPreloadText}>Preparing reward images...</ThemedText>
      ) : null}
    </View>
    </SmoothHeight>
  );
}

export default function QuizRoute() {
  const { mode } = useLocalSearchParams();
  const { user, profile, loading, error, retry } = useTrainerProfile();
  if (loading) return <SplashTransition message="Preparing your quiz…" />;
  if (error) return <View style={{ padding: 32, gap: 16 }}><ThemedText>Could not load your trainer profile. Check your connection and try again.</ThemedText><Pressable accessibilityRole="button" onPress={retry}><ThemedText>Retry</ThemedText></Pressable></View>;
  if (user && !profile?.username) return <Redirect href="/username-setup" />;
  if (mode !== 'tutorial' && shouldOfferGuidedTutorial(profile?.onboarding)) return <Redirect href="/quiz?mode=tutorial" />;
  if ((mode !== 'tutorial' || profile?.onboarding?.firstDiscoveryVersion === 3) && needsFirstDiscovery(profile)) return <Redirect href="/first-discovery" />;
  // Changing modes remounts every gameplay state and animation from scratch.
  return <MemoizedQuizScreen tutorialUid={user?.uid} notHereTutorialNeeded={profile?.trainerPathState?.version !== 3 && profile?.notHereTutorialCompleted !== true} tutorialNeeded={profile?.onboarding?.firstDiscoveryVersion === 3 && profile.quizTutorialCompleted !== true} key={`${user?.uid || 'guest'}-${mode === 'tutorial' ? 'tutorial' : 'quiz'}`} guided={mode === 'tutorial' && profile?.onboarding?.firstDiscoveryVersion !== 3} modern={profile?.onboarding?.firstDiscoveryVersion === 3} />;
}

const MemoizedQuizScreen = memo(QuizScreen);

function QuizScreen({ guided = false, modern = false, tutorialUid, tutorialNeeded, notHereTutorialNeeded }) {
  useEffect(() => { void preloadCorrectSound(); }, []);
  useEffect(() => { void preloadStreakSound(); }, []);
  useEffect(() => {
    if (!guided && notHereTutorialNeeded) void preloadNotHereSound();
  }, [guided, notHereTutorialNeeded]);
  const firstQuizTour = useFeatureTour({ uid: tutorialUid, enabled: tutorialNeeded, feature: 'quiz' });
  const answerTourRef = useRef(null), hudTourRef = useRef(null), hudFrameRef = useRef(null);
  const trainerFlow = useTrainerPathFlow();
  const notHereUnlockQuestion = useRef({ completed: trainerFlow.tierThreeRewardsComplete, remaining: 0 });
  if (trainerFlow.tierThreeRewardsComplete && !notHereUnlockQuestion.current.completed) {
    notHereUnlockQuestion.current.remaining = 2;
  }
  notHereUnlockQuestion.current.completed = trainerFlow.tierThreeRewardsComplete;
  const [recordsEligible, setRecordsEligible] = useState(false);
  const [sessionReady, setSessionReady] = useState(!modern);
  const [sessionError, setSessionError] = useState(null);
  const ownedInRun = useRef([]);
  const quizInsets = useSafeAreaInsets();
  const { height: quizScreenHeight, fontScale: quizFontScale } = useWindowDimensions();
  const compactQuizViewport = quizScreenHeight - quizInsets.top - quizInsets.bottom < 740 || quizFontScale > 1.15;
  const router = useRouter();
  const isQuizFocused = useIsFocused();
  const [confirmBeforeQuitting] = useConfirmBeforeQuitting();
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setAppActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  const answerSequence = useRef(null);
  if (!answerSequence.current) answerSequence.current = createQuizAnswerSequence();
  const answerBusyRef = useRef(false);
  const pendingConsumedRef = useRef(false);
  useEffect(() => () => answerSequence.current.cancel(), []);
  const [answerTimerPaused, setTimerPaused] = useState(false);
  const [notHereQuestionLoading, setNotHereQuestionLoading] = useState(false);
  const timerPaused = answerTimerPaused || notHereQuestionLoading;
  // Track auth state as a single object
  const [authState, setAuthState] = useState({ checked: false, user: null });
  const [quizRunId, setQuizRunId] = useState(() => doc(firestoreCollection(db, 'users')).id);
  const activeQuizRunRef = useRef(quizRunId);
  activeQuizRunRef.current = quizRunId;
  const syncState = useQuizSync(authState.user?.uid);
  const handledReceiptsRef = useRef(new Set());
  const finishingRunRef = useRef(null);

  const { current: tierCelebration, show: showLegacyTierUnlocks, advance: continueTierUnlock, cancel: cancelTierUnlocks } = useTierUnlockCelebrations(authState.user?.uid, isQuizFocused && !guided);
  const flushTrainerTiers = trainerFlow.flush;
  const getConfirmedTrainerProfile = trainerFlow.getProfile;
  const lastTierCheckRef = useRef(null);
  const quizBreedMetadataRef = useRef([]);
  const showTierUnlocks = useCallback(async reward => {
    if (!modern) {
      const confirmed = await showLegacyTierUnlocks(reward);
      if (confirmed) setPlayerProgressLevel(level => Math.max(level, reward.level));
      return confirmed;
    }
    const uid = auth.currentUser?.uid;
    if (!uid) return false;
    // An ordinary answer within an already-reconciled tier cannot unlock a new
    // tier. Avoid two extra network round trips after its feedback has finished.
    const tier = eligibleTier(reward.level);
    if (lastTierCheckRef.current?.uid === uid && lastTierCheckRef.current.tier === tier
      && !reward.isNewBreed && !reward.didCompleteBreed && !reward.legendaryBreedIds?.length) return true;
    if (!(await flushTrainerTiers())) return false;
    if (auth.currentUser?.uid !== uid) return false;
    const saved = getConfirmedTrainerProfile?.(uid) || (await getDoc(doc(db, 'users', uid))).data();
    if (auth.currentUser?.uid !== uid) return false;
    ownedInRun.current = getIndividuallyEligibleBreedIds(saved);
    setEarlyBreedIds(ownedInRun.current);
    setBreedProgressRankByName(Object.fromEntries(quizBreedMetadataRef.current.map(({ id, name, rank }) => [name, confirmedQuizUnlockLevel(id, saved, rank)])));
    // Refresh both eligibility inputs after the tier flow confirms its unlocks.
    // This also invalidates prefetched questions when the playable pool grows.
    setPlayerProgressLevel(level => Math.max(level, reward.level));
    lastTierCheckRef.current = { uid, tier };
    return true;
  }, [modern, flushTrainerTiers, getConfirmedTrainerProfile, showLegacyTierUnlocks]);
  const presentLevelUnlocks = useCallback(receipt => {
    const reward = receipt?.reward;
    if (!reward?.classCompleted && (!reward?.didLevelUp || eligibleTier(reward.level) <= eligibleTier(reward.previousLevel))) return;
    return showTierUnlocks(reward);
  }, [showTierUnlocks]);

  const onboarding = useUserOnboarding(authState.user);
  const guidedInitializedRef = useRef(false);
  const guidedAccountRef = useRef(null);
  const guidedMountedRef = useRef(true);
  const guidedContinueBusyRef = useRef(false);
  const guidedTimersRef = useRef(new Set());
  const [guidedReady, setGuidedReady] = useState(!guided);
  const [guidedMessage, setGuidedMessage] = useState(null);
  const [guidedPhase, setGuidedPhase] = useState('intro');
  const [guidedComplete, setGuidedComplete] = useState(false);
  const [savingGuided, setSavingGuided] = useState(false);
  const [resultSaveState, setResultSaveState] = useState('idle');
  const [replayStarting, setReplayStarting] = useState(false);
  const [replayError, setReplayError] = useState(null);
  const [resultSaveAttempt, setResultSaveAttempt] = useState(0);
  const resultSaveRunRef = useRef(-1);
  const coachmarkAnchorRef = useRef(null);
  const [coachmarkAnchorBottom, setCoachmarkAnchorBottom] = useState(null);
  const measureCoachmarkAnchor = useCallback(() => {
    coachmarkAnchorRef.current?.measureInWindow((_x, y, _width, height) => {
      if (height > 0) setCoachmarkAnchorBottom(y + height);
    });
  }, []);
  const scheduleGuided = useCallback((callback, delay) => {
    const timeout = setTimeout(() => { guidedTimersRef.current.delete(timeout); callback(); }, delay);
    guidedTimersRef.current.add(timeout);
  }, []);
  useEffect(() => {
    guidedMountedRef.current = true;
    const timers = guidedTimersRef.current;
    return () => { guidedMountedRef.current = false; timers.forEach(clearTimeout); timers.clear(); };
  }, []);
  useEffect(() => {
    if (guided || !isQuizFocused || !authState.user?.uid || !onboarding?.eligible || onboarding.hasStartedFirstQuiz) return;
    markFirstQuizStarted(authState.user.uid).catch((error) => console.warn('Could not save first quiz start', error));
  }, [authState.user?.uid, guided, isQuizFocused, onboarding?.eligible, onboarding?.hasStartedFirstQuiz]);
    // For fading in score, best streak, and high score after score
    const [showHighScore, setShowHighScore] = useState(false);
    const scoreOpacity = useRef(new RNAnimated.Value(0)).current;
    const bestStreakOpacity = useRef(new RNAnimated.Value(0)).current;
    // Score scale animation
    const scoreScale = useRef(new RNAnimated.Value(0.96)).current;
    const highScoreOpacity = useRef(new RNAnimated.Value(0)).current;
    const highScoreScale = useRef(new RNAnimated.Value(0.94)).current;
    const buttonsOpacity = useRef(new RNAnimated.Value(0)).current;
    const modalOpacity = useRef(new RNAnimated.Value(0)).current;
    const modalTranslateY = useRef(new RNAnimated.Value(14)).current;
    const gameOverSequenceTimeoutsRef = useRef([]);
    const gameOverScoreCounterRef = useRef(null);
    const gameOverScoreListenerRef = useRef(null);
    const gameOverSoundPlayedRef = useRef(false);
    const highScoreSoundPlayedRef = useRef(false);
    const timeoutSoundPlayedRef = useRef(false);
    const [displayedFinalScore, setDisplayedFinalScore] = useState(0);
      // Track best streak
      const [bestStreak, setBestStreak] = useState(0);
      const streakRef = useRef(0);
      const answerGuardRef = useRef({ question: null, correct: false, wrong: new Set() });
      const streakSessionRef = useRef(0);
      const resetAnswerStreak = useCallback(() => {
        streakRef.current = 0;
      }, []);
    // High score state
    const [highScore, setHighScore] = useState(null);
    const [isNewHighScore, setIsNewHighScore] = useState(false);
    const [sessionXpEarned, setSessionXpEarned] = useState(0);
    const [sessionXpRange, setSessionXpRange] = useState({ startTotalXP: null, endTotalXP: null });
    const [sessionRewardEvents, setSessionRewardEvents] = useState([]);
    const [gameOverRewardVisible, setGameOverRewardVisible] = useState(false);
    const [gameOverActionsReady, setGameOverActionsReady] = useState(false);
  const [gameOverSummaryFinished, setGameOverSummaryFinished] = useState(false);
    const [gameOverSkipSignal, setGameOverSkipSignal] = useState(0);
    const [gameOverReduceMotion, setGameOverReduceMotion] = useState(false);
    // Game over modal state
    const [showGameOver, setShowGameOver] = useState(false);
    // Out of Lives modal scale animation
    const modalScale = useRef(new RNAnimated.Value(0.92)).current;
    useEffect(() => {
      AccessibilityInfo.isReduceMotionEnabled().then(setGameOverReduceMotion);
      const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setGameOverReduceMotion);
      return () => subscription?.remove?.();
    }, []);
    // Ensure storageVariantMap is defined before any use
    const [catalogVariantMap, setCatalogVariantMap] = useState({});
    const [earlyBreedIds, setEarlyBreedIds] = useState([]);
    const [breedProgressRankByName, setBreedProgressRankByName] = useState({});
    const [playerProgressLevel, setPlayerProgressLevel] = useState(1);
    const storageVariantMap = useMemo(() => Object.fromEntries(
      Object.entries(catalogVariantMap).filter(([breedName]) => (
        isQuizBreedEligible(breedProgressRankByName[breedName], playerProgressLevel, catalogVariantMap[breedName]?.[0]?.breedId, [...earlyBreedIds, ...ownedInRun.current])
      ))
    ), [breedProgressRankByName, catalogVariantMap, earlyBreedIds, playerProgressLevel]);
    const decoyVariants = LOCAL_DECOY_VARIANTS;
    const decoyDeckRef = useRef([]);
    const [catalogCoatIdsByBreed, setCatalogCoatIdsByBreed] = useState({});
    // Inject shake keyframes for web (only once)
    useEffect(() => {
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        if (!document.getElementById('shake-heart-keyframes')) {
          const style = document.createElement('style');
          style.id = 'shake-heart-keyframes';
          style.innerHTML = `@keyframes shakeHeart {
            10%, 90% { transform: translateX(-2px); }
            20%, 80% { transform: translateX(4px); }
            30%, 50%, 70% { transform: translateX(-6px); }
            40%, 60% { transform: translateX(6px); }
          }`;
          document.head.appendChild(style);
        }
      }
    }, []);
  // Animation state for dog grid slide transition
  const [transitioning, setTransitioning] = useState(false);
  const [pendingNext, setPendingNext] = useState(false);
  const skipNextCardEntranceRef = useRef(false);
  const questionEntranceRef = useRef(null);
  const gridSlideX = useSharedValue(0);
  useEffect(() => () => {
    cancelAnimation(gridSlideX);
  }, [gridSlideX]);

  // Animated style for the dog card grid
  const dogGridStyle = useAnimatedStyle(() => {
    const scale = 1 - 0.01 * Math.min(1, Math.abs(gridSlideX.value) / QUESTION_TRANSITION_DISTANCE);
    const style = {
      transform: [
        { translateX: gridSlideX.value },
        { scale },
      ],
      opacity: 1,
    };
    // Blur removed: dog images should always be sharp
    return style;
  });
    const [timer, setTimer] = useState(30);
    const [showExitConfirm, setShowExitConfirm] = useState(false);
    const [isLeavingToHome, setIsLeavingToHome] = useState(false);
    const leavingHomeRef = useRef(false);
    const [exitSaveError, setExitSaveError] = useState(null);
    const xpRewardRef = useRef(null);
    const answerCardRefs = useRef(new Map());
    // For orange pulse
    const DOGGYDEX_ORANGE = '#FF9F1C';
    const scoreFeedbackAnimation = useRef(null);
    const scorePulseAnim = useRef(new RNAnimated.Value(0)).current;
    const scoreFlashAnim = useRef(new RNAnimated.Value(0)).current;


    // Track which card to blur when timer hits 0
  // Time's Up feedback state
  const [showTimesUp, setShowTimesUp] = useState(false);
  const replayInFlightRef = useRef(false);
  const timeoutCleanupRef = useRef(() => {});
  useEffect(() => { replayInFlightRef.current = false; }, [quizRunId]);
  const timesUpAnim = useRef(new RNAnimated.Value(0)).current;
  const [wrongAnimatedCardId, setWrongAnimatedCardId] = useState(null);
  const wrongShakeX = useRef(new RNAnimated.Value(0)).current;
  const wrongBorderOpacity = useRef(new RNAnimated.Value(0)).current;
  const quizEntranceOpacity = useRef(new RNAnimated.Value(0)).current;
  const quizEntranceTranslateY = useRef(new RNAnimated.Value(18)).current;
  const hasShownInitialQuestionRef = useRef(false);
  const cardEntranceAnims = useRef(
    Array.from({ length: MIN_BREEDS_PER_QUESTION }, () => ({
      opacity: new RNAnimated.Value(0),
      translateY: new RNAnimated.Value(14),
    }))
  ).current;

    // Ensure questionIndex is defined before any use
  const [questionIndex, setQuestionIndex] = useState(0);

    // Ensure storageVariantMap is defined before any use
    // Duplicate declaration removed

    useEffect(() => {
      if (timer === 0) resetAnswerStreak();
    }, [timer, resetAnswerStreak]);

    // ...existing code...
    // ...existing code...

    // Track last 10 breeds to prevent repeats
    const recentBreedsRef = useRef([]);

    // Move pickRandomCoatForBreed above useMemo
    const pickRandomCoatForBreed = useCallback((breed, previousTargetUri = null, variantMap = storageVariantMap) => {
      const variants = variantMap[breed] || [];
      if (!variants.length) {
        return null;
      }

      const pickedVariant = weightedPick(variants, () => 1);
      if (!pickedVariant) {
        return null;
      }

      const chosenUri = pickImageUri(pickedVariant, previousTargetUri);
      return { ...pickedVariant, uri: chosenUri };
    }, [storageVariantMap]);

    const pickNextDecoy = useCallback(() => {
      if (!decoyVariants.length) return null;
      if (!decoyDeckRef.current.length) {
        decoyDeckRef.current = shuffle(decoyVariants);
      }
      return decoyDeckRef.current.pop() || null;
    }, [decoyVariants]);

    const buildQuestion = useCallback(({ commitRecent = false, playerLevel = playerProgressLevel, previousQuestion = null, forceNotHere = false } = {}) => {
      // Generate quiz choices and pick a target
      const questionVariantMap = Object.fromEntries(
        Object.entries(catalogVariantMap).filter(([breedName]) => (
          isQuizBreedEligible(breedProgressRankByName[breedName], playerLevel, catalogVariantMap[breedName]?.[0]?.breedId, [...earlyBreedIds, ...ownedInRun.current])
        ))
      );
      const breedKeys = Object.keys(questionVariantMap).filter(Boolean);
      if (breedKeys.length < MIN_BREEDS_PER_QUESTION) {
        return { choices: [], targetIndex: -1 };
      }

      // Prevent breed repeats: exclude breeds in recentBreedsRef
      const availableBreeds = breedKeys.filter(
        (b) => !recentBreedsRef.current.includes(b)
      );
      // If not enough, allow repeats
      const pickFrom = availableBreeds.length >= (guided ? 1 : MIN_BREEDS_PER_QUESTION)
        ? availableBreeds
        : breedKeys;

      // Pick a real breed as the target. Decoys behave as the coat variants of
      // one pseudo-breed, so that pseudo-breed has the same distractor odds as
      // any individual real breed and can never become the correct answer.
      // An absent encounter is not a completed breed identification. Keep its
      // target through consecutive Not Here answers, including preloaded rounds.
      const retainedBreed = previousQuestion?.isAbsent ? previousQuestion.targetBreed : null;
      const targetBreed = retainedBreed && questionVariantMap[retainedBreed]?.length
        ? retainedBreed : shuffle(pickFrom)[0];
      const targetVariant = pickRandomCoatForBreed(targetBreed, null, questionVariantMap);
      if (!targetVariant) {
        return { choices: [], targetIndex: -1 };
      }

      const targetChoice = {
        ...targetVariant,
        breed: targetBreed,
        id: targetVariant.id || `${targetBreed}_target`,
        coat_id: targetVariant.coat_id,
      };
      const distractorBreedPool = breedKeys.filter((breed) => breed !== targetBreed);
      const decoyQuestionChance = playerLevel < 10 ? 0.50 : playerLevel < 20 ? 0.33 : 0.20;
      const includeDecoy = !guided && decoyVariants.length > 0 && Math.random() < decoyQuestionChance;
      const realDistractorCount = (MIN_BREEDS_PER_QUESTION - 1) - (includeDecoy ? 1 : 0);

      const pickedDistractorBreeds = shuffle(distractorBreedPool)
        .slice(0, realDistractorCount);
      if (includeDecoy) pickedDistractorBreeds.push(DECOY_BREED_KEY);
      const distractors = pickedDistractorBreeds.map((breed, index) => {
        if (breed === DECOY_BREED_KEY) {
          return pickNextDecoy();
        }

        const variant = pickRandomCoatForBreed(breed, null, questionVariantMap);
        if (!variant) return null;
        return {
          ...variant,
          breed,
          id: variant.id || `${breed}_distractor_${index}`,
          coat_id: variant.coat_id,
        };
      }).filter(Boolean);

      if (distractors.length < MIN_BREEDS_PER_QUESTION - 1) {
        return { choices: [], targetIndex: -1 };
      }

      // Shuffle the complete set so decoys and real breeds have equal odds of
      // appearing in every grid position.
      const choices = shuffle([...distractors, targetChoice]);
      const targetIdx = choices.indexOf(targetChoice);

      // Update recent breeds
      if (commitRecent && targetBreed) {
        recentBreedsRef.current = [
          ...recentBreedsRef.current.slice(-9),
          targetBreed,
        ];
      }

      return withExploration({ choices, targetIndex: targetIdx, targetBreed }, {
        enabled: !guided && eligibleTier(playerLevel) >= 3,
        forceAbsent: forceNotHere || (notHereTutorialNeeded && !previousQuestion?.isNotHereIntroduction),
        previousQuestion,
        replacements: () => shuffle(distractorBreedPool).filter(breed => !pickedDistractorBreeds.includes(breed))
          .map(breed => pickRandomCoatForBreed(breed, null, questionVariantMap)),
      });
    }, [breedProgressRankByName, catalogVariantMap, decoyVariants, earlyBreedIds, guided, notHereTutorialNeeded, pickNextDecoy, pickRandomCoatForBreed, playerProgressLevel]);

    const [activeQuestion, setActiveQuestion] = useState({ choices: [], targetIndex: -1 });
    const preparedNextQuestionRef = useRef(null);
    const preparingQuestionRef = useRef(null);
    const [photoRetry, setPhotoRetry] = useState(null);
    const [notHerePhotoAttempt, setNotHerePhotoAttempt] = useState(0);
    const [answerSaveRetry, setAnswerSaveRetry] = useState(null);
    const answerSaveAttemptRef = useRef(false);

    useEffect(() => {
      if (activeQuestion.choices.length || Object.keys(storageVariantMap).length < MIN_BREEDS_PER_QUESTION) {
        return;
      }

      let cancelled = false;
      const first = buildQuestion({ commitRecent: false });
      preloadQuestionImages(first).then(question => {
        if (cancelled) return;
        if (question.targetBreed) recentBreedsRef.current = [...recentBreedsRef.current.slice(-9), question.targetBreed];
        setActiveQuestion(question);
      }).catch(() => {
        if (!cancelled) setLocalQuizNotice('Could not load the first quiz photos. Please reopen the quiz to retry.');
      });
      return () => { cancelled = true; };
    }, [activeQuestion.choices.length, buildQuestion, storageVariantMap]);

    const notHereTour = useFeatureTour({ uid: tutorialUid, feature: 'notHere', enabled: !guided && notHereTutorialNeeded && activeQuestion.explorationEnabled });
    // Keep gameplay blocked by the pending tutorial, but let the reward inbox
    // finish Tier 3 unlock rewards before admitting the tutorial modal.
    // Receipts stay unpresented until the entire tier flow is acknowledged.
    const notHereWaitingForRewards = syncState.receipts.some(receipt => !receipt.presented);
    const notHereWaitingForTierRewards = modern && !trainerFlow.tierThreeRewardsComplete;
    const notHereReconcileOwner = useRef(null);
    useEffect(() => {
      if (!notHereTour.active || !notHereWaitingForTierRewards || notHereWaitingForRewards
        || !isQuizFocused || !appActive || notHereReconcileOwner.current === tutorialUid) return;
      // A restored session may have no receipt left to hand off the pending
      // tier. Resume its existing flow; never skip directly to the tutorial.
      notHereReconcileOwner.current = tutorialUid;
      void flushTrainerTiers().then(complete => {
        if (!complete) notHereReconcileOwner.current = null;
      }).catch(error => {
        notHereReconcileOwner.current = null;
        console.warn('[QUIZ] Could not resume rewards before Not Here tutorial', error);
      });
    }, [notHereTour.active, notHereWaitingForTierRewards, notHereWaitingForRewards, isQuizFocused, appActive, tutorialUid, flushTrainerTiers]);
    // The reward acknowledgement can arrive while the current question still
    // carries its pre-unlock eligibility. Show the option without replacing it.
    const explorationEnabled = !guided && Boolean(activeQuestion.explorationEnabled || trainerFlow.tierThreeRewardsComplete);
    const explorationGridStyle = explorationEnabled && compactQuizViewport
      ? { maxWidth: Math.min(600, Math.max(220, quizScreenHeight - quizInsets.top - quizInsets.bottom - 310)) } : null;
    const { choices, targetIndex } = activeQuestion || { choices: [], targetIndex: -1 };

    const prepareNextQuestion = useCallback(async (playerLevel = playerProgressLevel) => {
      const session = streakSessionRef.current;
      // A level-up or newly discovered dog need not change the playable pool.
      // Keep already decoded photos unless eligibility actually changes.
      const owned = [...earlyBreedIds, ...ownedInRun.current];
      const forceNotHere = notHereUnlockQuestion.current.remaining > 0;
      if (forceNotHere) playerLevel = Math.max(5, playerLevel);
      const poolKey = String(forceNotHere) + ':' + String(notHereTutorialNeeded) + ':' + String(eligibleTier(playerLevel) >= 3) + JSON.stringify(Object.keys(catalogVariantMap).filter(name =>
        isQuizBreedEligible(breedProgressRankByName[name], playerLevel, catalogVariantMap[name]?.[0]?.breedId, owned)
      ).sort());
      let task = preparingQuestionRef.current;
      if (!task || task.questionKey !== activeQuestion || task.poolKey !== poolKey || task.catalog !== catalogVariantMap || task.session !== session) {
        task = { questionKey: activeQuestion, poolKey, catalog: catalogVariantMap, session, question: buildQuestion({ playerLevel, previousQuestion: activeQuestion, forceNotHere }), promise: null };
        preparingQuestionRef.current = task;
      }
      if (!task.promise) {
        task.promise = preloadQuestionImages(task.question).catch(() => {
          task.promise = null; // A visible Retry reuses this question, not its reward.
          return null;
        });
      }
      const next = await task.promise;
      if (!guidedMountedRef.current || session !== streakSessionRef.current || preparingQuestionRef.current !== task) return null;
      preparedNextQuestionRef.current = next;
      return next;
    }, [activeQuestion, breedProgressRankByName, buildQuestion, catalogVariantMap, earlyBreedIds, notHereTutorialNeeded, playerProgressLevel]);

    // Every timeout owns its timers. Never schedule effects from a state updater:
    // React may invoke updater functions more than once.
    useEffect(() => {
      if (timer > 0) { timeoutSoundPlayedRef.current = false; setShowTimesUp(false); timesUpAnim.setValue(0); return; }
      if (!choices.length || (!activeQuestion.isAbsent && targetIndex < 0) || livesRef.current <= 0) return;
      const timers = [];
      let cancelled = false;
      const session = streakSessionRef.current;
      const current = () => !cancelled && guidedMountedRef.current && session === streakSessionRef.current;
      const later = (fn, ms) => { const id = setTimeout(() => { if (current()) fn(); }, ms); timers.push(id); };
      const cleanup = () => { cancelled = true; timers.forEach(clearTimeout); timesUpAnim.stopAnimation(); };
      timeoutCleanupRef.current = cleanup;
      if (!timeoutSoundPlayedRef.current) {
        timeoutSoundPlayedRef.current = true;
        playSoundEffect(SFX.TIMES_UP);
        triggerHaptic(HAPTIC.HEAVY);
      }
      setShowTimesUp(true);
      timesUpAnim.setValue(0);
      RNAnimated.timing(timesUpAnim, { toValue: 1, duration: 500, useNativeDriver: false }).start();
      later(() => {
        RNAnimated.timing(timesUpAnim, { toValue: 0, duration: 1600, useNativeDriver: false })
          .start(({ finished }) => { if (finished && current()) setShowTimesUp(false); });
      }, 1600);
      later(() => {
        const remaining = Math.max(0, livesRef.current - 1);
        setLives(remaining);
        setHeartPulse(remaining);
        setHeartPulseColor('#FF0000');
        later(() => setHeartPulseColor('#8B0000'), 400);
        later(() => { setHeartPulse(null); setHeartPulseColor(null); }, 900);
        if (remaining > 0) later(() => setTimer(30), 1050);
      }, 2300);
      return cleanup;
    }, [timer, choices, targetIndex, activeQuestion.isAbsent, timesUpAnim]);
  // (moved above)
  const [score, setScore] = useState(0);
  // Track selected correct card, and wrong guesses
  const [selected, setSelected] = useState(null); // selected correct card
    // Answer handoff may already have finished behind the unlock reward. Replace
    // that unplayed question as well as forcing the following prepared question.
    useEffect(() => {
      if (guided || !trainerFlow.tierThreeRewardsComplete || trainerFlow.blocked
        || notHereUnlockQuestion.current.remaining <= 0 || activeQuestion.isNotHereIntroduction
        || !activeQuestion.choices.length || selected || transitioning || !isQuizFocused) return;
      let cancelled = false;
      setNotHereQuestionLoading(true);
      preparingQuestionRef.current = null;
      preparedNextQuestionRef.current = null;
      const question = buildQuestion({ playerLevel: Math.max(5, playerProgressLevel), forceNotHere: true });
      preloadQuestionImages(question).then(ready => {
        if (cancelled) return;
        notHereUnlockQuestion.current.remaining = Math.max(0, notHereUnlockQuestion.current.remaining - 1);
        setActiveQuestion(ready);
        setTimer(30);
        setNotHereQuestionLoading(false);
      }).catch(() => {
        if (!cancelled) setPhotoRetry(() => () => { setPhotoRetry(null); setNotHerePhotoAttempt(value => value + 1); });
      });
      return () => {
        cancelled = true;
        setNotHereQuestionLoading(false);
      };
    }, [guided, trainerFlow.tierThreeRewardsComplete, trainerFlow.blocked, activeQuestion, selected, transitioning, isQuizFocused, buildQuestion, playerProgressLevel, notHerePhotoAttempt]);


  const [wrongGuesses, setWrongGuesses] = useState([]); // array of dog ids guessed wrong

  // Clear wrongGuesses at the beginning of each new question
  useEffect(() => {
    setWrongGuesses([]);
    setFailedImageIds({});
    setImageRetryCounts({});
    // Log userUnlocks state after every question
  }, [questionIndex]);

  const [newUnlock, setNewUnlock] = useState(null);
  const [newCoatActuallyUnlocked, setNewCoatActuallyUnlocked] = useState(false);
  // Remove unlock banner state
  // const [showNewCoatUnlocked, setShowNewCoatUnlocked] = useState(false);
  // Remove global reward animation state
  const [progressionReward, setProgressionReward] = useState(null);
  const progressionRewardLockRef = useRef(null);
  const [xpFeedbackBusy, setXpFeedbackBusy] = useState(false);
  const [rankPopupActive, setRankPopupActive] = useState(false);
  const [coatNotification, setCoatNotification] = useState(null);
  const [mascotCelebration, setMascotCelebration] = useState(0);
  const celebrateMascot = useCallback(() => setMascotCelebration(value => value + 1), []);
  const rewardAnswerAnchor = useRef(null);
  const rewardMascotRef = useRef(null);
  const starterIdentity = useRef(null);
  const finishCoatNotification = useCallback(reward => {
    setCoatNotification(current => current === reward ? null : current);
    reward.onComplete();
  }, []);
  const [canDismissProgressionReward, setCanDismissProgressionReward] = useState(false);
  const progressionRewardTimeoutRef = useRef(null);
  const progressionRewardDelayRef = useRef(null);
  const progressionRewardSequenceTimeoutsRef = useRef([]);
  const progressionRewardDismissRef = useRef(null);
  const quizFeedbackTimeoutsRef = useRef([]);
  const unlockToastOpacity = useRef(new RNAnimated.Value(0)).current;
  const unlockToastTranslateY = useRef(new RNAnimated.Value(24)).current;
  const unlockToastScale = useRef(new RNAnimated.Value(0.95)).current;
  const [localQuizNotice, setLocalQuizNotice] = useState(null);
  const [isLocalQuizLoading, setIsLocalQuizLoading] = useState(true);
  const [missingLocalImageNotice, setMissingLocalImageNotice] = useState(null);
  // Duplicate declaration removed
  const [lives, setLives] = useState(3);
  const livesRef = useRef(lives);
  livesRef.current = lives;
  const tutorial = useQuizTutorial({
    uid: authState.user?.uid,
    onboarding: guided ? null : onboarding,
    blocked: notHereTour.active || trainerFlow.blocked || !isQuizFocused || transitioning || Boolean(progressionReward) || rankPopupActive || Boolean(tierCelebration) || showTimesUp || showExitConfirm || isLeavingToHome || isLocalQuizLoading,
    ended: showGameOver || lives === 0,
  });
  const { request: requestTutorial, dismiss: dismissTutorial } = tutorial;

  const showCoachmarkBackdrop = isQuizFocused && !showExitConfirm && !isLeavingToHome
    && !progressionReward && !rankPopupActive && !tierCelebration && !guidedComplete && !savingGuided
    && Boolean(getQuizTutorialTip({ flag: tutorial.active, message: guided ? guidedMessage : null, anchorBottom: coachmarkAnchorBottom, viewportHeight: quizScreenHeight }));
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(measureCoachmarkAnchor);
    return () => cancelAnimationFrame(frame);
  }, [guidedMessage, measureCoachmarkAnchor, tutorial.active]);

  useEffect(() => {
    if (!guided || guidedInitializedRef.current || !onboarding) return;
    if (!shouldOfferGuidedTutorial(onboarding)) {
      router.replace('/quiz');
      return;
    }
    guidedInitializedRef.current = true;
    guidedAccountRef.current = authState.user?.uid;
    const count = Math.min(2, Math.max(0, Number(onboarding.guidedTutorialCorrectAnswers) || 0));
    streakRef.current = count;
    setScore(count);
    setQuestionIndex(count);
    setGuidedMessage(getGuidedQuestionMessage(count));
    setGuidedPhase('question');
    setGuidedReady(true);
  }, [authState.user?.uid, guided, onboarding, router]);

  useEffect(() => {
    if (guided && authState.checked && (!authState.user || (guidedInitializedRef.current && guidedAccountRef.current !== authState.user.uid))) {
      router.replace('/');
    }
  }, [authState.checked, authState.user, guided, modern, router]);

  useEffect(() => {
    if (choices.length !== MIN_BREEDS_PER_QUESTION || notHereTour.active || firstQuizTour.active || guided || !sessionReady || trainerFlow.blocked || !isQuizFocused || !appActive || selected || transitioning || progressionReward || rankPopupActive || tierCelebration || showExitConfirm || showGameOver || lives <= 0 || showTimesUp || timer <= 0 || timerPaused || tutorial.active) return undefined;
    const interval = setInterval(() => {
      if (!answerBusyRef.current && !progressionRewardLockRef.current) setTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [choices.length, notHereTour.active, firstQuizTour.active, guided, sessionReady, trainerFlow.blocked, isQuizFocused, appActive, selected, transitioning, progressionReward, rankPopupActive, tierCelebration, showExitConfirm, showGameOver, lives, showTimesUp, timer, timerPaused, tutorial.active]);

  // Decode one question while the player considers the current answers. The
  // preparation cache still invalidates for changed level, ownership or session.
  useEffect(() => {
    if (guided || !sessionReady || !isQuizFocused || !appActive || selected || transitioning || showGameOver || lives <= 0 || choices.length !== MIN_BREEDS_PER_QUESTION) return;
    return scheduleQuizPreparation(() => { void prepareNextQuestion(); });
  }, [guided, sessionReady, isQuizFocused, appActive, selected, transitioning, showGameOver, lives, choices.length, prepareNextQuestion]);

  const previousWarningTimerRef = useRef(timer);
  const countdownScale = useRef(new RNAnimated.Value(1)).current;
  useEffect(() => {
    const previous = previousWarningTimerRef.current;
    previousWarningTimerRef.current = timer;
    countdownScale.setValue(1);
    // Consume each downward crossing even while blocked, so resuming cannot replay it.
    if (previous <= timer || (timer !== 10 && !(timer >= 1 && timer <= 5))) return;
    if (notHereTour.active || firstQuizTour.active || guided || timerPaused || tutorial.active || !isQuizFocused || selected || transitioning
      || lives <= 0 || showGameOver || showExitConfirm || progressionReward || rankPopupActive || tierCelebration) return;
    playSoundEffect(timer === 10 ? SFX.TIMER_WARNING : SFX.COUNTDOWN_TICK);
    if (timer === 10 || timer === 5) triggerHaptic(HAPTIC.LIGHT);
    if (timer <= 5 && !gameOverReduceMotion) {
      const animation = RNAnimated.sequence([
        RNAnimated.timing(countdownScale, { toValue: 1.03, duration: 120, useNativeDriver: true }),
        RNAnimated.timing(countdownScale, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]);
      animation.start();
      return () => animation.stop();
    }
  }, [notHereTour.active, firstQuizTour.active, countdownScale, gameOverReduceMotion, guided, isQuizFocused, lives, progressionReward, rankPopupActive, selected, showExitConfirm, showGameOver, tierCelebration, timer, timerPaused, transitioning, tutorial.active]);

  useEffect(() => {
    if (!isLocalQuizLoading && choices.length && questionIndex === 0 && !selected && lives > 0) {
      requestTutorial('hasSeenQuestionTutorial');
    }
  }, [choices.length, isLocalQuizLoading, lives, onboarding, questionIndex, requestTutorial, selected]);

  useEffect(() => {
    if (lives < 3 && lives > 0) requestTutorial('hasSeenLivesTutorial', 750);
    if (lives === 0 && authState.user?.uid) {
      completeFirstQuizOnboarding(authState.user.uid).catch((error) => console.warn('Could not save first quiz completion', error));
    }
  }, [authState.user?.uid, lives, requestTutorial]);

  useEffect(() => {
    if (isQuizFocused && !showGameOver && lives > 0 && !isLocalQuizLoading && (activeQuestion.isAbsent || choices[targetIndex]) && choices.length === MIN_BREEDS_PER_QUESTION && sessionReady && !trainerFlow.blocked) {
      void startQuizMusic();
    }
  }, [isQuizFocused, showGameOver, lives, isLocalQuizLoading, choices, targetIndex, activeQuestion.isAbsent, sessionReady, trainerFlow.blocked]);
  useEffect(() => {
    if (!isQuizFocused) void stopQuizMusic();
  }, [isQuizFocused]);
  useEffect(() => () => { void stopQuizMusic(); }, []);
  const [heartPulse, setHeartPulse] = useState(null); // index of heart to pulse
  const [heartPulseColor, setHeartPulseColor] = useState(null); // color for pulsing heart
  const heartShakeX = useRef(new RNAnimated.Value(0)).current;
  const [failedImageIds, setFailedImageIds] = useState({});
  const [imageRetryCounts, setImageRetryCounts] = useState({});
  const handleQuizImageError = useCallback((choice, attempt, event) => {
    if (attempt < 2) {
      setImageRetryCounts(previous => previous[choice.id] === attempt + 1 ? previous : { ...previous, [choice.id]: attempt + 1 });
      return;
    }
    console.warn('Quiz image failed after retries', { breed: choice.breed, coat: choice.coat, filename: choice.imgFilename, error: event?.error || event?.nativeEvent?.error });
    setFailedImageIds(previous => previous[choice.id] ? previous : { ...previous, [choice.id]: true });
  }, []);
  const dailyQuizBonusHandledRef = useRef(false);

  useEffect(() => {
    if (heartPulse == null) {
      heartShakeX.setValue(0);
      return undefined;
    }

    heartShakeX.stopAnimation();
    heartShakeX.setValue(0);
    RNAnimated.sequence([
      RNAnimated.timing(heartShakeX, { toValue: -5, duration: 28, useNativeDriver: true }),
      RNAnimated.timing(heartShakeX, { toValue: 6, duration: 32, useNativeDriver: true }),
      RNAnimated.timing(heartShakeX, { toValue: -4, duration: 28, useNativeDriver: true }),
      RNAnimated.timing(heartShakeX, { toValue: 4, duration: 28, useNativeDriver: true }),
      RNAnimated.timing(heartShakeX, { toValue: 0, duration: 34, useNativeDriver: true }),
    ]).start();

    return () => {
      heartShakeX.stopAnimation();
      heartShakeX.setValue(0);
    };
  }, [heartPulse, heartShakeX]);

  const addSessionProgressReward = useCallback((reward, rewardEvents = []) => {
    const xpAwarded = Math.max(0, Number(reward?.xpAwarded) || 0);
    const endTotalXP = Math.max(0, Number(reward?.totalXP) || 0);
    const startTotalXP = Math.max(0, endTotalXP - xpAwarded);

    setSessionXpEarned((earned) => earned + xpAwarded);
    setSessionXpRange((range) => ({
      startTotalXP: Number.isFinite(range.startTotalXP)
        ? range.startTotalXP
        : startTotalXP,
      endTotalXP: Math.max(range.endTotalXP || 0, endTotalXP),
    }));

    if (rewardEvents.length) {
      setSessionRewardEvents((currentEvents) => [...currentEvents, ...rewardEvents]);
    }
  }, []);

  useEffect(() => {
    if (guided) return;
    for (const receipt of syncState.receipts) {
      if (receipt.operation.runId !== quizRunId || handledReceiptsRef.current.has(receipt.operation.id)) continue;
      handledReceiptsRef.current.add(receipt.operation.id);
      if (receipt.operation.kind === 'attempt') continue;
      addSessionProgressReward(receipt.reward, confirmedQuizEvents(receipt, catalogVariantMap));
      if (receipt.operation.kind === 'answer') {
        requestTutorial('hasSeenXpTutorial', 850);
        if (receipt.reward.streakBonusXP > 0) requestTutorial('hasSeenStreakTutorial', 1000);
        if (receipt.reward.isNewBreed || receipt.reward.newlyUnlockedCoats?.length) requestTutorial('hasSeenDiscoveryTutorial', 850);
      }
    }
  }, [guided, syncState.receipts, quizRunId, catalogVariantMap, addSessionProgressReward, requestTutorial]);

  // Finalization is the tail of the same outbox, so this receipt cannot exist
  // until every earlier answer committed. Never show a guessed personal record.
  const finalizedRunRef = useRef(null);
  const [adRewardsSettledRun, setAdRewardsSettledRun] = useState(null);
  useEffect(() => {
    if (guided || lives > 0 || !authState.user || replayInFlightRef.current) return;
    const receipt = syncState.receipts.find(item => item.operation.id === quizRunId + ':finish');
    if (!receipt) {
      if (syncState.error) setResultSaveState('error');
      return;
    }
    const personalBest = quizPersonalBest(receipt.reward);
    setHighScore(personalBest.highScore);
    setIsNewHighScore(personalBest.isNewHighScore);
    if (!gameOverSummaryFinished) {
      setResultSaveState('confirmed');
      return;
    }
    if (finishingRunRef.current === quizRunId || finalizedRunRef.current === quizRunId) return;
    finishingRunRef.current = quizRunId;
    const uid = authState.user.uid;
    const current = () => !replayInFlightRef.current && guidedMountedRef.current && activeQuizRunRef.current === quizRunId && auth.currentUser?.uid === uid;
    const runReceipts = syncState.receipts.filter(item => item.operation.runId === quizRunId);
    void (async () => {
      try {
        for (const item of runReceipts) {
          if (!current()) return;
          if (!item.reward.legendaryBreedIds?.length || item.legendaryPresented) continue;
          if (!(await trainerFlow.celebrateLegendary(item.reward.legendaryBreedIds, uid))) return;
          await quizSync.acknowledgeLegendary(uid, item.operation.id);
        }
        if (!current()) return;
        const lastReward = [...runReceipts].reverse().find(item => Number.isFinite(item.reward.level))?.reward;
        if (lastReward) {
          const tierUnlocks = [...new Map(runReceipts.flatMap(item => item.reward.tierUnlocks || []).map(tier => [tier.unlockLevel, tier])).values()];
          if (!(await showTierUnlocks({ ...lastReward, tierUnlocks, isNewBreed: runReceipts.some(item => item.reward.isNewBreed) }))) return;
          if (!current()) return;
          setPlayerProgressLevel(lastReward.level);
        }
        finalizedRunRef.current = quizRunId;
        setResultSaveState('saved');
        if (runReceipts.some(item => item.reward.isNewBreed || item.reward.didCompleteBreed)) {
          // This check no longer delays an answer, and runs once per completed run.
          const pending = await reconcileEndgameMilestones(uid, { afterProgressChange: true });
          if (current() && pending.length) { router.replace('/endgame'); return; }
        }
        if (current()) setAdRewardsSettledRun(quizRunId);
      } catch (error) {
        if (current() && finalizedRunRef.current !== quizRunId) setResultSaveState('error');
        if (__DEV__) console.warn('Quiz result confirmation deferred', error?.code || error?.message);
      } finally { if (finishingRunRef.current === quizRunId) finishingRunRef.current = null; }
    })();
  }, [guided, lives, authState.user, quizRunId, syncState.receipts, syncState.error, resultSaveAttempt, trainerFlow, showTierUnlocks, router, gameOverSummaryFinished, replayStarting]);

  const finishGameOverRewardFlow = useCallback(() => {
    const uid = authState.user?.uid;
    if (uid) {
      // The run summary has now presented every confirmed discovery and level.
      // A single local acknowledgement prevents replaying them on Home.
      void quizSync.acknowledgeRun(uid, quizRunId).then(() => {
        if (activeQuizRunRef.current === quizRunId && guidedMountedRef.current) setGameOverSummaryFinished(true);
      }).catch(() => { if (activeQuizRunRef.current === quizRunId && guidedMountedRef.current) setResultSaveState('error'); });
    } else setGameOverSummaryFinished(true);
    if (sessionRewardEvents.some((event) => event.type === 'rank')) {
      requestTutorial('hasSeenRankTutorial', 500);
    }
    setGameOverActionsReady((isReady) => {
      if (isReady) return isReady;
      RNAnimated.timing(buttonsOpacity, {
        toValue: 1,
        duration: gameOverReduceMotion ? 100 : 370,
        easing: GAME_OVER_REWARD_EASING,
        useNativeDriver: true,
      }).start();
      return true;
    });
  }, [authState.user?.uid, quizRunId, buttonsOpacity, gameOverReduceMotion, requestTutorial, sessionRewardEvents]);

  const completeGameOverReveal = useCallback(() => {
    if (!showGameOver) return;
    gameOverSequenceTimeoutsRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
    gameOverSequenceTimeoutsRef.current = [];
    gameOverScoreCounterRef.current?.stopAnimation();
    if (gameOverScoreCounterRef.current && gameOverScoreListenerRef.current != null) {
      gameOverScoreCounterRef.current.removeListener(gameOverScoreListenerRef.current);
    }
    gameOverScoreCounterRef.current = null;
    gameOverScoreListenerRef.current = null;
    scoreOpacity.setValue(1);
    scoreScale.setValue(1);
    bestStreakOpacity.setValue(1);
    highScoreOpacity.setValue(1);
    highScoreScale.setValue(1);
    buttonsOpacity.setValue(1);
    setDisplayedFinalScore(score);
    setShowHighScore(true);
    setGameOverRewardVisible(true);
    setGameOverActionsReady(true);
    setGameOverSkipSignal((value) => value + 1);
  }, [bestStreakOpacity, buttonsOpacity, highScoreOpacity, highScoreScale, score, scoreOpacity, scoreScale, showGameOver]);

  const adResultsBlockers = Object.entries({
    'sign-in': !authState.user,
    'first-quiz onboarding': !onboarding?.hasCompletedFirstQuiz,
    'guided tutorial': guided,
    'screen focus': !isQuizFocused,
    'app backgrounded': !appActive,
    'Game Over not visible': !showGameOver,
    'reward summary': !gameOverSummaryFinished,
    'results buttons': !gameOverActionsReady,
    'result sync': resultSaveState !== 'saved',
    'milestone checks': adRewardsSettledRun !== quizRunId,
    'trainer celebration': trainerFlow.blocked,
    'progression reward': Boolean(progressionReward),
    'rank celebration': rankPopupActive,
    'tier celebration': Boolean(tierCelebration),
    'XP feedback': xpFeedbackBusy,
    'coat notification': Boolean(coatNotification),
    'tutorial hint': Boolean(tutorial.active),
    'first-quiz tour': firstQuizTour.active,
    'Not Here introduction': notHereTour.active,
    'exit confirmation': showExitConfirm,
    'leaving results': isLeavingToHome,
  }).filter(([, blocked]) => blocked).map(([label]) => label).join(', ');
  const transitionFromResults = useInterstitialTransition({
    runId: quizRunId,
    completed: !guided && lives === 0,
    focused: isQuizFocused,
    uid: authState.user?.uid,
    safe: !adResultsBlockers,
    blockedReason: adResultsBlockers,
  });

  const showProgressionReward = useCallback((reward, duration, delay = 280, onComplete) => {
    if (progressionRewardTimeoutRef.current) {
      clearTimeout(progressionRewardTimeoutRef.current);
      progressionRewardTimeoutRef.current = null;
    }
    if (progressionRewardDelayRef.current) {
      clearTimeout(progressionRewardDelayRef.current);
      progressionRewardDelayRef.current = null;
    }
    progressionRewardSequenceTimeoutsRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
    progressionRewardSequenceTimeoutsRef.current = [];
    progressionRewardDismissRef.current = null;
    setCanDismissProgressionReward(false);

    const hasNewCoat = Array.isArray(reward?.newlyUnlockedCoats) && reward.newlyUnlockedCoats.length > 0;
    const rewardKind = reward?.didCompleteBreed
      ? 'complete'
      : reward?.isNewBreed
        ? 'breed'
        : hasNewCoat
          ? 'coat'
          : null;
    const rankUps = Array.isArray(reward?.rankUps) ? reward.rankUps : [];
    const highestRank = rankUps[rankUps.length - 1];
    const displayReward = highestRank
      ? { ...reward, ...highestRank, level: highestRank.minLevel, rewardKind: 'rank' }
      : rewardKind
        ? { ...reward, rewardKind }
        : null;

    if (!displayReward) {
      progressionRewardLockRef.current = null;
      setProgressionReward(null);
      unlockToastOpacity.setValue(0);
      unlockToastTranslateY.setValue(24);
      unlockToastScale.setValue(0.95);
      const completionId = setTimeout(() => onComplete?.(), delay);
      progressionRewardSequenceTimeoutsRef.current.push(completionId);
      return;
    }

    // Lock before the delayed reveal or React render; old card handlers read
    // this ref too. A replaced popup cannot release the new popup's lock.
    const rewardToken = {};
    progressionRewardLockRef.current = rewardToken;
    const playRewardFeedback = (nextReward, visibleDuration) => {
      if (progressionRewardLockRef.current !== rewardToken) return;
      const rewardType = getUnlockRewardType(nextReward);
      const animationProfile = rewardType === 'rank'
        ? { startY: 12, startScale: 0.62, peakScale: 1.13, enter: 270, friction: 5, tension: 170, exitScale: 0.9 }
        : rewardType === 'complete'
        ? { startY: 14, startScale: 0.58, peakScale: 1.16, enter: 285, friction: 4.5, tension: 175, exitScale: 0.9 }
        : rewardType === 'combined' || rewardType === 'breed'
          ? { startY: 8, startScale: 0.78, peakScale: 1.08, enter: 215, friction: 6, tension: 150, exitScale: 0.94 }
          : { startY: 4, startScale: 0.9, peakScale: 1.025, enter: 155, friction: 8, tension: 130, exitScale: 0.97 };
      progressionRewardDelayRef.current = null;
      if (rewardType === 'rank') {
        triggerHaptic(HAPTIC.RANK_UNLOCK);
      } else if (rewardType === 'complete') {
        triggerHaptic(HAPTIC.SUCCESS);
      }
      setProgressionReward(nextReward);
      unlockToastOpacity.setValue(0);
      unlockToastTranslateY.setValue(animationProfile.startY);
      unlockToastScale.setValue(animationProfile.startScale);
      const dismissReward = () => {
        if (progressionRewardLockRef.current !== rewardToken) return;
        if (!progressionRewardDismissRef.current) return;
        progressionRewardDismissRef.current = null;
        setCanDismissProgressionReward(false);
        if (progressionRewardTimeoutRef.current) {
          clearTimeout(progressionRewardTimeoutRef.current);
          progressionRewardTimeoutRef.current = null;
        }
        RNAnimated.parallel([
          RNAnimated.timing(unlockToastOpacity, {
            toValue: 0,
            duration: rewardType === 'coat' ? 165 : rewardType === 'rank' ? 230 : 210,
            easing: RNEasing.in(RNEasing.cubic),
            useNativeDriver: true,
          }),
          RNAnimated.timing(unlockToastTranslateY, {
            toValue: -4,
            duration: rewardType === 'coat' ? 165 : 190,
            easing: RNEasing.in(RNEasing.cubic),
            useNativeDriver: true,
          }),
          RNAnimated.timing(unlockToastScale, {
            toValue: animationProfile.exitScale,
            duration: rewardType === 'coat' ? 165 : 190,
            easing: RNEasing.in(RNEasing.cubic),
            useNativeDriver: true,
          }),
        ]).start(({ finished }) => {
          if (!finished || progressionRewardLockRef.current !== rewardToken) return;
          progressionRewardLockRef.current = null;
          setProgressionReward(null);
          onComplete?.();
        });
      };
      progressionRewardDismissRef.current = dismissReward;

      RNAnimated.parallel([
        RNAnimated.timing(unlockToastOpacity, {
          toValue: 1,
          duration: animationProfile.enter,
          easing: RNEasing.out(RNEasing.cubic),
          useNativeDriver: true,
        }),
        RNAnimated.timing(unlockToastTranslateY, {
          toValue: 0,
          duration: animationProfile.enter + 25,
          easing: RNEasing.out(RNEasing.cubic),
          useNativeDriver: true,
        }),
        RNAnimated.sequence([
          RNAnimated.timing(unlockToastScale, {
            toValue: animationProfile.peakScale,
            duration: animationProfile.enter,
            easing: RNEasing.out(RNEasing.cubic),
            useNativeDriver: true,
          }),
          RNAnimated.spring(unlockToastScale, {
            toValue: 1,
            friction: animationProfile.friction,
            tension: animationProfile.tension,
            useNativeDriver: true,
          }),
        ]),
      ]).start(({ finished }) => {
        if (!finished) return;
        if (rewardType === 'rank') {
          RNAnimated.sequence([
            RNAnimated.timing(unlockToastScale, { toValue: 1.035, duration: 180, useNativeDriver: true }),
            RNAnimated.timing(unlockToastScale, { toValue: 1, duration: 220, useNativeDriver: true }),
          ]).start();
          setCanDismissProgressionReward(true);
          return;
        }
        if (nextReward.isNewBreed || rewardType === 'breed' || rewardType === 'combined' || rewardType === 'complete') {
          setCanDismissProgressionReward(true);
          return;
        }
        progressionRewardTimeoutRef.current = setTimeout(dismissReward, visibleDuration);
      });
    };

    const rewardType = getUnlockRewardType(displayReward);
    const visibleDuration = typeof duration === 'number'
      ? duration
      : rewardType === 'rank'
        ? 3500
        : rewardType === 'complete'
          ? 2600
          : rewardType === 'combined' || rewardType === 'breed'
            ? 2400
            : 3000;
    const revealId = setTimeout(() => {
      progressionRewardSequenceTimeoutsRef.current = progressionRewardSequenceTimeoutsRef.current
        .filter((storedTimeoutId) => storedTimeoutId !== revealId);
      playRewardFeedback(displayReward, visibleDuration);
    }, delay);
    progressionRewardSequenceTimeoutsRef.current.push(revealId);
  }, [unlockToastOpacity, unlockToastScale, unlockToastTranslateY]);

  const completionContext = useRef(null);
  completionContext.current = { uid: authState.user?.uid, runId: quizRunId, focused: isQuizFocused, lives, showGameOver };
  const presentCollectionCompletion = useCallback(async receipt => {
    const before = completionContext.current;
    if (!before?.uid || !before.focused || before.lives <= 0 || before.showGameOver || receipt.operation.runId !== before.runId) return;
    const pending = await reconcileEndgameMilestones(before.uid, { afterProgressChange: true });
    const current = completionContext.current;
    if (pending.includes('doggydexComplete') && current.uid === before.uid && auth.currentUser?.uid === before.uid
      && current.runId === before.runId && current.focused && current.lives > 0 && !current.showGameOver) {
      router.push({ pathname: '/endgame', params: { resumeQuiz: '1' } });
    }
  }, [router]);

  const presentStarterBonus = useCallback((receipt, onComplete) => {
    setCoatNotification({
      id: receipt.operation.id + ':starter', kind: 'starter', bonusXP: receipt.reward.starterBonusXP,
      answerAnchor: rewardAnswerAnchor.current?.id === receipt.operation.id ? rewardAnswerAnchor.current : null,
      coats: [{ name: 'Starter Bonus' }], onComplete,
    });
  }, []);
  const presentConfirmedDiscovery = useCallback((receipt, onComplete) => {
    const { reward, operation } = receipt;
    const variants = catalogVariantMap[operation.answer.breedName] || [];
    const coats = (reward.newlyUnlockedCoats || []).map(id => variants.find(coat => String(coat.id) === String(id)));
    const image = coats.find(Boolean) || variants.find(coat => String(coat.id) === String(operation.answer.answeredCoatId)) || variants[0];
    if (reward.isNewBreed) {
      setCoatNotification({
        id: operation.id, kind: 'breed', breedName: operation.answer.breedName,
        answerAnchor: rewardAnswerAnchor.current?.id === operation.id ? rewardAnswerAnchor.current : null,
        coats: [{ name: operation.answer.breedName, imageSource: image ? getQuizImageSource(image) : undefined }],
        onComplete: reward.didCompleteBreed ? () => {
          // A one-coat breed still earns its separate collection completion.
          playSoundEffect(SFX.BREED_COMPLETE);
          showProgressionReward({ ...reward, isNewBreed: false, rankUps: [],
            breedName: operation.answer.breedName, breedId: operation.answer.breedId,
            breedImageSource: image ? getQuizImageSource(image) : undefined,
            newlyUnlockedCoatLabels: coats.map((coat, index) => coat?.coatDisplayName || coat?.coat || reward.newlyUnlockedCoats[index]),
          }, undefined, 0, onComplete);
        } : onComplete,
      });
      return;
    }
    if (!reward.isNewBreed && !reward.didCompleteBreed && coats.length) {
      setCoatNotification({
        id: operation.id,
        breedName: operation.answer.breedName,
        answerAnchor: rewardAnswerAnchor.current?.id === operation.id ? rewardAnswerAnchor.current : null,
        coats: coats.map((coat, index) => ({
          name: formatCoatLabel(coat?.coatDisplayName || coat?.coat || reward.newlyUnlockedCoats[index]),
          imageSource: coat ? getQuizImageSource(coat) : undefined,
        })),
        onComplete,
      });
      return;
    }
    if (reward.didCompleteBreed) playSoundEffect(SFX.BREED_COMPLETE);
    showProgressionReward({
      ...reward,
      // Rank and tier celebrations retain their separate presentation flows.
      rankUps: [],
      breedName: operation.answer.breedName,
      breedId: operation.answer.breedId,
      breedImageSource: image ? getQuizImageSource(image) : undefined,
      newlyUnlockedCoatLabels: coats.map((coat, index) => coat?.coatDisplayName || coat?.coat || reward.newlyUnlockedCoats[index]),
    }, undefined, 0, onComplete);
  }, [catalogVariantMap, showProgressionReward]);

  useEffect(() => () => {
    progressionRewardLockRef.current = null;
    if (progressionRewardTimeoutRef.current) {
      clearTimeout(progressionRewardTimeoutRef.current);
    }
    if (progressionRewardDelayRef.current) {
      clearTimeout(progressionRewardDelayRef.current);
    }
    progressionRewardSequenceTimeoutsRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
    progressionRewardSequenceTimeoutsRef.current = [];
    progressionRewardDismissRef.current = null;
    gameOverSequenceTimeoutsRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
    gameOverSequenceTimeoutsRef.current = [];
    quizFeedbackTimeoutsRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
    quizFeedbackTimeoutsRef.current = [];
    scoreFeedbackAnimation.current?.stop();
    scorePulseAnim.stopAnimation();
    scoreFlashAnim.stopAnimation();
  }, [scoreFlashAnim, scorePulseAnim]);

  // Show game over modal when lives reach zero
  useEffect(() => {
    if (lives > 0) { resultSaveRunRef.current = -1; return; }
    if (lives === 0) {
      if (resultSaveRunRef.current === resultSaveAttempt) return;
      resultSaveRunRef.current = resultSaveAttempt;
      const firstPresentation = !gameOverSoundPlayedRef.current;
      if (firstPresentation) {
        gameOverSoundPlayedRef.current = true;
        finishQuizMusic();
        playSoundEffect(SFX.GAME_OVER);
      }
      setTimerPaused(true); // Pause the timer when out of lives
      if (firstPresentation) {
      // Reset opacities before showing modal
      scoreOpacity.setValue(0);
      scoreScale.setValue(gameOverReduceMotion ? 1 : 0.96);
      bestStreakOpacity.setValue(0);
      highScoreOpacity.setValue(0);
      highScoreScale.setValue(0.94);
      buttonsOpacity.setValue(0);
      modalOpacity.setValue(0);
      modalTranslateY.setValue(14);
      setDisplayedFinalScore(0);
      setShowHighScore(false);
      setGameOverRewardVisible(false);
      setGameOverActionsReady(false);
        const scheduleGameOverStep = (callback, delay) => {
          const timeoutId = setTimeout(callback, delay);
          gameOverSequenceTimeoutsRef.current.push(timeoutId);
        };
        scheduleGameOverStep(() => {
          setShowGameOver(true);
          setGameOverActionsReady(false);
          buttonsOpacity.setValue(0);
          modalScale.setValue(gameOverReduceMotion ? 1 : 0.98);
          modalOpacity.setValue(0);
          modalTranslateY.setValue(gameOverReduceMotion ? 0 : 14);
          RNAnimated.parallel([
            RNAnimated.timing(modalOpacity, { toValue: 1, duration: gameOverReduceMotion ? 80 : 300, easing: GAME_OVER_REWARD_EASING, useNativeDriver: true }),
            RNAnimated.timing(modalTranslateY, { toValue: 0, duration: gameOverReduceMotion ? 80 : 320, easing: RNEasing.bezier(0.25, 0.1, 0.25, 1), useNativeDriver: true }),
            RNAnimated.timing(modalScale, { toValue: 1, duration: gameOverReduceMotion ? 80 : 320, easing: RNEasing.bezier(0.25, 0.1, 0.25, 1), useNativeDriver: true }),
          ]).start();
          const scoreCounter = new RNAnimated.Value(0);
          const listenerId = scoreCounter.addListener(({ value }) => setDisplayedFinalScore(Math.round(value)));
          gameOverScoreCounterRef.current = scoreCounter;
          gameOverScoreListenerRef.current = listenerId;
          scheduleGameOverStep(() => {
            RNAnimated.timing(scoreOpacity, { toValue: 1, duration: gameOverReduceMotion ? 80 : 300, useNativeDriver: true }).start();
            RNAnimated.timing(scoreScale, { toValue: 1, duration: gameOverReduceMotion ? 80 : 420, easing: GAME_OVER_REWARD_EASING, useNativeDriver: true }).start();
            RNAnimated.timing(scoreCounter, { toValue: score, duration: gameOverReduceMotion ? 100 : 900, easing: GAME_OVER_REWARD_EASING, useNativeDriver: false })
              .start(({ finished }) => {
                scoreCounter.removeListener(listenerId);
                if (gameOverScoreCounterRef.current === scoreCounter) gameOverScoreCounterRef.current = null;
                if (gameOverScoreListenerRef.current === listenerId) gameOverScoreListenerRef.current = null;
                if (finished) setDisplayedFinalScore(score);
              });
            triggerHaptic(HAPTIC.LIGHT);
          }, gameOverReduceMotion ? 30 : 630);
          scheduleGameOverStep(() => {
            bestStreakOpacity.setValue(1);
            setShowHighScore(true);
          }, gameOverReduceMotion ? 150 : 1560);
          scheduleGameOverStep(() => {
            setGameOverRewardVisible(true);
            setGameOverActionsReady(true);
            RNAnimated.timing(buttonsOpacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
          }, gameOverReduceMotion ? 220 : 1740);
        }, gameOverReduceMotion ? 0 : 20);
      }
      setResultSaveState('saving');
      const user = auth.currentUser;
      if (user) {
        void quizSync.enqueue({
          id: quizRunId + ':finish', uid: user.uid, runId: quizRunId, kind: 'finish',
          expectedCorrectCount: score,
          createdAt: Date.now(), trainerSession: modern ? currentTrainerQuiz(user.uid) : null,
        }).then(() => quizSync.wake(user.uid)).catch(() => { if (activeQuizRunRef.current === quizRunId && guidedMountedRef.current) setResultSaveState('error'); });
      } else { setHighScore(0); setIsNewHighScore(false); setResultSaveState('saved'); }

    }
  }, [quizRunId, modern, resultSaveAttempt, addSessionProgressReward, bestStreak, bestStreakOpacity, buttonsOpacity, gameOverReduceMotion, highScoreOpacity, highScoreScale, lives, modalOpacity, modalScale, modalTranslateY, score, scoreOpacity, scoreScale, showProgressionReward, showTierUnlocks]);

  // Animate high score fade-in when showHighScore becomes true
  useEffect(() => {
    if (showHighScore) {
      if (isNewHighScore && !highScoreSoundPlayedRef.current) {
        highScoreSoundPlayedRef.current = true;
        playSoundEffect(SFX.HIGH_SCORE); triggerHaptic(HAPTIC.SUCCESS);
      }
      RNAnimated.parallel([
        RNAnimated.timing(highScoreOpacity, {
          toValue: 1,
          duration: gameOverReduceMotion ? 80 : 250,
          useNativeDriver: true,
        }),
        RNAnimated.sequence([
          RNAnimated.timing(highScoreScale, {
            toValue: isNewHighScore ? 1.04 : 1,
            duration: gameOverReduceMotion ? 80 : 210,
            easing: GAME_OVER_REWARD_EASING,
            useNativeDriver: true,
          }),
          RNAnimated.spring(highScoreScale, {
            toValue: 1,
            friction: 7,
            tension: 120,
            useNativeDriver: true,
          }),
        ]),
      ]).start();
    } else {
      highScoreOpacity.setValue(0);
      highScoreScale.setValue(0.94);
    }
  }, [gameOverReduceMotion, highScoreOpacity, highScoreScale, isNewHighScore, showHighScore]);

  // Listen for auth state changes and set local user state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (requiresEmailVerification(user)) {
        // The root Stack.Protected guard owns verification navigation.
        return;
      }
      setAuthState((prev) => {
        const next = { checked: true, user };
        return next;
      });
    });
    return () => unsubscribe();
  }, [router]);

  useEffect(() => {
    if (!authState.checked || !authState.user || auth.currentUser?.uid !== authState.user.uid) return undefined;
    let isCancelled = false;

    async function loadStorageVariants() {
      setIsLocalQuizLoading(true);
      setLocalQuizNotice(null);
      setMissingLocalImageNotice(null);

      const user = authState.user;
      clearTrainerQuiz();
      // Observe rejection immediately, but don't hold up first-photo decoding
      // while the callable establishes the authoritative run.
      const sessionOutcome = (modern && user ? startTrainerQuiz(user.uid) : Promise.resolve(null))
        .then(session => ({ session }), error => ({ error }));
      const [[coatsSnapshot, breedsSnapshot], playerData] = await Promise.all([
        prepareQuizCatalog(),
        loadQuizPlayerData(user?.uid, modern),
      ]);

      if (isCancelled || auth.currentUser?.uid !== user?.uid) {
        return;
      }

      const breedNameById = new Map();
      const savedUserData = playerData.profile;
      if (Number.isFinite(savedUserData.totalXP)) {
        setSessionXpRange(range => Number.isFinite(range.startTotalXP) ? range : {
          startTotalXP: savedUserData.totalXP, endTotalXP: savedUserData.totalXP,
        });
      }
      starterIdentity.current = { uid: user?.uid, profile: savedUserData };
      if (!guided && needsFirstDiscovery(savedUserData)) {
        router.replace('/first-discovery');
        return;
      }
      const progressRankByBreedName = {};
      quizBreedMetadataRef.current = [];
      breedsSnapshot.docs.forEach((breedDoc) => {
        const data = breedDoc.data() || {};
        const breedId = typeof data.breed_id === 'string' ? data.breed_id.trim() : breedDoc.id;
        const breedName = typeof data.breed_name === 'string' ? data.breed_name.trim() : '';

        if (breedId && breedName) {
          breedNameById.set(breedId, breedName);
          quizBreedMetadataRef.current.push({ id: breedId, name: breedName, rank: getBreedProgressRank(data) });
          progressRankByBreedName[breedName] = guided ? getBreedProgressRank(data) : confirmedQuizUnlockLevel(breedId, savedUserData, getBreedProgressRank(data));
        }
      });
      const savedEarlyBreedIds = guided ? [] : getIndividuallyEligibleBreedIds(savedUserData, playerData.records);
      setEarlyBreedIds(savedEarlyBreedIds);
      const recalculatedProgress = getLevelProgress(savedUserData.totalXP);
      const savedLevel = recalculatedProgress.level;
      lastTierCheckRef.current = modern
        ? reconciledQuizTier(user?.uid, savedUserData, eligibleTier(savedLevel))
        : null;

      if (!modern && !guided && user && (
        Number(savedUserData.level) !== recalculatedProgress.level
        || savedUserData.trainerRank !== recalculatedProgress.rank
      )) {
        await setDoc(doc(db, 'users', user.uid), {
          level: recalculatedProgress.level,
          trainerRank: recalculatedProgress.rank,
        }, { merge: true });
      }

      const coatsWithImageFiles = (await mapQuizCatalog(coatsSnapshot.docs, (coatDoc) => {
          // Six photo slots share one collectible identity. Firestore flags opt
          // photos in; the installed build must also contain the matching asset.
          const data = coatDoc.data() || {};
          const breedId = typeof data.breed_id === 'string' ? data.breed_id.trim() : '';
          const imgFilename = typeof data.img_filename === 'string' ? data.img_filename.trim() : '';
          const imgTwoFilename = typeof data.img_two_filename === 'string' ? data.img_two_filename.trim() : '';
          const imgThreeFilename = typeof data.img_three_filename === 'string' ? data.img_three_filename.trim() : '';
          const imgFourFilename = typeof data.img_four_filename === 'string' ? data.img_four_filename.trim() : '';
          const imgFiveFilename = typeof data.img_five_filename === 'string' ? data.img_five_filename.trim() : '';
          const imgSixFilename = typeof data.img_six_filename === 'string' ? data.img_six_filename.trim() : '';
          const imageExists = !!data.image_exists;
          const imageTwoExists = !!data.image_two_exists;
          const imageThreeExists = !!data.image_three_exists;
          const imageFourExists = !!data.image_four_exists;
          const imageFiveExists = !!data.image_five_exists;
          const imageSixExists = !!data.image_six_exists;

          if (!breedId || !imgFilename || !imageExists) {
            return null;
          }

          const breedNameFromDoc = typeof data.breed_name === 'string' ? data.breed_name.trim() : '';
          const colorName = [data.color_name, data.coat_color, data.coat]
            .find((value) => typeof value === 'string' && value.trim())
            ?.trim() || '';
          const coatName = typeof data.coat_name === 'string' ? data.coat_name.trim() : '';
          const coatId = typeof data.coat_id === 'number' ? data.coat_id : undefined;

          const breedLabel = breedNameFromDoc || breedNameById.get(breedId) || toTitleCaseFromId(breedId);
          const coatLabel = colorName || coatName || coatDoc.id;

          return {
            id: coatDoc.id,
            breed: breedLabel,
            breedId,
            coat: coatLabel,
            coatDisplayName: colorName,
            imgFilename,
            imgTwoFilename,
            imgThreeFilename,
            imgFourFilename,
            imgFiveFilename,
            imgSixFilename,
            imageTwoExists,
            imageThreeExists,
            imageFourExists,
            imageFiveExists,
            imageSixExists,
            coat_id: coatId,
          };
        }, () => isCancelled)).filter(Boolean);

      const unavailableFilenames = new Set();
      const resolveImageSource = (filename) => {
        if (!filename) return null;
        const localAsset = getLocalImgAsset(filename);
        if (!localAsset) unavailableFilenames.add(filename);
        return localAsset;
      };

      const resolvedVariants = (await mapQuizCatalog(coatsWithImageFiles, (variant) => {
          const primaryAsset = resolveImageSource(variant.imgFilename);
          const secondaryAsset = variant.imageTwoExists
            ? resolveImageSource(variant.imgTwoFilename)
            : null;
          const tertiaryAsset = variant.imageThreeExists
            ? resolveImageSource(variant.imgThreeFilename)
            : null;
          const fourthAsset = variant.imageFourExists
            ? resolveImageSource(variant.imgFourFilename)
            : null;
          const fifthAsset = variant.imageFiveExists
            ? resolveImageSource(variant.imgFiveFilename)
            : null;
          const sixthAsset = variant.imageSixExists
            ? resolveImageSource(variant.imgSixFilename)
            : null;

          if (!primaryAsset) return null;

          // Older builds can lack newly published alternates. Skip those slots
          // while retaining the primary photo and the coat's existing identity.

          const images = [primaryAsset, secondaryAsset, tertiaryAsset, fourthAsset, fifthAsset, sixthAsset].filter(Boolean);

          return {
            ...variant,
            uri: primaryAsset,
            images,
          };
        }, () => isCancelled)).filter(Boolean);

      if (isCancelled) {
        return;
      }

      const variantsByBreed = indexVariantsByBreed(resolvedVariants);
      setCatalogVariantMap(variantsByBreed);
      setBreedProgressRankByName(progressRankByBreedName);
      setPlayerProgressLevel(savedLevel);

      const unlockableCoatsByBreed = {};
      Object.entries(variantsByBreed).forEach(([breedName, variants]) => {
        const breedId = variants[0]?.breedId;
        if (!breedId) return;
        unlockableCoatsByBreed[breedId] = [...variants]
          .sort((left, right) => (left.coat_id ?? Number.MAX_SAFE_INTEGER) - (right.coat_id ?? Number.MAX_SAFE_INTEGER))
          .map((variant) => variant.id);
      });
      setCatalogCoatIdsByBreed(unlockableCoatsByBreed);

      const availableBreeds = Object.keys(variantsByBreed).filter((breedName) => (
        isQuizBreedEligible(progressRankByBreedName[breedName], savedLevel, variantsByBreed[breedName]?.[0]?.breedId, savedEarlyBreedIds)
      ));

      if (unavailableFilenames.size > 0) {
        const missingList = [...unavailableFilenames];
        const preview = missingList.slice(0, 8).join(', ');
        const suffix = missingList.length > 8 ? ` (+${missingList.length - 8} more)` : '';
        setMissingLocalImageNotice(`Unavailable coat images: ${preview}${suffix}`);
      }

      if (availableBreeds.length < MIN_BREEDS_PER_QUESTION) {
        setLocalQuizNotice(
          `Quiz setup incomplete (${availableBreeds.length}/${MIN_BREEDS_PER_QUESTION} breeds ready from ${resolvedVariants.length} coats with available images).`
        );
      } else {
        setLocalQuizNotice(null);
      }

      const outcome = await sessionOutcome;
      if (isCancelled) return;
      if (outcome.error) throw outcome.error;
      if (outcome.session) { setRecordsEligible(outcome.session.eligible); setSessionReady(true); }
      setIsLocalQuizLoading(false);
    }

    loadStorageVariants().catch((error) => {
      console.warn('Failed to load quiz options from Firestore/local image map', error);
      if (isCancelled) {
        return;
      }

      setCatalogVariantMap({});
      setCatalogCoatIdsByBreed({});
      const errorCode = typeof error?.code === 'string' ? error.code : null;
      setLocalQuizNotice(
        errorCode
          ? `Quiz setup failed (${errorCode}). Check coats.image_exists/img_filename and bundled img files.`
          : 'Quiz setup failed. Check coats.image_exists/img_filename and bundled img files.'
      );
      setIsLocalQuizLoading(false);
    });

    return () => {
      isCancelled = true;
    };
  }, [authState.checked, authState.user, guided, modern, router]);

  // Track last 10 breeds to prevent repeats (already declared earlier)
  // const recentBreedsRef = useRef([]); // Removed duplicate

  const targetDog = activeQuestion.targetChoice || (targetIndex >= 0 ? choices[targetIndex] : null);
  // A wrong guess (including a timeout) must not give away a retryable question.
  const revealCorrectAnswer = Boolean(lives <= 0 || selected && isCorrectExplorationAnswer(activeQuestion, selected.id));

  useLayoutEffect(() => {
    if (!targetDog) return;

    // The loading splash already provides the route entrance. Reveal the first
    // complete question immediately so there is no second fade through an
    // empty or partially populated grid as the splash unmounts.
    if (!hasShownInitialQuestionRef.current) {
      hasShownInitialQuestionRef.current = true;
      quizEntranceOpacity.stopAnimation();
      quizEntranceTranslateY.stopAnimation();
      quizEntranceOpacity.setValue(1);
      quizEntranceTranslateY.setValue(0);
      cardEntranceAnims.forEach((anim) => {
        anim.opacity.stopAnimation();
        anim.translateY.stopAnimation();
        anim.opacity.setValue(1);
        anim.translateY.setValue(0);
      });
      return;
    }

    if (skipNextCardEntranceRef.current || gameOverReduceMotion) {
      skipNextCardEntranceRef.current = false;
      quizEntranceOpacity.setValue(1);
      quizEntranceTranslateY.setValue(0);
      cardEntranceAnims.forEach((anim) => {
        anim.opacity.setValue(1);
        anim.translateY.setValue(0);
      });
      return;
    }

    quizEntranceOpacity.setValue(0);
    quizEntranceTranslateY.setValue(18);
    cardEntranceAnims.forEach((anim) => {
      anim.opacity.setValue(0);
      anim.translateY.setValue(14);
    });

    RNAnimated.parallel([
      RNAnimated.timing(quizEntranceOpacity, {
        toValue: 1,
        duration: 230,
        easing: RNEasing.out(RNEasing.cubic),
        useNativeDriver: true,
      }),
      RNAnimated.timing(quizEntranceTranslateY, {
        toValue: 0,
        duration: 230,
        easing: RNEasing.out(RNEasing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    RNAnimated.stagger(
      26,
      cardEntranceAnims.map((anim) => (
        RNAnimated.parallel([
          RNAnimated.timing(anim.opacity, {
            toValue: 1,
            duration: 220,
            easing: RNEasing.out(RNEasing.cubic),
            useNativeDriver: true,
          }),
          RNAnimated.timing(anim.translateY, {
            toValue: 0,
            duration: 220,
            easing: RNEasing.out(RNEasing.cubic),
            useNativeDriver: true,
          }),
        ])
      ))
    ).start();
  }, [cardEntranceAnims, questionIndex, quizEntranceOpacity, quizEntranceTranslateY, targetDog, gameOverReduceMotion]);

  async function continueGuidedTutorial() {
    if (guidedContinueBusyRef.current || savingGuided || !isQuizFocused) return;
    if (guidedMessage?.next) {
      setGuidedMessage(guidedMessage.next);
      return;
    }
    if (guidedPhase === 'intro') {
      setGuidedMessage(null);
      setGuidedPhase('question');
      return;
    }
    if (guidedPhase === 'retry') {
      answerBusyRef.current = false;
      setSelected(null);
      // Keep rejected choices marked and guarded throughout this question.
      setTransitioning(false);
      setGuidedMessage(null);
      setGuidedPhase('question');
      return;
    }
    if (guidedPhase !== 'result') return;
    guidedContinueBusyRef.current = true;
    setSavingGuided(true);
    try {
      const uid = authState.user?.uid;
      if (!uid || auth.currentUser?.uid !== uid) throw new Error('Account changed');
      const count = streakRef.current;
      await saveGuidedTutorialProgress(uid, count);
      if (!guidedMountedRef.current || auth.currentUser?.uid !== uid) return;
      if (count === 3) {
        if ([1, 2].includes(onboarding?.firstDiscoveryVersion)) {
          router.replace('/first-discovery');
          return;
        }
        setGuidedMessage(null);
        setGuidedComplete(true);
        return;
      }
      if (!(await prepareNextQuestion())) throw new Error('Could not load the next photos.');
      if (!guidedMountedRef.current || auth.currentUser?.uid !== uid) return;
      setGuidedPhase('question');
      setGuidedMessage(getGuidedQuestionMessage(count));
      setPendingNext(true);
    } catch (error) {
      console.warn('Could not save guided tutorial', { code: error?.code });
      if (guidedMountedRef.current) setGuidedMessage((message) => ({ ...message, body: 'Could not save progress. Check your connection and retry.', actionLabel: 'Retry' }));
    } finally {
      guidedContinueBusyRef.current = false;
      if (guidedMountedRef.current) setSavingGuided(false);
    }
  }

  function presentGuidedResult(count) {
    setGuidedPhase('result');
    setGuidedMessage(getGuidedResultMessage(count));
  }

  async function handlePick(dog) {
    if (notHereQuestionLoading) return;
    if (notHereTour.active || progressionRewardLockRef.current) return;
    if (!sessionReady || trainerFlow.blocked || !isQuizFocused || !appActive || answerBusyRef.current || progressionReward || rankPopupActive || tierCelebration || showExitConfirm || showGameOver || showTimesUp) return;
    if (firstQuizTour.active) { if (firstQuizTour.step === 1) firstQuizTour.next(); return; }
    if (guided && (!guidedReady || guidedMessage || guidedComplete || !isQuizFocused)) return;
    if (!targetDog || selected || lives === 0 || transitioning || timer === 0) return;
    dismissTutorial();
    // Claim synchronously before React renders or any async progression writes.
    if (answerGuardRef.current.question !== activeQuestion) {
      answerGuardRef.current = { question: activeQuestion, correct: false, wrong: new Set() };
    }
    const guard = answerGuardRef.current;
    if (guard.correct || guard.wrong.has(dog.id) || guard.wrong.size >= lives + wrongGuesses.length) return;
    // If already guessed this wrong dog, do nothing
    if (wrongGuesses.includes(dog.id)) return;

    answerBusyRef.current = true;
    const sequence = answerSequence.current.begin();
    setHeartPulse(null);
    setHeartPulseColor(null);
    if (isCorrectExplorationAnswer(activeQuestion, dog.id)) {
      guard.correct = true;
      const isFirstAttempt = guard.wrong.size === 0;
      const answerId = doc(firestoreCollection(db, 'users')).id;
      rewardAnswerAnchor.current = { id: answerId, question: activeQuestion, card: answerCardRefs.current.get(dog.id) };
      const nextStreak = guided
        ? getGuidedAnswerResult(streakRef.current, true).streak
        : streakRef.current + 1;
      streakRef.current = nextStreak;
      setBestStreak((best) => Math.max(best, nextStreak));
      const streakBonusXP = getStreakBonusXP(nextStreak);
      playSoundEffect(SFX.CORRECT);
      if (activeQuestion.isAbsent) triggerHaptic(HAPTIC.SUCCESS);
      const correctFeedbackEndsAt = Date.now() + 650;
      // Measure the selected card before the existing question transition starts.
      // Unlock-specific card messaging still uses the existing newUnlock logic below.
      {
        if (!guided || nextStreak > 1) {
          xpRewardRef.current?.show(answerCardRefs.current.get(dog.id), {
            streak: nextStreak,
            milestoneAnchor: rewardMascotRef.current,
            // Immediate feedback uses the same rules as the persisted award.
            bonusXP: guided || auth.currentUser ? streakBonusXP : 0,
            starterBonusXP: !activeQuestion.isAbsent && !guided && auth.currentUser?.uid && starterIdentity.current?.uid === auth.currentUser.uid ? getStarterBonusXP(starterIdentity.current.profile, targetDog.breedId) : 0,
          });
        }
        setScore((s) => s + 1);
        scoreFeedbackAnimation.current?.stop();
        scorePulseAnim.stopAnimation();
        scoreFlashAnim.stopAnimation();
        scoreFeedbackAnimation.current = RNAnimated.parallel([
          RNAnimated.sequence([
            RNAnimated.timing(scorePulseAnim, {
              toValue: 1,
              duration: 115,
              easing: RNEasing.out(RNEasing.cubic),
              useNativeDriver: true,
            }),
            RNAnimated.timing(scorePulseAnim, {
              toValue: 0,
              duration: 190,
              easing: RNEasing.inOut(RNEasing.cubic),
              useNativeDriver: true,
            }),
          ]),
          RNAnimated.sequence([
            RNAnimated.timing(scoreFlashAnim, {
              toValue: 1,
              duration: 30,
              easing: RNEasing.out(RNEasing.quad),
              useNativeDriver: true,
            }),
            RNAnimated.delay(230),
            RNAnimated.timing(scoreFlashAnim, {
              toValue: 0,
              duration: 90,
              easing: RNEasing.inOut(RNEasing.quad),
              useNativeDriver: true,
            }),
          ]),
        ]);
        scoreFeedbackAnimation.current.start();
        // Wait for progression storage to confirm whether this exact coat unlocked.
        setNewUnlock(null);
        setNewCoatActuallyUnlocked(false);
      }

      // --- THEN all other animations/state updates ---
      setTimerPaused(true);
      setSelected(dog);
      setTransitioning(true);

      const waitForAnswerFeedback = () => sequence.wait(correctFeedbackEndsAt - Date.now());
      const advanceQuestion = async (level) => {
        setPhotoRetry(null);
        const next = await prepareNextQuestion(level);
        if (!sequence.active()) return;
        if (!next) {
          setPhotoRetry(() => () => { void advanceQuestion(level); });
          return; // Leave all four old photos rendered while a retry is offered.
        }
        if (sequence.advance()) setPendingNext(true);
      };
      if (guided) {
        scheduleGuided(() => {
          if (nextStreak === 2) {
            showProgressionReward({
              practice: true, isNewBreed: true, breedName: targetDog.breed, breedId: targetDog.breedId,
              breedImageSource: getQuizImageSource(targetDog),
              newlyUnlockedCoats: [targetDog.id], newlyUnlockedCoatLabels: [targetDog.coat || 'New coat'],
              rankUps: [],
            }, 650, 0, () => presentGuidedResult(nextStreak));
          } else presentGuidedResult(nextStreak);
        }, 300);
        return;
      }
      void prepareNextQuestion();
      // Only the local durable append gates this handoff. Firebase runs in the
      // application-owned worker, including after this screen is unmounted.
      const user = auth.currentUser;
      const operation = user ? {
        id: answerId, uid: user.uid, runId: quizRunId, kind: 'answer', trackStats: true, createdAt: Date.now(),
        trainerSession: modern ? currentTrainerQuiz(user.uid) : null,
        answer: {
          breedId: targetDog.breedId || targetDog.breed_id || targetDog.breed,
          breedName: targetDog.breed,
          availableCoatIds: catalogCoatIdsByBreed[targetDog.breedId || targetDog.breed_id || targetDog.breed]
            || (storageVariantMap[targetDog.breed] || []).map(variant => variant.id),
          isAbsent: activeQuestion.isAbsent === true, answeredCoatId: targetDog.id, correctStreak: nextStreak, isFirstAttempt,
        },
      } : null;
      const saveAnswer = async () => {
        if (answerSaveAttemptRef.current) return;
        answerSaveAttemptRef.current = true;
        setAnswerSaveRetry(null);
        try {
          if (operation) {
            if (modern && !operation.trainerSession) throw Error('Quiz session unavailable.');
            await quizSync.enqueue(operation);
          }
          if (!(await waitForAnswerFeedback())) return;
          await advanceQuestion();
        } catch (error) {
          // A local disk failure is different from being offline: keep the
          // current answer recoverable until it has actually reached storage.
          if (sequence.active()) setAnswerSaveRetry(() => saveAnswer);
          console.warn('Could not store quiz answer locally', error?.code || error?.message);
        } finally { answerSaveAttemptRef.current = false; }
      };
      void saveAnswer();
    } else {
      guard.wrong.add(dog.id);
      const applyWrongAnswer = () => {
      playSoundEffect(SFX.WRONG);
      triggerHaptic(HAPTIC.MEDIUM);
      if (!guided) resetAnswerStreak();
      setWrongGuesses((prev) => [...prev, dog.id]);

      setWrongAnimatedCardId(dog.id);
      wrongShakeX.setValue(0);
      wrongBorderOpacity.setValue(0);

      // 0-120ms: shake card, ~80ms: start red border fade-in.
      void sequence.wait(80).then(active => {
        if (!active) return;
        RNAnimated.timing(wrongBorderOpacity, {
          toValue: 1,
          duration: 70,
          useNativeDriver: true,
        }).start();
      });

      RNAnimated.sequence([
        RNAnimated.timing(wrongShakeX, { toValue: -7, duration: 30, useNativeDriver: true }),
        RNAnimated.timing(wrongShakeX, { toValue: 7, duration: 30, useNativeDriver: true }),
        RNAnimated.timing(wrongShakeX, { toValue: -5, duration: 25, useNativeDriver: true }),
        RNAnimated.timing(wrongShakeX, { toValue: 5, duration: 25, useNativeDriver: true }),
        RNAnimated.timing(wrongShakeX, { toValue: 0, duration: 30, useNativeDriver: true }),
      ]).start(() => {
        void sequence.wait(20).then(active => {
          if (!active) return;
          setWrongAnimatedCardId(null);
          answerBusyRef.current = false;
        });
      });

      if (guided) {
        setTransitioning(true);
        scheduleGuided(() => {
          // Offer another attempt without revealing the answer.
          setGuidedPhase('retry');
          setGuidedMessage({
            title: 'No worries!',
            body: "Tutorial answers don't cost lives. Try again!",
            actionLabel: 'Try again',
          });
        }, 300);
        return;
      }
      setHeartPulse(lives - 1); // pulse the heart that will be lost
      if (lives === 1) {
        // Last heart: skip color transition
        setHeartPulseColor('#FF0000');
        void sequence.wait(200).then(active => {
          if (!active) return;
          setHeartPulse(null);
          setHeartPulseColor(null);
        }); // very quick or no delay
      } else {
        setHeartPulseColor('#FF0000');
        void sequence.wait(400).then(active => { if (active) setHeartPulseColor('#8B0000'); }); // slower fade
        void sequence.wait(900).then(active => {
          if (!active) return;
          setHeartPulse(null);
          setHeartPulseColor(null);
        });
      }
      setLives((l) => Math.max(0, l - 1));
      setTimer(30); // Reset timer on wrong answer
      };
      const user = auth.currentUser;
      if (guided || !user) { applyWrongAnswer(); return; }
      setTimerPaused(true);
      const operation = { id: doc(firestoreCollection(db, 'users')).id, uid: user.uid, runId: quizRunId,
        kind: 'attempt', createdAt: Date.now(), trainerSession: modern ? currentTrainerQuiz(user.uid) : null };
      const saveWrongAnswer = async () => {
        if (answerSaveAttemptRef.current) return;
        answerSaveAttemptRef.current = true;
        setAnswerSaveRetry(null);
        try {
          await quizSync.enqueue(operation);
          if (sequence.active()) { setTimerPaused(false); applyWrongAnswer(); }
        } catch (error) {
          if (sequence.active()) setAnswerSaveRetry(() => saveWrongAnswer);
          console.warn('Could not store quiz attempt locally', error?.message);
        } finally { answerSaveAttemptRef.current = false; }
      };
      void saveWrongAnswer();
    }
  }

  const finishQuestionEntrance = useCallback(() => {
    answerBusyRef.current = false;
    setTransitioning(false);
    setTimerPaused(false);
  }, []);

  // Consume the request before starting animations; catalog changes cannot replay it.
  useEffect(() => {
    if (!pendingNext) { pendingConsumedRef.current = false; return; }
    if (!pendingConsumedRef.current) {
      pendingConsumedRef.current = true;
      setPendingNext(false);
      const nextQuestion = preparedNextQuestionRef.current;
      if (nextQuestion?.choices?.length !== MIN_BREEDS_PER_QUESTION) return;
      playSoundEffect(SFX.PAGE_TURN);
      if (nextQuestion.targetBreed) recentBreedsRef.current = [...recentBreedsRef.current.slice(-9), nextQuestion.targetBreed];
      preparingQuestionRef.current = null;
      preparedNextQuestionRef.current = null;
      skipNextCardEntranceRef.current = true;
      setSelected(null);
      setNewUnlock(null);
      setTimer(30); // Reset timer to 30
      setWrongGuesses([]);
      setWrongAnimatedCardId(null);
      setNewCoatActuallyUnlocked(false);
      wrongShakeX.stopAnimation();
      wrongShakeX.setValue(0);
      wrongBorderOpacity.stopAnimation();
      wrongBorderOpacity.setValue(0);
      if (nextQuestion.isNotHereIntroduction) notHereUnlockQuestion.current.remaining = Math.max(0, notHereUnlockQuestion.current.remaining - 1);
      questionEntranceRef.current = nextQuestion;
      setActiveQuestion(nextQuestion);
      setQuestionIndex((q) => q + 1);
    }
  }, [pendingNext, wrongBorderOpacity, wrongShakeX]);

  // Animate only after React commits the new prompt and four decoded sources.
  // Starting alongside setActiveQuestion could move the previous question first.
  useLayoutEffect(() => {
    if (questionEntranceRef.current !== activeQuestion) return;
    questionEntranceRef.current = null;
    if (gameOverReduceMotion) {
      gridSlideX.value = 0;
      finishQuestionEntrance();
      return;
    }
    gridSlideX.value = QUESTION_TRANSITION_DISTANCE;
    gridSlideX.value = withTiming(0, {
      duration: QUESTION_TRANSITION_DURATION,
      easing: QUESTION_TRANSITION_EASING,
    }, (finished) => {
      if (finished) runOnJS(finishQuestionEntrance)();
    });
  }, [activeQuestion, finishQuestionEntrance, gameOverReduceMotion, gridSlideX]);



  const goHomeWithSpinner = useCallback(async () => {
    if (leavingHomeRef.current) return;
    leavingHomeRef.current = true;
    setExitSaveError(null);
    setReplayError(null);
    setIsLeavingToHome(true);
    try {
      const uid = auth.currentUser?.uid;
      if (uid) await quizSync.flushPersistence(uid);
      if (!guidedMountedRef.current || auth.currentUser?.uid !== uid) {
        leavingHomeRef.current = false;
        if (guidedMountedRef.current) setIsLeavingToHome(false);
        return;
      }
      answerSequence.current.cancel();
      timeoutCleanupRef.current();
      streakSessionRef.current += 1;
      // Preserve the outgoing frame (including its dialog) until navigation replaces it.
      router.replace('/');
    } catch {
      if (showGameOver) {
        setReplayError('Could not save your progress. Tap Main Menu to retry.');
      } else {
        setExitSaveError('Could not save your progress. Please try leaving again.');
        setShowExitConfirm(true);
      }
      setIsLeavingToHome(false);
      leavingHomeRef.current = false;
    }
  }, [router, showGameOver]);

  const requestQuizExit = useCallback(() => {
    if (leavingHomeRef.current || showExitConfirm) return;
    const activeQuiz = sessionReady && !isLocalQuizLoading && !showGameOver && lives > 0 && !guidedComplete;
    if (confirmBeforeQuitting && activeQuiz) {
      setShowExitConfirm(true);
    } else {
      void goHomeWithSpinner();
    }
  }, [confirmBeforeQuitting, sessionReady, isLocalQuizLoading, showGameOver, lives, guidedComplete, showExitConfirm, goHomeWithSpinner]);

  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      requestQuizExit();
      return true;
    });
    return () => subscription.remove();
  }, [requestQuizExit]));

  async function handlePlayAgain() {
    if (replayInFlightRef.current || trainerFlow.blocked || progressionReward || rankPopupActive || tierCelebration) return;
    replayInFlightRef.current = true;
    setReplayStarting(true);
    setReplayError(null);
    timeoutCleanupRef.current();
    timesUpAnim.stopAnimation();
    timesUpAnim.setValue(0);
    setShowTimesUp(false);
    answerSequence.current.cancel();
    const restartingSession = ++streakSessionRef.current;
    let restartCommitted = false;
    try {
    const replayUid = auth.currentUser?.uid;
    // Only local durability gates replay. The app-owned FIFO finishes this run
    // before sending answers from the next one, using captured session IDs.
    if (replayUid) await quizSync.flushPersistence(replayUid);
    if (!guidedMountedRef.current || restartingSession !== streakSessionRef.current || auth.currentUser?.uid !== replayUid) return;
    // Keep the confirmed tier across a replay; account and tier changes are
    // still checked by showTierUnlocks before it skips any synchronization.
    if (modern) {
      setSessionReady(false); setSessionError(null);
      try { const run = await startTrainerQuiz(auth.currentUser.uid); if (!guidedMountedRef.current || restartingSession !== streakSessionRef.current) return; setRecordsEligible(run.eligible); setSessionReady(true); }
      catch (e) { if (guidedMountedRef.current && restartingSession === streakSessionRef.current) setSessionError(e.message); return; }
    }
    const nextRunId = doc(firestoreCollection(db, 'users')).id;
    activeQuizRunRef.current = nextRunId;
    restartCommitted = true;
    setQuizRunId(nextRunId);
    setResultSaveState('idle');
    gameOverSequenceTimeoutsRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
    gameOverSequenceTimeoutsRef.current = [];
    modalOpacity.stopAnimation();
    modalTranslateY.stopAnimation();
    modalScale.stopAnimation();
    scoreOpacity.stopAnimation();
    bestStreakOpacity.stopAnimation();
    highScoreOpacity.stopAnimation();
    buttonsOpacity.stopAnimation();
    scoreFeedbackAnimation.current?.stop();
    scorePulseAnim.stopAnimation();
    scoreFlashAnim.stopAnimation();
    quizFeedbackTimeoutsRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
    quizFeedbackTimeoutsRef.current = [];
    if (progressionRewardTimeoutRef.current) {
      clearTimeout(progressionRewardTimeoutRef.current);
      progressionRewardTimeoutRef.current = null;
    }
    if (progressionRewardDelayRef.current) {
      clearTimeout(progressionRewardDelayRef.current);
      progressionRewardDelayRef.current = null;
    }
    progressionRewardSequenceTimeoutsRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
    progressionRewardSequenceTimeoutsRef.current = [];
    dailyQuizBonusHandledRef.current = false;
    gameOverSoundPlayedRef.current = false;
    highScoreSoundPlayedRef.current = false;
    timeoutSoundPlayedRef.current = false;
    recentBreedsRef.current = [];
    preparedNextQuestionRef.current = null;
    preparingQuestionRef.current = null;
    setPhotoRetry(null);
    skipNextCardEntranceRef.current = false;
    setShowGameOver(false);
    setHighScore(null);
    setIsNewHighScore(false);
    setShowHighScore(false);
    setDisplayedFinalScore(0);
    setSessionXpEarned(0);
    setSessionXpRange(range => ({ startTotalXP: range.endTotalXP, endTotalXP: range.endTotalXP }));
    setSessionRewardEvents([]);
    setGameOverRewardVisible(false);
    setGameOverActionsReady(false);
    setGameOverSummaryFinished(false);
    setGameOverSkipSignal(0);
    setScore(0);
    cancelTierUnlocks();
    resetAnswerStreak();
    setBestStreak(0);
    answerSequence.current.cancel();
    cancelAnimation(gridSlideX);
    answerBusyRef.current = false;
    streakSessionRef.current += 1;
    answerGuardRef.current = { question: null, correct: false, wrong: new Set() };
    setLives(3);
    setQuestionIndex(0);
    setSelected(null);
    setWrongGuesses([]);
    setNewUnlock(null);
    progressionRewardLockRef.current = null;
    setProgressionReward(null);
    setCanDismissProgressionReward(false);
    setCoatNotification(null);
    progressionRewardDismissRef.current = null;
    unlockToastOpacity.stopAnimation();
    unlockToastTranslateY.stopAnimation();
    unlockToastScale.stopAnimation();
    setHeartPulse(null);
    setHeartPulseColor(null);
    setWrongAnimatedCardId(null);
    wrongShakeX.stopAnimation(); wrongShakeX.setValue(0);
    wrongBorderOpacity.stopAnimation(); wrongBorderOpacity.setValue(0);
    setNewCoatActuallyUnlocked(false);
    setXpFeedbackBusy(false);
    rewardAnswerAnchor.current = null;
    unlockToastOpacity.setValue(0);
    unlockToastTranslateY.setValue(24);
    unlockToastScale.setValue(0.95);
    setPendingNext(false);
    setTransitioning(false);
    setTimer(30);
    setTimerPaused(false); // Unpause the timer
    setActiveQuestion(buildQuestion({ commitRecent: true }));
    setQuestionIndex((q) => q + 1);
    } catch {
      if (guidedMountedRef.current && restartingSession === streakSessionRef.current) {
        setReplayError('Could not save on this device. Tap Play Again to retry.');
      }
    } finally {
      if (guidedMountedRef.current) setReplayStarting(false);
      if (!restartCommitted) replayInFlightRef.current = false;
    }
  }

  const [notHereAdmitted, setNotHereAdmitted] = useState(false);
  const notHereReady = notHereTour.active && !notHereWaitingForTierRewards && !notHereWaitingForRewards && !xpFeedbackBusy && !coatNotification && isQuizFocused && appActive && !isLocalQuizLoading && choices.length === 4 && sessionReady && !trainerFlow.blocked && !firstQuizTour.active && !showExitConfirm && !isLeavingToHome && !showGameOver && !progressionReward && !rankPopupActive && !tierCelebration && !transitioning && !selected;
  useEffect(() => {
    if (!notHereTour.active) setNotHereAdmitted(false);
    else if (notHereReady) setNotHereAdmitted(true);
  }, [notHereTour.active, notHereReady]);
  // Once admitted, late rewards wait until Got It is saved successfully.
  const notHereOwnsPresentation = notHereTour.active && notHereAdmitted;
  const notHereVisible = notHereOwnsPresentation && isQuizFocused && appActive
    && !showExitConfirm && !isLeavingToHome && !showGameOver;

  if (sessionError) return <View style={{ padding: 32, gap: 16 }}><ThemedText>{sessionError}</ThemedText><Pressable onPress={handlePlayAgain}
                  disabled={replayStarting}
                  accessibilityState={{ disabled: replayStarting }}><ThemedText>Retry starting quiz</ThemedText></Pressable></View>;

  // Show loading indicator until authState.checked is true
  if (!authState.checked || (guided && (!guidedReady || guidedAccountRef.current !== authState.user?.uid))) {
    return <SplashTransition message="Preparing your quiz…" />;
  }

  const mobileStatusMessage = isLocalQuizLoading
    ? 'Loading quiz breeds with local images...'
    : localQuizNotice || missingLocalImageNotice || '';
  const shouldBlurContainerOnTimeout = timer === 0 && !showGameOver;

  const isInitialQuestionReady = Boolean(
    targetDog && choices.length === MIN_BREEDS_PER_QUESTION
  );

  // Loading the coat catalog and building the first question happen in
  // separate state updates. Keep the splash mounted across that handoff so an
  // empty quiz frame cannot flash before the first complete question exists.
  if (isLocalQuizLoading || (!isInitialQuestionReady && !localQuizNotice)) {
    return <SplashTransition message="Preparing your quiz…" />;
  }

  if (Platform.OS !== 'web') {
    return (
      <ThemedView style={[quizStyles.container, { paddingTop: quizInsets.top + 4, paddingBottom: Math.max(12, quizInsets.bottom) }]}>
        {showTimesUp && !showGameOver ? (
          <RNAnimated.View
            pointerEvents="none"
            style={[
              quizStyles.timeoutMessageOverlay,
              {
                opacity: timesUpAnim,
                transform: [
                  {
                    scale: timesUpAnim.interpolate({
                      inputRange: [0, 0.7, 1],
                      outputRange: [0.7, 1.18, 1.04],
                    }),
                  },
                ],
              },
            ]}
          >
            <ThemedText type="default" style={quizStyles.timeoutMessageText}>
              Time&apos;s Up!
            </ThemedText>
          </RNAnimated.View>
        ) : null}

          <ScrollView style={{ flex: 1, width: '100%' }} contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false} bounces={false} removeClippedSubviews={false}>
          <RNAnimated.View
            style={[
              quizStyles.mobileQuizStack,
              {
                flex: 0,
                flexGrow: 1,
                opacity: quizEntranceOpacity,
                transform: [{ translateY: compactQuizViewport ? 0 : -quizScreenHeight * 0.05 }, { translateY: quizEntranceTranslateY }],
              },
            ]}
          >
          <View style={quizStyles.mobileTopBackWrap}>
            {coatNotification ? <CoatDiscoveryNotification mascotRef={rewardMascotRef} key={coatNotification.id} reward={coatNotification} question={activeQuestion} obstacles={[hudTourRef, coachmarkAnchorRef, ...Array.from(answerCardRefs.current.values()).map(current => ({ current }))]} onFinished={finishCoatNotification} reduceMotion={gameOverReduceMotion} active={isQuizFocused && appActive && !showGameOver && !showExitConfirm && !trainerFlow.blocked && !tierCelebration && !tutorial.active && !firstQuizTour.active && !notHereOwnsPresentation} style={{ left: 56, right: 0 }} /> : null}
            <View pointerEvents="none" style={quizStyles.quizMascotCenter}>
              <View ref={rewardMascotRef} collapsable={false} style={{ position: 'relative', overflow: 'visible' }}><QuizMascot celebration={mascotCelebration} reduceMotion={gameOverReduceMotion} />{!guided ? <ConfirmedQuizFeedback key={quizRunId} allowPresentation={!xpFeedbackBusy} onRankPresentationChange={setRankPopupActive} uid={authState.user?.uid} anchored onStarterBonus={presentStarterBonus} onLevelUp={celebrateMascot} onLevelUpComplete={presentLevelUnlocks} onDiscovery={presentConfirmedDiscovery} onDiscoveryComplete={presentCollectionCompletion} allowDiscovery={!selected && !transitioning} enabled={isQuizFocused && appActive && !trainerFlow.blocked && !showGameOver && !showExitConfirm && !tierCelebration && !tutorial.active && !firstQuizTour.active && !notHereOwnsPresentation} /> : null}</View>
            </View>
            <Pressable
              onPress={requestQuizExit}
              style={({ pressed }) => [
                quizStyles.mobileTopBackButton,
                pressed && quizStyles.mobileTopBackButtonPressed,
              ]}
            >
              <MaterialIcons name="arrow-back" size={24} color="#8A6A54" />
            </Pressable>
            <MusicToggle category="quiz" style={{ position: 'absolute', left: 56, top: 8.5, zIndex: 40, elevation: 21 }} />
          </View>

          <View ref={hudFrameRef} collapsable={false} style={[quizStyles.mobileQuizCard, explorationEnabled && compactQuizViewport && { minHeight: 0 }]}>
            {shouldBlurContainerOnTimeout ? (
              <View pointerEvents="none" style={quizStyles.timerBlurOverlay}>
                <BlurView intensity={72} tint="light" style={quizStyles.timerBlurOverlayNative} />
              </View>
            ) : null}

            <View style={quizStyles.mobileHeaderCard}>
              <View ref={hudTourRef} collapsable={false} style={quizStyles.mobileStatsRow}>
                <View style={quizStyles.heartsChip}>
                  {tutorial.active === 'hasSeenLivesTutorial' ? <View pointerEvents="none" style={onboardingStyles.livesHighlight} /> : null}
                  {Array.from({ length: 3 }).map((_, i) => {
                    const isActive = lives > i;

                    return (
                      <RNAnimated.View
                        key={i}
                        style={{
                          transform: [
                            { translateX: heartPulse === i ? heartShakeX : 0 },
                            { scale: heartPulse === i ? 1.2 : 1 },
                          ],
                        }}
                      >
                        <LifePawIcon
                          active={isActive}
                          color={heartPulse === i && heartPulseColor ? heartPulseColor : undefined}
                        />
                      </RNAnimated.View>
                    );
                  })}
                </View>
                <View style={quizStyles.mobileScoreWrap}>
                  <View style={{ alignItems: 'center', flexShrink: 1 }}>
                  <ThemedText style={quizStyles.mobileScoreLabel}>Score</ThemedText>
                  <RNAnimated.View style={{ position: 'relative', transform: [{ scale: scorePulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }] }}>
                    <RNAnimated.View pointerEvents="none" style={[quizStyles.mobileScoreGlow, { opacity: scorePulseAnim }]} />
                    <RNAnimated.Text style={[quizStyles.mobileScoreValue, { color: scoreFlashAnim.interpolate({ inputRange: [0, 1], outputRange: [DoggyDexTheme.colors.text, DOGGYDEX_ORANGE] }) }]}>{score}</RNAnimated.Text>
                  </RNAnimated.View>
                  </View>
                </View>
                <RNAnimated.View
                  style={[
                    quizStyles.mobileTimerChip,
                    timer <= 10 && quizStyles.mobileTimerChipCritical,
                    { transform: [{ scale: countdownScale }] },
                  ]}
                >
                  <MaterialIcons name="timer" size={timer <= 10 ? 24 : 23} color={timer <= 10 ? '#FFFFFF' : '#FFA51F'} />
                  <ThemedText
                    style={[
                      quizStyles.mobileTimerValue,
                      timer <= 10 && quizStyles.mobileTimerCritical,
                    ]}
                  >
                    {guided ? '∞' : timer}
                  </ThemedText>
                </RNAnimated.View>
              </View>
              <View ref={coachmarkAnchorRef} collapsable={false} onLayout={measureCoachmarkAnchor} style={quizStyles.mobilePromptWrap}>
                <QuizBreedPrompt key={targetDog?.breedId || 'loading'} name={targetDog?.breed} breedId={targetDog?.breedId} questionKey={questionIndex}
                  onboarding={guided}
                  active={isQuizFocused && appActive && !transitioning && !showGameOver && !showExitConfirm}
                  textStyle={quizStyles.promptLarge}
                  style={quizStyles.breedPromptRow} />
                <ThemedText style={[quizStyles.promptSmall, { opacity: targetDog ? 1 : 0 }]}>
                  {guided ? questionIndex === 0 ? 'Tap the matching photo · 1 / 3' : `PRACTICE · ${Math.min(3, questionIndex + 1)} / 3` : 'Tap the matching photo'}
                </ThemedText>
              </View>
            </View>

            <View style={{ minHeight: 24, justifyContent: 'center' }}>
              <ThemedText style={[quizStyles.hint, { opacity: mobileStatusMessage ? 1 : 0 }]}>
                {mobileStatusMessage || ' '}
              </ThemedText>
            </View>

            <View style={[quizStyles.mobileGridCard, explorationEnabled && compactQuizViewport && { minHeight: 0 }]}>
              <QuestionPhotoRetry onRetry={photoRetry} />
              {answerSaveRetry ? <Pressable accessibilityRole="button" onPress={() => { const retry = answerSaveRetry; setAnswerSaveRetry(null); void retry(); }} style={{ padding: 12 }}><ThemedText>Could not save on this device. Tap to retry.</ThemedText></Pressable> : null}
              <UnlockRewardFeedback
                reward={progressionReward}
                opacity={unlockToastOpacity}
                translateY={unlockToastTranslateY}
                scale={unlockToastScale}
                reduceMotion={gameOverReduceMotion}
                canDismiss={canDismissProgressionReward}
                onDismiss={() => progressionRewardDismissRef.current?.()}
              />
              {targetDog ? (
                <Animated.View ref={answerTourRef} collapsable={false}
                  pointerEvents={progressionReward ? 'none' : 'auto'}
                  accessibilityElementsHidden={Boolean(progressionReward)}
                  importantForAccessibility={progressionReward ? 'no-hide-descendants' : 'auto'}
                  style={[quizStyles.grid, explorationGridStyle, dogGridStyle]}>
                  {choices.map((c, idx) => {
                    const imageRetryCount = imageRetryCounts[c.id] || 0;
                    const isCorrect = !activeQuestion.isAbsent && revealCorrectAnswer && c.id === targetDog.id;
                    const isWrong = wrongGuesses.includes(c.id);
                    const isWrongAnimating = wrongAnimatedCardId === c.id;
                    const isDimmed = selected && c.id !== targetDog.id;
                    const isDisabled = Boolean(notHereTour.active || selected || isWrong || lives <= 0 || transitioning || timer === 0 || timerPaused || trainerFlow.blocked || progressionReward || rankPopupActive || tierCelebration);
                    return (
                      <RNAnimated.View
                        key={idx}
                        collapsable={false}
                        ref={(card) => {
                          if (card) answerCardRefs.current.set(c.id, card);
                          else answerCardRefs.current.delete(c.id);
                        }}
                        style={[
                          quizStyles.cardSlot,
                          {
                            opacity: cardEntranceAnims[idx]?.opacity,
                            transform: [
                              ...(isWrongAnimating ? [{ translateX: wrongShakeX }] : []),
                              { translateY: cardEntranceAnims[idx]?.translateY || 0 },
                            ],
                          },
                        ]}
                      >
                        <Pressable
                        style={[
                          quizStyles.card,
                          quizStyles.cardFill,
                          isCorrect && quizStyles.correctReveal,
                          isWrong && quizStyles.wrongBlur,
                          isDimmed && quizStyles.dimmedCard,
                        ]}
                        onPress={() => handlePick(c)}
                        disabled={isDisabled}
                      >
                        <QuizAnswerImage choice={c} attempt={imageRetryCount} wrong={isWrong} onError={handleQuizImageError} />
                        {failedImageIds[c.id] ? (
                          <View style={quizStyles.imageFallback}>
                            <MaterialIcons name="pets" size={28} color={DoggyDexTheme.colors.textMuted} />
                            <ThemedText style={quizStyles.imageFallbackText}>{c.breed}</ThemedText>
                          </View>
                        ) : null}

                        {isWrongAnimating ? (
                          <RNAnimated.View
                            pointerEvents="none"
                            style={{
                              ...quizStyles.wrongTapOverlay,
                              opacity: wrongBorderOpacity,
                            }}
                          />
                        ) : null}
                        {isCorrect ? <View pointerEvents="none" style={quizStyles.correctTapOverlay} /> : null}
                        </Pressable>
                      </RNAnimated.View>
                    );
                  })}
                </Animated.View>
              ) : (
                <View style={quizStyles.mobileGridPlaceholder} />
              )}
{explorationEnabled ? <Pressable
            ref={card => { if (card) answerCardRefs.current.set(NOT_HERE_ID, card); else answerCardRefs.current.delete(NOT_HERE_ID); }}
            accessibilityRole="button" accessibilityLabel="Not Here"
            disabled={Boolean(notHereTour.active || selected || wrongGuesses.includes(NOT_HERE_ID) || lives <= 0 || transitioning || timer === 0 || timerPaused || trainerFlow.blocked || progressionReward || rankPopupActive || tierCelebration)}
            onPress={() => handlePick({ id: NOT_HERE_ID })}
            style={[quizStyles.notHereButton,
              activeQuestion.isAbsent && revealCorrectAnswer && quizStyles.correctReveal,
              wrongGuesses.includes(NOT_HERE_ID) && { borderColor: '#D32F2F', backgroundColor: '#FFE4E4' }]}>
            {activeQuestion.isAbsent && revealCorrectAnswer ? <View pointerEvents="none" style={[quizStyles.correctTapOverlay, { borderRadius: 12 }]} /> : null}
            <EyeOff size={18} color="#A65D0A" />
            <ThemedText accessibilityLiveRegion="polite" style={quizStyles.notHereLabel}>
              {activeQuestion.isAbsent && !selected && revealCorrectAnswer ? 'Not Here — Correct answer' : 'Not Here'}
            </ThemedText>
          </Pressable> : null}
            </View>
          </View>
          </RNAnimated.View>
          </ScrollView>

        {showExitConfirm ? (
          <View style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(12,16,24,0.46)',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            paddingHorizontal: 20,
          }}>
            <View style={{
              backgroundColor: 'rgba(255,246,232,0.98)',
              borderRadius: 22,
              paddingVertical: 22,
              paddingHorizontal: 18,
              width: '100%',
              maxWidth: 360,
              maxHeight: '94%',
              alignItems: 'center',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.92)',
              shadowColor: DoggyDexTheme.colors.text,
              shadowOffset: { width: 0, height: 10 },
              shadowOpacity: 0.24,
              shadowRadius: 20,
              elevation: 10,
            }}>
              <View style={{
                width: 58,
                height: 58,
                borderRadius: 29,
                backgroundColor: '#FFF2D2',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 10,
              }}>
                <MaterialIcons name="logout" size={34} color={DoggyDexTheme.colors.primary} />
              </View>
              <ThemedText style={{ fontSize: 24, fontWeight: '800', color: DoggyDexTheme.colors.text, marginBottom: 8, textAlign: 'center' }}>
                Quit Quiz?
              </ThemedText>
              <ThemedText style={{ fontSize: 15, lineHeight: 22, color: DoggyDexTheme.colors.textSecondary, marginBottom: 18, textAlign: 'center', opacity: 0.92 }}>
                Your discoveries and progress are saved. You can play again anytime!
              </ThemedText>
              {exitSaveError ? <ThemedText accessibilityLiveRegion="polite" style={{ color: DoggyDexTheme.colors.text, textAlign: 'center', marginBottom: 12 }}>{exitSaveError}</ThemedText> : null}
              <View style={{ width: '100%', flexDirection: 'row', gap: 10 }}>
                <Pressable
                  disabled={isLeavingToHome}
                  onPress={() => setShowExitConfirm(false)}
                  style={({ pressed }) => [{
                    flex: 1,
                    backgroundColor: DoggyDexTheme.colors.surface,
                    borderRadius: 12,
                    paddingVertical: 12,
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: DoggyDexTheme.colors.border,
                  }, pressed && { transform: [{ scale: 0.98 }] }]}
                >
                  <ThemedText style={{ color: DoggyDexTheme.colors.text, fontWeight: '700', fontSize: 16 }}>Keep Playing</ThemedText>
                </Pressable>
                <Pressable
                  disabled={isLeavingToHome}
                  onPress={() => transitionFromResults(goHomeWithSpinner)}
                  style={({ pressed }) => [{
                    flex: 1,
                    backgroundColor: DoggyDexTheme.colors.primary,
                    borderRadius: 12,
                    paddingVertical: 12,
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: DoggyDexTheme.colors.gold,
                  }, pressed && { transform: [{ scale: 0.98 }] }]}
                >
                  <ThemedText style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>Quit Quiz</ThemedText>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}

        {showGameOver ? (
          <View onTouchEnd={completeGameOverReveal} style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 2000,
            paddingHorizontal: '6%',
            paddingTop: Math.max(12, quizInsets.top),
            paddingBottom: Math.max(12, quizInsets.bottom),
          }}>
            <RNAnimated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: modalOpacity, backgroundColor: 'rgba(12,16,24,0.44)' }}>
              <BlurView intensity={18} tint="dark" style={{ flex: 1 }} />
            </RNAnimated.View>
            <RNAnimated.View style={{
              backgroundColor: 'rgba(255,246,232,0.98)',
              borderRadius: 24,
              paddingVertical: 22,
              paddingHorizontal: 18,
              width: '100%',
              maxWidth: 560,
              maxHeight: '100%',
              alignItems: 'center',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.92)',
              shadowColor: DoggyDexTheme.colors.text,
              shadowOffset: { width: 0, height: 12 },
              shadowOpacity: 0.26,
              shadowRadius: 22,
              elevation: 12,
              opacity: modalOpacity,
              transform: [{ translateY: modalTranslateY }, { scale: modalScale }],
            }}>
              <ScrollView style={quizStyles.gameOverResultsScroll} contentContainerStyle={quizStyles.gameOverResultsContent}>
              <View style={{
                width: 54,
                height: 54,
                borderRadius: 27,
                backgroundColor: '#FFF0E2',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 8,
              }}>
                <MaterialIcons name="heart-broken" size={30} color={DoggyDexTheme.colors.error} />
              </View>
              <ThemedText style={{ fontSize: 23, fontWeight: '800', color: DoggyDexTheme.colors.text, marginBottom: 2 }}>
                Out of Lives!
              </ThemedText>
              <RNAnimated.View style={{ opacity: scoreOpacity, transform: [{ scale: scoreScale }], alignItems: 'center', marginBottom: 12 }}>
                <ThemedText style={{ fontSize: 52, lineHeight: 58, color: DoggyDexTheme.colors.primary, fontWeight: '900', letterSpacing: 0.8 }}>
                  {displayedFinalScore}
                </ThemedText>
                <ThemedText style={{ fontSize: 13, lineHeight: 17, color: DoggyDexTheme.colors.textSecondary, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase' }}>
                  Final Score
                </ThemedText>
              </RNAnimated.View>
              {isNewHighScore ? (
                <RNAnimated.View style={{
                  opacity: highScoreOpacity,
                  transform: [{ scale: highScoreScale }],
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 7,
                  backgroundColor: '#FFF4D6',
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: DoggyDexTheme.colors.gold,
                  paddingVertical: 7,
                  paddingHorizontal: 12,
                  marginBottom: 12,
                }}>
                  <MaterialIcons name="emoji-events" size={19} color={DoggyDexTheme.colors.gold} />
                  <ThemedText style={{ color: DoggyDexTheme.colors.text, fontSize: 13, lineHeight: 17, fontWeight: '900' }}>
                    New High Score!
                  </ThemedText>
                </RNAnimated.View>
              ) : null}
              <View style={{
                width: '100%',
                backgroundColor: DoggyDexTheme.colors.surface,
                borderRadius: 18,
                borderWidth: 1,
                borderColor: DoggyDexTheme.colors.border,
                paddingVertical: 13,
                paddingHorizontal: 14,
                marginBottom: 8,
                gap: 12,
              }}>
                <RNAnimated.View style={{ opacity: bestStreakOpacity }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <MaterialIcons name="whatshot" size={19} color={DoggyDexTheme.colors.primary} />
                      <ThemedText style={{ fontSize: 15, color: DoggyDexTheme.colors.textSecondary, fontWeight: '800' }}>Best Streak</ThemedText>
                    </View>
                    <ThemedText style={{ fontSize: 20, color: DoggyDexTheme.colors.text, fontWeight: '800' }}>{bestStreak}</ThemedText>
                  </View>
                </RNAnimated.View>
                {recordsEligible || highScore != null ? <RNAnimated.View style={{ opacity: highScoreOpacity }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <MaterialIcons name="emoji-events" size={19} color={DoggyDexTheme.colors.gold} />
                      <ThemedText style={{ fontSize: 15, color: DoggyDexTheme.colors.textSecondary, fontWeight: '800' }}>High Score</ThemedText>
                    </View>
                    <ThemedText style={{ fontSize: 20, color: isNewHighScore ? DoggyDexTheme.colors.gold : DoggyDexTheme.colors.text, fontWeight: '800' }}>
                      {highScore ?? 0}
                    </ThemedText>
                  </View>
                </RNAnimated.View> : null}
              </View>
              <View accessibilityLiveRegion="polite">
                  {replayError ? <ThemedText accessibilityLiveRegion="polite">{replayError}</ThemedText> : null}
                  {resultSaveState === 'error' ? <Pressable accessibilityRole="button" onPress={() => setResultSaveAttempt(n => n + 1)}><ThemedText>Progress is saved on this device. Tap to retry sync.</ThemedText></Pressable> : null}
                </View>
                <GameOverRewardFlow
                visible={gameOverRewardVisible}
                    pending={!['confirmed', 'saved'].includes(resultSaveState)}
                score={score}
                totalXp={sessionXpEarned}
                xpStartTotal={sessionXpRange.startTotalXP}
                xpEndTotal={sessionXpRange.endTotalXP}
                events={sessionRewardEvents}
                skipSignal={gameOverSkipSignal}
                onFinished={finishGameOverRewardFlow}
              />
              </ScrollView>
              <RNAnimated.View
                style={{ width: '100%', flexShrink: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 10, opacity: buttonsOpacity }}
                pointerEvents={gameOverActionsReady ? 'auto' : 'none'}
              >
                <Pressable
                  onPress={() => transitionFromResults(handlePlayAgain)}
                  disabled={replayStarting}
                  accessibilityState={{ disabled: replayStarting, busy: replayStarting }}
                  style={({ pressed }) => [{
                    flexGrow: 1,
                    minWidth: 136,
                    backgroundColor: DoggyDexTheme.colors.primary,
                    borderRadius: 12,
                    paddingVertical: 13,
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: DoggyDexTheme.colors.gold,
                  }, pressed && { transform: [{ scale: 0.98 }] }]}
                >
                  <ThemedText style={{ color: '#fff', fontWeight: '900', fontSize: 16 }}>{replayStarting ? 'Starting...' : 'Play Again'}</ThemedText>
                </Pressable>

                  <Pressable
                    onPress={() => transitionFromResults(goHomeWithSpinner)}
                    style={({ pressed }) => [{
                      flexGrow: 1,
                      minWidth: 136,
                      minHeight: 48,
                      backgroundColor: DoggyDexTheme.colors.surface,
                      borderRadius: 12,
                      paddingVertical: 12,
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexDirection: 'row',
                      gap: 6,
                      borderWidth: 1,
                      borderColor: DoggyDexTheme.colors.border,
                    }, pressed && { transform: [{ scale: 0.98 }] }]}
                  >
                    <MaterialIcons name="home" size={18} color={DoggyDexTheme.colors.primary} />
                    <ThemedText style={{ color: DoggyDexTheme.colors.text, fontWeight: '800', fontSize: 15 }}>Main Menu</ThemedText>
                  </Pressable>
              </RNAnimated.View>
            </RNAnimated.View>
          </View>
        ) : null}

        {isLeavingToHome ? (
          <View accessibilityLabel="Returning home" accessibilityState={{ busy: true }} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10000, elevation: 10000 }} />
        ) : null}
        
        <QuizXpReward ref={xpRewardRef} questionKey={quizRunId} reduceMotion={gameOverReduceMotion} showPoints={!guided && isQuizFocused && appActive && !showGameOver && !showExitConfirm && !trainerFlow.blocked && !tierCelebration} onActivityChange={setXpFeedbackBusy} />
        <NotHereIntroduction tour={notHereTour} visible={notHereVisible} />
        <FeatureTutorial quiz tour={firstQuizTour} ready={!isLocalQuizLoading && choices.length === 4 && sessionReady && !trainerFlow.blocked && !showExitConfirm && !isLeavingToHome && !showGameOver && !progressionReward && !rankPopupActive && !tierCelebration} steps={[
          { title: 'Match the Breed', body: 'Find the dog that matches this breed name.', target: coachmarkAnchorRef },
          { title: `Find the ${choices[targetIndex]?.breed || 'matching dog'}!`, body: 'Tap the photo that matches the breed above.', target: answerTourRef, interactive: true },
          { title: 'Lives & Timer', body: 'You have 3 lives and 30 seconds per question.\nWrong answers or running out of time cost a life.', target: hudTourRef, frame: hudFrameRef, highlightRadius: DoggyDexTheme.radii.large, placement: 'below', icons: ['favorite', 'timer'] },
        ]} />
        <TierUnlockCelebration tier={tierCelebration} onContinue={continueTierUnlock} reduceMotion={gameOverReduceMotion} />
        <QuizCoachmarkBackdrop visible={showCoachmarkBackdrop} reduceMotion={gameOverReduceMotion} />
        {showCoachmarkBackdrop && !guided ? <QuizTutorialHint anchorBottom={coachmarkAnchorBottom} flag={tutorial.active} onDismiss={dismissTutorial} /> : null}
        {guided && showCoachmarkBackdrop ? <QuizTutorialHint anchorBottom={coachmarkAnchorBottom} message={guidedMessage} onDismiss={continueGuidedTutorial} busy={savingGuided} /> : null}
        {guidedComplete && isQuizFocused ? <GuidedTutorialComplete onStart={() => router.replace('/quiz')} /> : null}
      </ThemedView>
    );
  }

  return (
    <ThemedView style={quizStyles.container}>
      <MusicToggle category="quiz" style={{ position: 'absolute', top: quizInsets.top + 8, left: 16, zIndex: 40 }} />
      {showTimesUp && !showGameOver ? (
        <RNAnimated.View
          pointerEvents="none"
          style={[
            quizStyles.timeoutMessageOverlay,
            {
              opacity: timesUpAnim,
              transform: [
                {
                  scale: timesUpAnim.interpolate({
                    inputRange: [0, 0.7, 1],
                    outputRange: [0.7, 1.18, 1.04],
                  }),
                },
              ],
            },
          ]}
        >
          <ThemedText type="default" style={quizStyles.timeoutMessageText}>
            Time&apos;s Up!
          </ThemedText>
        </RNAnimated.View>
      ) : null}

      {/* DEBUG: Show state if nothing is rendering */}
      {(!targetDog || !choices || choices.length === 0) && !isLocalQuizLoading && (
        <View style={{ padding: 24, alignItems: 'center' }}>
          <ThemedText style={{ color: 'red', fontWeight: 'bold', fontSize: 18 }}>
            Debug: No dog images to show!
          </ThemedText>
          <ThemedText style={{ color: '#333', fontSize: 15, marginTop: 8 }}>
            {`targetDog: ${targetDog ? 'OK' : 'null'} | choices: ${choices ? choices.length : 'undefined'} | storageVariantMap breeds: ${storageVariantMap ? Object.keys(storageVariantMap).length : 'undefined'}`}
          </ThemedText>
          <ThemedText style={{ color: '#333', fontSize: 15, marginTop: 4 }}>
            {localQuizNotice ? `localQuizNotice: ${localQuizNotice}` : ''}
          </ThemedText>
        </View>
      )}
            {/* Game Over Modal */}
            {showGameOver && (
              <View onTouchEnd={completeGameOverReveal} style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 2000,
                paddingHorizontal: '6%',
                paddingTop: Math.max(12, quizInsets.top),
                paddingBottom: Math.max(12, quizInsets.bottom),
              }}>
                <RNAnimated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: modalOpacity, backgroundColor: 'rgba(12,16,24,0.42)' }}>
                  <BlurView intensity={16} tint="dark" style={{ flex: 1 }} />
                </RNAnimated.View>
                <RNAnimated.View style={{
                  backgroundColor: 'rgba(255,246,232,0.97)',
                  borderRadius: 18,
                  padding: 18,
                  maxWidth: 560,
                  width: '100%',
                  maxHeight: '100%',
                  alignItems: 'center',
                  boxShadow: '0 6px 16px rgba(0,0,0,0.15)',
                  elevation: 10,
                  position: 'relative',
                  zIndex: 3000,
                  gap: 8,
                  opacity: modalOpacity,
                  transform: [{ translateY: modalTranslateY }, { scale: modalScale }],
                }}>
                  <ScrollView style={quizStyles.gameOverResultsScroll} contentContainerStyle={[quizStyles.gameOverResultsContent, { gap: 8 }]}>
                  <ThemedText style={{ fontSize: 22, fontWeight: '800', color: DoggyDexTheme.colors.text, marginBottom: 4, textAlign: 'center', display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <MaterialIcons
                      name="heart-broken"
                      size={34}
                      color={DOGGYDEX_CORAL_RED}
                      style={{ marginRight: 6, verticalAlign: 'middle' }}
                    />
                    <span style={{ display: 'inline-block', marginTop: 6 }}>Out of Lives!</span>
                  </ThemedText>
                  <RNAnimated.View style={{
                    opacity: scoreOpacity,
                    transform: [{ scale: scoreScale }],
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 12,
                  }}>
                    <ThemedText style={{ fontWeight: '900', color: DoggyDexTheme.colors.primary, fontSize: '3.35rem', textAlign: 'center', letterSpacing: 1.4, padding: 4, borderRadius: 12, textShadow: '0 1.5px 8px #FFD58088' }}>
                      <span style={{ textShadow: '0 0 8px rgba(255,165,0,0.3)', fontSize: '3.35rem' }}>{displayedFinalScore}</span>
                    </ThemedText>
                    <ThemedText style={{ color: DoggyDexTheme.colors.textSecondary, fontSize: 13, lineHeight: 17, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase' }}>
                      Final Score
                    </ThemedText>
                  </RNAnimated.View>
                  {isNewHighScore ? (
                    <RNAnimated.View style={{
                      opacity: highScoreOpacity,
                      transform: [{ scale: highScoreScale }],
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      backgroundColor: '#FFF4D6',
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor: DoggyDexTheme.colors.gold,
                      paddingVertical: 7,
                      paddingHorizontal: 13,
                      marginBottom: 12,
                    }}>
                      <MaterialIcons name="emoji-events" size={19} color={DoggyDexTheme.colors.gold} />
                      <ThemedText style={{ color: DoggyDexTheme.colors.text, fontSize: 13, lineHeight: 17, fontWeight: '900' }}>
                        New High Score!
                      </ThemedText>
                    </RNAnimated.View>
                  ) : null}
                  {/* Stacked stat format */}
                  <View style={{ width: '100%', backgroundColor: DoggyDexTheme.colors.surface, borderRadius: 18, borderWidth: 1, borderColor: DoggyDexTheme.colors.border, paddingVertical: 14, paddingHorizontal: 14, marginBottom: 8, gap: 12 }}>
                    <RNAnimated.View style={{ opacity: bestStreakOpacity, width: '100%', marginBottom: 0 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <MaterialIcons name="whatshot" size={20} color={DoggyDexTheme.colors.primary} />
                          <ThemedText style={{ fontSize: 16, color: DoggyDexTheme.colors.textSecondary, fontWeight: '800' }}>
                            Best Streak
                          </ThemedText>
                        </View>
                        <ThemedText style={{ fontWeight: '800', color: DoggyDexTheme.colors.text, fontSize: 21, textAlign: 'center', letterSpacing: 1.1 }}>
                          {bestStreak}
                        </ThemedText>
                      </View>
                    </RNAnimated.View>
                    {recordsEligible || highScore != null ? <RNAnimated.View style={{ opacity: highScoreOpacity, width: '100%', marginBottom: 0 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <MaterialIcons name="emoji-events" size={20} color={DoggyDexTheme.colors.gold} />
                          <ThemedText style={{ fontSize: 16, color: DoggyDexTheme.colors.textSecondary, fontWeight: '800' }}>
                            High Score
                          </ThemedText>
                        </View>
                        <ThemedText style={{ fontWeight: '800', color: isNewHighScore ? DoggyDexTheme.colors.gold : DoggyDexTheme.colors.text, fontSize: 21, textAlign: 'center', letterSpacing: 1.1 }}>
                          {highScore}
                        </ThemedText>
                      </View>
                    </RNAnimated.View> : null}
                  </View>
                  <View accessibilityLiveRegion="polite">
                  {replayError ? <ThemedText accessibilityLiveRegion="polite">{replayError}</ThemedText> : null}
                  {resultSaveState === 'error' ? <Pressable accessibilityRole="button" onPress={() => setResultSaveAttempt(n => n + 1)}><ThemedText>Progress is saved on this device. Tap to retry sync.</ThemedText></Pressable> : null}
                </View>
                <GameOverRewardFlow
                    visible={gameOverRewardVisible}
                    pending={!['confirmed', 'saved'].includes(resultSaveState)}
                    score={score}
                    totalXp={sessionXpEarned}
                    xpStartTotal={sessionXpRange.startTotalXP}
                    xpEndTotal={sessionXpRange.endTotalXP}
                    events={sessionRewardEvents}
                    skipSignal={gameOverSkipSignal}
                    onFinished={finishGameOverRewardFlow}
                  />
              </ScrollView>
                  {/* Flash animation keyframes for web */}
                  {Platform.OS === 'web' && (
                    <style>{`
                      @keyframes flashHighScore {
                        0%, 100% { opacity: 1; }
                        50% { opacity: 0.2; }
                      }
                    `}</style>
                  )}
                  <RNAnimated.View style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    gap: 10,
                    justifyContent: 'center',
                    width: '100%',
                    opacity: buttonsOpacity,
                    flexShrink: 0,
                  }}
                  pointerEvents={gameOverActionsReady ? 'auto' : 'none'}
                  >
                    <Pressable
                      onPress={() => transitionFromResults(handlePlayAgain)}
                  disabled={replayStarting}
                  accessibilityState={{ disabled: replayStarting, busy: replayStarting }}
                      style={({ hovered, pressed }) => ([
                        {
                          backgroundColor: '#FF9F1C',
                          borderRadius: 12,
                          paddingVertical: 13,
                          paddingHorizontal: 24,
                          minWidth: 138,
                          alignItems: 'center',
                          border: `1px solid ${DoggyDexTheme.colors.gold}`,
                          boxShadow: hovered ? '0 0 16px #FFD580' : '0 8px 18px rgba(255,159,28,0.24)',
                          transform: pressed
                            ? [{ scale: 0.97 }]
                            : hovered
                              ? [{ scale: 1.04 }]
                              : undefined,
                          transition: 'background 0.2s, box-shadow 0.2s, transform 0.1s',
                        },
                      ])}
                    >
                      <ThemedText style={{ color: '#fff', fontWeight: '900', fontSize: 16, letterSpacing: 0.5 }}>{replayStarting ? 'Starting...' : 'Play Again'}</ThemedText>
                    </Pressable>

                      <Pressable
                        onPress={() => transitionFromResults(goHomeWithSpinner)}
                        style={({ hovered, pressed }) => ([
                          {
                            backgroundColor: hovered ? '#FFF6E8' : DoggyDexTheme.colors.surface,
                            borderRadius: 12,
                            paddingVertical: 12,
                            paddingHorizontal: 18,
                            minWidth: 138,
                            minHeight: 48,
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexDirection: 'row',
                            gap: 6,
                            border: `1px solid ${DoggyDexTheme.colors.border}`,
                            boxShadow: 'none',
                            transform: pressed ? [{ scale: 0.97 }] : undefined,
                            transition: 'background 0.2s, box-shadow 0.2s, transform 0.1s',
                          },
                        ])}
                      >
                        <MaterialIcons name="home" size={18} color={DoggyDexTheme.colors.primary} />
                        <ThemedText style={{ color: DoggyDexTheme.colors.text, fontWeight: '800', fontSize: 15, letterSpacing: 0.4 }}>Main Menu</ThemedText>
                      </Pressable>
                  </RNAnimated.View>
                </RNAnimated.View>
              </View>
            )}
      <View
        style={{
          ...quizStyles.centerGradientOverlay,
          background: 'transparent',
          opacity: 0,
          transition: 'filter 0.3s, -webkit-filter 0.3s, background 0.3s, opacity 0.3s',
        }}
      />
      <View
        style={{
          ...quizStyles.grassBackground,
          background: 'transparent',
          opacity: 0,
          transition: 'filter 0.3s, -webkit-filter 0.3s, background 0.3s, opacity 0.3s',
        }}
      />
      {/* Back button removed from top right */}
      <View ref={hudFrameRef} collapsable={false} style={[quizStyles.scoreHeartsContainer, {
        alignItems: 'center',
        display: 'flex',
        flexDirection: 'column',
        gap: 0,
        paddingBottom: 32,
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
        position: 'relative',
        overflow: 'visible',
        transform: [{ translateY: -24 }],
      }]}>
        <View ref={rewardMascotRef} collapsable={false} style={{ position: 'relative', overflow: 'visible' }}><QuizMascot celebration={mascotCelebration} reduceMotion={gameOverReduceMotion} />{!guided ? <ConfirmedQuizFeedback key={quizRunId} allowPresentation={!xpFeedbackBusy} onRankPresentationChange={setRankPopupActive} uid={authState.user?.uid} anchored onStarterBonus={presentStarterBonus} onLevelUp={celebrateMascot} onLevelUpComplete={presentLevelUnlocks} onDiscovery={presentConfirmedDiscovery} onDiscoveryComplete={presentCollectionCompletion} allowDiscovery={!selected && !transitioning} enabled={isQuizFocused && appActive && !trainerFlow.blocked && !showGameOver && !showExitConfirm && !tierCelebration && !tutorial.active && !firstQuizTour.active && !notHereOwnsPresentation} /> : null}</View>
        {coatNotification ? <CoatDiscoveryNotification mascotRef={rewardMascotRef} key={coatNotification.id} reward={coatNotification} question={activeQuestion} obstacles={[hudTourRef, coachmarkAnchorRef, ...Array.from(answerCardRefs.current.values()).map(current => ({ current }))]} onFinished={finishCoatNotification} reduceMotion={gameOverReduceMotion} active={isQuizFocused && appActive && !showGameOver && !showExitConfirm && !trainerFlow.blocked && !tierCelebration && !tutorial.active && !firstQuizTour.active && !notHereOwnsPresentation} /> : null}
        {/* Remove global +1 animation */}
        <View ref={hudTourRef} collapsable={false} style={quizStyles.scoreHeartsRow}>
          <View style={quizStyles.heartsRow}>
            {tutorial.active === 'hasSeenLivesTutorial' ? <View pointerEvents="none" style={onboardingStyles.livesHighlight} /> : null}
            {Array.from({ length: 3 }).map((_, i) => {
              // Shake animation for the heart being lost
              const shake = heartPulse === i;
              const shakeAnim = shake
                ? {
                    // Keyframes for shake: left-right-left
                    animationName: 'shakeHeart',
                    animationDuration: '0.7s',
                    animationTimingFunction: 'cubic-bezier(.36,.07,.19,.97)',
                  }
                : {};
              return (
                <LifePawIcon
                  key={i}
                  active={lives > i}
                  color={heartPulse === i && heartPulseColor ? heartPulseColor : undefined}
                  style={
                    heartPulse === i && heartPulseColor
                      ? { transform: [{ scale: 1.25 }], ...shakeAnim }
                      : shakeAnim
                  }
                />
              );
            })}
          </View>
          <View style={{ flex: 1, flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center', display: 'flex', position: 'relative' }}>
            <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 0 }}>
              <span style={{ fontSize: 21, color: 'black', fontWeight: 600, fontFamily: 'inherit', verticalAlign: 'middle', marginBottom: 0 }}>{'Score'}</span>
              <RNAnimated.View style={{ position: 'relative', transform: [{ scale: scorePulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }] }}>
                <RNAnimated.View pointerEvents="none" style={[quizStyles.webScoreGlow, { opacity: scorePulseAnim }]} />
                <RNAnimated.Text style={{
                  fontSize: 36,
                  color: scoreFlashAnim.interpolate({ inputRange: [0, 1], outputRange: [DoggyDexTheme.colors.text, DOGGYDEX_ORANGE] }),
                  fontWeight: 800,
                  fontFamily: 'inherit',
                  verticalAlign: 'middle',
                  marginTop: 0,
                  background: 'none',
                  backgroundColor: 'transparent',
                }}>{score}</RNAnimated.Text>
              </RNAnimated.View>
            </span>
          </View>
          <div
            style={{
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 4,
              minWidth: 88,
              padding: timer <= 10 ? '5px 8px' : 0,
              borderRadius: 12,
              background: timer <= 10 ? '#2B0710' : '#FFF0DB',
              border: timer <= 10 ? `2px solid ${DOGGYDEX_CORAL_RED}` : '2px solid transparent',
              boxShadow: timer <= 10
                ? '0 0 22px rgba(215,38,61,0.75), inset 0 0 8px rgba(255,255,255,0.22)'
                : 'none',

            }}
          >
            <span
              style={{
                fontSize: timer <= 10 ? 24 : 22,
                lineHeight: timer <= 10 ? '28px' : '24px',
                verticalAlign: 'middle',
                transition: 'font-size 0.2s, line-height 0.2s',
                marginRight: 2,
                display: 'inline-block',
              }}
            >
              <MaterialIcons name="timer" size={timer <= 10 ? 26 : 25} color={timer <= 10 ? '#FFFFFF' : '#FFA51F'} />
            </span>
            <RNAnimated.Text
              style={{
                color: timer <= 10 ? '#FFFFFF' : DOGGYDEX_ORANGE,
                fontWeight: timer <= 10 ? 950 : 300,
                fontSize: timer <= 10 ? 24 : 19,
                letterSpacing: 1,
                transition: 'transform 0.3s, color 0.2s, font-size 0.2s, font-weight 0.2s',

                textShadow: timer <= 10
                  ? `0 0 20px ${DOGGYDEX_CORAL_RED}, 0 0 8px #fff, 0 2px 0 #000`
                  : `0 0 8px ${DOGGYDEX_ORANGE}, 0 0 2px #fff`,
                fontFamily: 'inherit',
                verticalAlign: 'middle',
                display: 'inline-block',
                WebkitTextStroke: timer <= 10 ? '1px #000' : '0.5px black',
                textStroke: timer <= 10 ? '1px #000' : '0.5px black',
                transform: [{ scale: countdownScale }],
              }}
            >
              {guided ? '∞' : timer}
            </RNAnimated.Text>

          </div>
        </View>
        {targetDog ? (
          <View ref={coachmarkAnchorRef} collapsable={false} onLayout={measureCoachmarkAnchor} style={{
            alignItems: 'center',
            width: '100%',
            position: 'relative',
            opacity: showGameOver ? 1 : (timer === 0 ? 0.45 : 1),
            transition: 'opacity 0.3s'
          }}>
            <QuizBreedPrompt key={targetDog.breedId} name={targetDog.breed} breedId={targetDog.breedId} questionKey={questionIndex}
              onboarding={guided}
              active={isQuizFocused && appActive && !transitioning && !showGameOver && !showExitConfirm}
              textStyle={[quizStyles.promptLarge, { color: 'black', fontWeight: '700', fontSize: 24, marginTop: 0 }]}
              style={quizStyles.breedPromptRow} />
            {guided ? <ThemedText style={quizStyles.hint}>{questionIndex === 0 ? 'Tap the matching photo · 1 / 3' : `PRACTICE · ${Math.min(3, questionIndex + 1)} / 3`}</ThemedText> : null}
          </View>
        ) : null}
      </View>
      {isLocalQuizLoading ? (
        <ThemedText style={quizStyles.hint}>Loading quiz breeds with local images...</ThemedText>
      ) : null}
      {!isLocalQuizLoading && localQuizNotice ? <ThemedText style={quizStyles.hint}>{localQuizNotice}</ThemedText> : null}
      {!isLocalQuizLoading && missingLocalImageNotice ? <ThemedText style={quizStyles.hint}>{missingLocalImageNotice}</ThemedText> : null}


      {targetDog ? (
        <View style={[quizStyles.scoreHeartsContainer, {
          marginTop: 0,
          marginBottom: 0,
          width: 440,
          paddingTop: 0,
          borderTopLeftRadius: 0,
          borderTopRightRadius: 0,
          backgroundColor: quizStyles.scoreHeartsContainer.backgroundColor,
          overflow: 'hidden',
          transform: [{ translateY: -24 }],
        }]}>
          <QuestionPhotoRetry onRetry={photoRetry} />
              {answerSaveRetry ? <Pressable accessibilityRole="button" onPress={() => { const retry = answerSaveRetry; setAnswerSaveRetry(null); void retry(); }} style={{ padding: 12 }}><ThemedText>Could not save on this device. Tap to retry.</ThemedText></Pressable> : null}
          <UnlockRewardFeedback
            reward={progressionReward}
            opacity={unlockToastOpacity}
            translateY={unlockToastTranslateY}
            scale={unlockToastScale}
            reduceMotion={gameOverReduceMotion}
                canDismiss={canDismissProgressionReward}
            onDismiss={() => progressionRewardDismissRef.current?.()}
          />
          {shouldBlurContainerOnTimeout ? (
            <View pointerEvents="none" style={quizStyles.timerBlurOverlay}>
              <View style={quizStyles.timerBlurOverlayWeb} />
            </View>
          ) : null}

          <RNAnimated.View
            style={{
              opacity: quizEntranceOpacity,
              transform: [{ translateY: quizEntranceTranslateY }],
              width: '100%',
              alignItems: 'center',
            }}
          >
          <Animated.View ref={answerTourRef} collapsable={false}
                  pointerEvents={progressionReward ? 'none' : 'auto'}
                  accessibilityElementsHidden={Boolean(progressionReward)}
                  importantForAccessibility={progressionReward ? 'no-hide-descendants' : 'auto'}
                  style={[quizStyles.grid, explorationGridStyle, dogGridStyle]}>
            {choices.map((c, idx) => {
              const imageRetryCount = imageRetryCounts[c.id] || 0;
              // Reveal only after a correct guess or the last life is lost
              const isSelected = selected && c.id === selected.id;
              const isCorrect = !activeQuestion.isAbsent && revealCorrectAnswer && c.id === targetDog.id;
              const isWrong = wrongGuesses && wrongGuesses.includes(c.id);
              // Only dim other cards if the correct card was picked
              const isDimmed = selected && (activeQuestion.isAbsent || !isSelected && selected.id === targetDog.id);
              // Remove blur logic for timer
              const isDisabled = Boolean(notHereTour.active || selected || isWrong || lives <= 0 || transitioning || timer === 0 || timerPaused || trainerFlow.blocked || progressionReward || rankPopupActive || tierCelebration);
              // Show '+1' if this card is the correct one and just unlocked AND is_unlocked is true
              const showPlusOneOnCard = newUnlock === c.id && isCorrect && newCoatActuallyUnlocked;
              return (
                <RNAnimated.View
                  key={idx}
                  collapsable={false}
                  ref={(card) => {
                    if (card) answerCardRefs.current.set(c.id, card);
                    else answerCardRefs.current.delete(c.id);
                  }}
                  style={[
                    quizStyles.cardSlot,
                    {
                      opacity: cardEntranceAnims[idx]?.opacity,
                      transform: [{ translateY: cardEntranceAnims[idx]?.translateY || 0 }],
                    },
                  ]}
                >
                <Pressable
                  style={({ hovered, pressed }) => [
                    quizStyles.card,
                    quizStyles.cardFill,
                    hovered && quizStyles.cardHover,
                    pressed && quizStyles.cardPressed,
                    isCorrect && quizStyles.correctReveal,
                    isWrong && quizStyles.wrongBlur,
                    isDimmed && quizStyles.dimmedCard,
                  ]}
                  onPress={() => handlePick(c)}
                  disabled={isDisabled}
                >
                  <QuizAnswerImage choice={c} attempt={imageRetryCount} wrong={isWrong} onError={handleQuizImageError} />
                  {failedImageIds[c.id] ? (
                    <View style={quizStyles.imageFallback}>
                      <MaterialIcons name="pets" size={28} color={DoggyDexTheme.colors.textMuted} />
                      <ThemedText style={quizStyles.imageFallbackText}>{c.breed}</ThemedText>
                    </View>
                  ) : null}
                  {/* Remove dog name label entirely. Show '+1 Coat Unlocked' in small rainbow text if new coat is unlocked. */}
                  {isCorrect ? <View pointerEvents="none" style={quizStyles.correctTapOverlay} /> : null}
                  {showPlusOneOnCard && (
                    <ThemedText
                      type="default"
                      style={{
                        position: 'absolute',
                        left: 0,
                        bottom: 0,
                        width: '100%',
                        minHeight: 38,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 15,
                        fontWeight: 'bold',
                        textTransform: 'lowercase',
                        color: '#fff',
                        background: 'linear-gradient(90deg, red, orange, yellow, green, blue, indigo, violet)',
                        opacity: 0.92,
                        borderBottomLeftRadius: 12,
                        borderBottomRightRadius: 12,
                        boxShadow: '0 1px 8px #fff',
                        textShadow: '0 1px 8px #fff, 0 0 12px #FF9F1C, 0 0 4px #FF9F1C',
                        letterSpacing: 0.5,
                        textAlign: 'center',
                        elevation: 2,
                        filter: 'drop-shadow(0 0 8px #fff)',
                        animation: 'rainbowFlash 1.2s linear infinite',
                        zIndex: 20,
                        pointerEvents: 'none',
                        overflow: 'hidden',
                        padding: '6px 0 4px 0',
                      }}
                    >
                      +1 coat unlocked
                      {Platform.OS === 'web' && (
                        <style>{`
                          @keyframes rainbowFlash {
                            0% { filter: hue-rotate(0deg); }
                            20% { filter: hue-rotate(72deg); }
                            40% { filter: hue-rotate(144deg); }
                            60% { filter: hue-rotate(216deg); }
                            80% { filter: hue-rotate(288deg); }
                            100% { filter: hue-rotate(360deg); }
                          }
                        `}</style>
                      )}
                    </ThemedText>
                  )}
                </Pressable>
                </RNAnimated.View>
              );
            })}
          </Animated.View>
{explorationEnabled ? <Pressable
            ref={card => { if (card) answerCardRefs.current.set(NOT_HERE_ID, card); else answerCardRefs.current.delete(NOT_HERE_ID); }}
            accessibilityRole="button" accessibilityLabel="Not Here"
            disabled={Boolean(notHereTour.active || selected || wrongGuesses.includes(NOT_HERE_ID) || lives <= 0 || transitioning || timer === 0 || timerPaused || trainerFlow.blocked || progressionReward || rankPopupActive || tierCelebration)}
            onPress={() => handlePick({ id: NOT_HERE_ID })}
            style={[quizStyles.notHereButton,
              activeQuestion.isAbsent && revealCorrectAnswer && quizStyles.correctReveal,
              wrongGuesses.includes(NOT_HERE_ID) && { borderColor: '#D32F2F', backgroundColor: '#FFE4E4' }]}>
            {activeQuestion.isAbsent && revealCorrectAnswer ? <View pointerEvents="none" style={[quizStyles.correctTapOverlay, { borderRadius: 12 }]} /> : null}
            <EyeOff size={18} color="#A65D0A" />
            <ThemedText accessibilityLiveRegion="polite" style={quizStyles.notHereLabel}>
              {activeQuestion.isAbsent && !selected && revealCorrectAnswer ? 'Not Here — Correct answer' : 'Not Here'}
            </ThemedText>
          </Pressable> : null}
          </RNAnimated.View>
          <View style={{ width: '100%', alignItems: 'center', marginTop: -2, paddingBottom: 14 }}>
            <Pressable
              onPress={requestQuizExit}
              style={({ hovered, pressed }) => [
                quizStyles.switchLink,
                hovered && quizStyles.switchLinkHover,
                pressed && quizStyles.switchLinkPressed,
              ]}>
              {({ hovered, pressed }) => (
                <ThemedText
                  style={[
                    quizStyles.switchLinkText,
                    hovered && quizStyles.switchLinkTextHover,
                    pressed && quizStyles.switchLinkTextPressed,
                  ]}>
                  ← Exit Quiz
                </ThemedText>
              )}
            </Pressable>
          </View>
              {/* Exit Quiz Confirmation Modal */}
              {showExitConfirm && (
                <View style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  backgroundColor: 'rgba(0,0,0,0.32)',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 1000,
                }}>
                  <View style={{
                    backgroundColor: 'rgba(255,246,232,0.97)',
                    borderRadius: 18,
                    padding: 28,
                    maxWidth: 340,
                    width: '90%',
                    alignItems: 'center',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
                    elevation: 12,
                  }}>
                    <ThemedText style={{ fontSize: 20, fontWeight: '700', color: DoggyDexTheme.colors.text, marginBottom: 10, textAlign: 'center' }}>
                      Quit Quiz?
                    </ThemedText>
                    <ThemedText style={{ fontSize: 15, color: '#333', marginBottom: 22, textAlign: 'center', opacity: 0.85 }}>
                      Your discoveries and progress are saved. You can play again anytime!
                    </ThemedText>
                    {exitSaveError ? <ThemedText accessibilityLiveRegion="polite" style={{ color: DoggyDexTheme.colors.text, textAlign: 'center', marginBottom: 12 }}>{exitSaveError}</ThemedText> : null}
              <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'center', width: '100%' }}>
                      <Pressable
                        disabled={isLeavingToHome}
                  onPress={() => setShowExitConfirm(false)}
                        style={({ hovered, pressed }) => ([
                          {
                            backgroundColor: DoggyDexTheme.colors.surface,
                            borderRadius: 8,
                            paddingVertical: 10,
                            paddingHorizontal: 8,
                            flex: 1,
                            marginRight: 4,
                            minWidth: 80,
                            alignItems: 'center',
                            transform: pressed
                              ? [{ scale: 0.97 }]
                              : hovered
                                ? [{ scale: 1.06 }]
                                : undefined,
                            transition: 'background 0.2s, box-shadow 0.2s, transform 0.1s',
                          },
                        ])}
                      >
                        <ThemedText style={{ color: DoggyDexTheme.colors.text, fontWeight: '600', fontSize: 16 }}>Keep Playing</ThemedText>
                      </Pressable>
                      <Pressable
                        disabled={isLeavingToHome}
                  onPress={() => transitionFromResults(goHomeWithSpinner)}
                        style={({ hovered, pressed }) => ([
                          {
                            backgroundColor: DoggyDexTheme.colors.primary,
                            borderRadius: 8,
                            paddingVertical: 10,
                            paddingHorizontal: 8,
                            flex: 1,
                            minWidth: 80,
                            alignItems: 'center',
                            transform: pressed
                              ? [{ scale: 0.97 }]
                              : hovered
                                ? [{ scale: 1.06 }]
                                : undefined,
                            transition: 'background 0.2s, box-shadow 0.2s, transform 0.1s',
                          },
                        ])}
                      >
                        <ThemedText style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Quit Quiz</ThemedText>
                      </Pressable>
                    </View>
                  </View>
                </View>
              )}
        </View>
      ) : null}

      {selected && targetDog ? (
        <View style={quizStyles.controls}>
          {/* Subtle reward animation for unlocking a coat is now only above the breed question */}
          {/* Removed new badge popup */}
          {/* Next button removed when answer is selected */}
        </View>
      ) : null}

      {isLeavingToHome ? (
        <View accessibilityLabel="Returning home" accessibilityState={{ busy: true }} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10000, elevation: 10000 }} />
      ) : null}

      
        <QuizXpReward ref={xpRewardRef} questionKey={quizRunId} reduceMotion={gameOverReduceMotion} showPoints={!guided && isQuizFocused && appActive && !showGameOver && !showExitConfirm && !trainerFlow.blocked && !tierCelebration} onActivityChange={setXpFeedbackBusy} />
        <NotHereIntroduction tour={notHereTour} visible={notHereVisible} />
        <FeatureTutorial quiz tour={firstQuizTour} ready={!isLocalQuizLoading && choices.length === 4 && sessionReady && !trainerFlow.blocked && !showExitConfirm && !isLeavingToHome && !showGameOver && !progressionReward && !rankPopupActive && !tierCelebration} steps={[
          { title: 'Match the Breed', body: 'Find the dog that matches this breed name.', target: coachmarkAnchorRef },
          { title: `Find the ${choices[targetIndex]?.breed || 'matching dog'}!`, body: 'Tap the photo that matches the breed above.', target: answerTourRef, interactive: true },
          { title: 'Lives & Timer', body: 'You have 3 lives and 30 seconds per question.\nWrong answers or running out of time cost a life.', target: hudTourRef, frame: hudFrameRef, highlightRadius: DoggyDexTheme.radii.large, placement: 'below', icons: ['favorite', 'timer'] },
        ]} />
      <TierUnlockCelebration tier={tierCelebration} onContinue={continueTierUnlock} reduceMotion={gameOverReduceMotion} />
        <QuizCoachmarkBackdrop visible={showCoachmarkBackdrop} reduceMotion={gameOverReduceMotion} />
      {showCoachmarkBackdrop && !guided ? <QuizTutorialHint anchorBottom={coachmarkAnchorBottom} flag={tutorial.active} onDismiss={dismissTutorial} /> : null}
      {guided && showCoachmarkBackdrop ? <QuizTutorialHint anchorBottom={coachmarkAnchorBottom} message={guidedMessage} onDismiss={continueGuidedTutorial} busy={savingGuided} /> : null}
      {guidedComplete && isQuizFocused ? <GuidedTutorialComplete onStart={() => router.replace('/quiz')} /> : null}
      {/* Exit Quiz button moved inside dog images container above */}
    </ThemedView>
  );
}
