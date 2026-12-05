import { BreedPronunciationHeading } from '@/components/breed-pronunciation-heading';
import { useDoggyDexPhonetics } from '@/hooks/use-breed-phonetics';
import { withDexWildcardSlots, dexTierPosition, dexTypePosition } from '@/lib/dex-tier-slots';
import { getExpandableBreedIds, toggleVisibleBreedExpansion, getUnlockedTierNumbers } from '@/lib/dex-collection-controls';
import { config as trainerPathConfig } from '@/lib/trainer-path-rules';
import { FeatureTutorial, useFeatureTour } from '@/components/feature-tutorial';
import { useTrainerProfile } from '@/hooks/use-trainer-profile';
import { DoggyDexHeader } from '@/components/doggydex-header';
import { UsernameSetupHandoff } from '@/components/username-setup-handoff';
import { CollectionMilestoneBadge } from '@/components/collection-milestone-badge';
import { getBreedDetailLayout } from '@/lib/breed-detail-layout';
import { FirstDiscoveryBadge } from '@/components/first-discovery-badge';
import { BreedSilhouette } from '@/components/breed-silhouette';
import { useTierVisibility } from '@/hooks/use-tier-visibility';
import { useIsFocused } from '@react-navigation/native';
import { FrostedGlassCard } from '@/components/frosted-glass-card';
import { GameIcon } from '@/components/game-icon';
import { SplashHandoff, SplashTransition } from '@/components/splash-transition';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { auth, db, storage } from '@/lib/firebase-services';
import { isSignInTransitionPending } from '@/lib/auth-transition';
import { startLobbyMusic, playSoundEffect, playTouchSound, SFX } from '@/lib/audio-manager';
import { getCoatThumbnail } from '@/lib/coat-thumbnails';
import { buildDexListRows, findDexSectionIndex, DEX_LIST_CONFIG } from '@/lib/dex-list-model';
import { useDexListNavigation } from '@/hooks/use-dex-list-navigation';
import { getLocalImgAsset } from '@/lib/local-image-assets';
import { getLevelProgress, loadBreedProgress } from '@/lib/progression-store';
import { getBreedProgressRank, getOriginalStarterBreedId } from '@/lib/progression-rules';
import { isQuizBreedEligible, needsFirstDiscovery } from '@/lib/first-discovery-rules';
import { getPersonalizedUnlockLevel, getPersonalizedTier, usesOpeningProgression } from '@/lib/personalized-progression';
import { TrainerRankImage } from '@/components/trainer-rank-image';
import breedProgressRanks from '../data/breed-progress-ranks.json';
import { getUserProfileUsername, hasUsername, upsertUserProfile } from '@/lib/user-store';
import { requiresEmailVerification } from '@/lib/email-verification';
import { DoggyDexTheme } from '@/constants/theme';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { FlashList } from '@shopify/flash-list';
import { DoggyDexNavigation } from '@/components/doggydex-navigation';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { collection as firestoreCollection, doc, getCountFromServer, getDocs, onSnapshot } from 'firebase/firestore';
import { getDownloadURL, ref as storageRef } from 'firebase/storage';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import dogBreedsData from '../data/dog-breeds.json';

const BREED_BADGES_KEY = 'breedBadges';
const COLLECTION_VIEW_KEY = 'doggydexCollectionView';
let cachedCollectionView = null;
const BREED_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const PAW_FOCUS_COLOR = '#FF8C66';
const APP_FONT_FAMILY = Platform.select({
  web: '"Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  ios: 'System',
  android: 'sans-serif',
  default: undefined,
});

const LANDING_PREVIEW_DOGS = [
  getLocalImgAsset('golden_retriever_golden.jpg'),
  getLocalImgAsset('beagle_black_tan_white.jpg'),
  getLocalImgAsset('border_collie_black_white.jpg'),
];

function toSafeKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function getProgressPercent(value, total) {
  const normalizedTotal = Math.max(0, Number(total) || 0);
  if (normalizedTotal <= 0) return 0;

  return Math.min(100, Math.round((Math.max(0, Number(value) || 0) / normalizedTotal) * 100));
}

function getDoggyDexImageSource(source) {
  return typeof source === 'string' ? { uri: source } : source;
}

function formatBreedHeight(minHeight, maxHeight) {
  const min = Number(minHeight);
  const max = Number(maxHeight);
  const hasMin = Number.isFinite(min);
  const hasMax = Number.isFinite(max);

  if (hasMin && hasMax) return `${min}\u2013${max} in`;
  if (hasMin) return `${min} in`;
  if (hasMax) return `${max} in`;
  return '';
}

function getCoatLookupKeys(breedId, coat) {
  return [
    coat?.id,
    ...(Array.isArray(coat?.aliases) ? coat.aliases : []),
    coat?.colorName ? `${breedId}__${toSafeKey(coat.colorName)}` : null,
    coat?.imgFilename,
  ].filter(Boolean).map(String);
}

function resolveCoatImageSource(breedId, coat, coatImageCatalog) {
  const imageCatalogForBreed = coatImageCatalog?.[breedId] || {};
  const firestoreImageEntry = getCoatLookupKeys(breedId, coat)
    .map((key) => imageCatalogForBreed[String(key)])
    .find(Boolean);

  return firestoreImageEntry?.imageSource
    || coat?.imageSource
    || getLocalImgAsset(firestoreImageEntry?.imgFilename || coat?.imgFilename)
    || null;
}

function getBreedName(breedData) {
  return breedData?.breed || breedData?.breed_name || 'Unknown Breed';
}

function getBreedId(breedData) {
  return breedData?.breed_id || toSafeKey(getBreedName(breedData));
}

function getBreedCoats(breedData) {
  if (Array.isArray(breedData?.coats) && breedData.coats.length) {
    return breedData.coats.map((coat, index) => {
      if (typeof coat === 'string') {
        const colorName = coat;
        const breedId = getBreedId(breedData);
        const colorId = toSafeKey(colorName);

        return {
          id: `${breedId}__${colorId}`,
          aliases: [`${breedId}__${colorId}`],
          colorName,
          imgFilename: `${breedId}_${colorId}.jpg`,
          order: index,
        };
      }

      const colorName = coat?.color_name || coat?.coat_color || coat?.name || `Coat ${index + 1}`;
      const breedId = getBreedId(breedData);
      const colorId = toSafeKey(colorName);
      const canonicalCoatId = typeof coat?.coat_name === 'string' && coat.coat_name.trim()
        ? coat.coat_name.trim()
        : `${breedId}__${colorId}`;
      const coatName = typeof coat?.coat_name === 'string' ? coat.coat_name.replace(/__+/g, '_') : '';

      return {
        id: canonicalCoatId,
        aliases: [
          `${breedId}__${colorId}`,
          coat?.coat_id != null ? String(coat.coat_id) : null,
          typeof coat?.coat_name === 'string' ? coat.coat_name : null,
        ].filter(Boolean),
        colorName,
        imgFilename: coat?.img_filename || (coatName ? `${coatName}.jpg` : `${breedId}_${colorId}.jpg`),
        order: Number.isFinite(Number(coat?.coat_id)) ? Number(coat.coat_id) : index,
      };
    });
  }

  const coatColors = Array.isArray(breedData?.coatColors)
    ? breedData.coatColors
    : Array.from({ length: Math.max(0, Number(breedData?.coatCount || breedData?.coat_count) || 0) }, (_, index) => `Coat ${index + 1}`);

  return coatColors.map((colorName, index) => {
    const breedId = getBreedId(breedData);
    const colorId = toSafeKey(colorName);

    return {
      id: `${breedId}__${colorId}`,
      aliases: [`${breedId}__${colorId}`],
      colorName,
      imgFilename: `${breedId}_${colorId}.jpg`,
      order: index,
    };
  });
}

function buildBreedCatalog(source = dogBreedsData.breeds, offline = true) {
  return source.map((breedData) => {
    const breedId = getBreedId(breedData);
    const name = getBreedName(breedData);
    const coats = getBreedCoats(breedData);

    return {
      id: breedId,
      name,
      trainerClass: breedData?.class || (offline ? trainerPathConfig.breeds[breedId]?.class : null),
      progressRank: getBreedProgressRank(breedData) ?? breedProgressRanks[breedId] ?? null,
      coats,
      totalCoats: coats.length,
      funFact: breedData?.funFact || breedData?.fun_fact || '',
      categoryTags: breedData?.categoryTags || breedData?.category_tags || [],
    };
  });
}

// Fixed collection colors follow the breed's class, not the player's path.
const DEX_CLASS_CARD_COLORS = {
  companion: { backgroundColor: '#FFF0F2', borderColor: '#EACDD3' },
  sleuth: { backgroundColor: '#EFF6FF', borderColor: '#CADCEF' },
  adventurer: { backgroundColor: '#EAF4E8', borderColor: '#C8DDC4' },
};

const DexCoatTile = memo(function DexCoatTile({ breedId, breedName, coat, coatImageSource, isUnlocked, isHighlightedCoat, openCoatDetail }) {
return (
                            <View
                              key={coat.id}
                              style={[
                                styles.dexCoatTile,
                                !isUnlocked && styles.dexCoatTileLocked,
                                isHighlightedCoat && styles.dexCoatTileHighlighted,
                              ]}
                            >
                              {isHighlightedCoat ? (
                                <View style={styles.dexNewBadge}>
                                  <ThemedText style={styles.dexNewBadgeText}>NEW</ThemedText>
                                </View>
                              ) : null}
                              <View style={styles.dexCoatImageWrap}>
                                {isUnlocked ? (
                                  <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel={`View ${breedName}, ${coat.colorName}`}
                                    onPress={() => openCoatDetail(breedId, coat.id)}
                                    style={({ pressed }) => [styles.dexCoatImageButton, pressed && styles.dexCoatImagePressed]}
                                  >
                                    <Image source={getDoggyDexImageSource(coatImageSource)} cachePolicy="memory-disk" recyclingKey={`${breedId}-${coat.id}`} transition={0} allowDownscaling style={styles.dexCoatImage} contentFit="cover" />
                                  </Pressable>
                                ) : (
                                  <View style={styles.dexCoatPlaceholder}>
                                    <View style={styles.dexLockedCoatIcon}>
                                      <MaterialIcons name="lock" size={17} color="#A28F7A" />
                                    </View>
                                  </View>
                                )}
                              </View>
                              <ThemedText
                                numberOfLines={2}
                                style={[styles.dexCoatName, !isUnlocked && styles.dexCoatNameLocked]}
                              >
                                {coat.colorName}
                              </ThemedText>
                            </View>
                          );
});

// Sorting only moves these keyed cards; unchanged contents do not rerender.
const DexBreedCard = memo(function DexBreedCard({ breed, isExpanded, isHighlightedBreed,
  progressionProfile, firstDiscovery, coatImageCatalog, highlightedCoatIds,
  toggleBreedExpanded, openCoatDetail, cardRef, coatsRef }) {
                  const isMystery = !breed.isDiscovered;
                  const mysteryHint = breed.isLocked
                    ? 'Locked'
                    : 'Ready to Discover';
  return (                      <View
                        ref={cardRef}
                        collapsable={false}
                        style={[
                          styles.dexBreedCard,
                          !isMystery && DEX_CLASS_CARD_COLORS[breed.trainerClass],
                          breed.isLocked && styles.dexBreedCardLocked,
                          isMystery && !breed.isLocked && styles.dexBreedCardUndiscovered,
                          isHighlightedBreed && styles.dexBreedCardHighlighted,
                        ]}
                      >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded: isExpanded, disabled: isMystery }}
                        accessibilityLabel={isMystery
                          ? `???, ${mysteryHint}`
                          : `${breed.name}, ${breed.unlockedCoats.length} of ${breed.totalCoats} coats`}
                        disabled={isMystery}
                        onPress={isMystery ? undefined : () => toggleBreedExpanded(breed.id)}
                        style={({ pressed }) => [
                          styles.dexBreedHeader,
                          !isExpanded && styles.dexBreedHeaderCollapsed,
                          pressed && styles.dexBreedHeaderPressed,
                        ]}
                      >
                        <View style={[
                          styles.dexBreedIcon,
                          isMystery && styles.dexBreedSilhouette,
                          breed.isComplete && styles.dexBreedIconComplete,
                        ]}>
                          {isMystery ? (
                            <BreedSilhouette name={breed.name} color={breed.isLocked ? '#53483E' : '#443326'} />
                          ) : (
                            <MaterialIcons
                              name={breed.isComplete ? 'emoji-events' : 'pets'}
                              size={24}
                              color={breed.isComplete ? DoggyDexTheme.colors.gold : DoggyDexTheme.colors.primary}
                            />
                          )}
                        </View>
                        <View style={styles.dexBreedTitleWrap}>
                          <View style={styles.dexBreedNameRow}>
                            <ThemedText style={styles.dexBreedName}>{isMystery ? '???' : breed.name}</ThemedText>
                            {isHighlightedBreed ? (
                              <View style={styles.dexBreedNewBadge}>
                                <ThemedText style={styles.dexNewBadgeText}>NEW</ThemedText>
                              </View>
                            ) : null}
                          </View>
                          <View style={styles.dexBreedMetaRow}>
                            <View style={styles.dexBreedProgressGroup}>
                            <ThemedText style={styles.dexBreedMeta}>
                              {isMystery
                                ? mysteryHint
                                : `${breed.unlockedCoats.length}/${breed.totalCoats} coats unlocked`}
                            </ThemedText>
                            {breed.isComplete ? (
                              <View style={styles.dexCompleteBadge}>
                                <ThemedText style={styles.dexCompleteBadgeText}>Complete</ThemedText>
                              </View>
                            ) : null}
                            </View>
                            {!isMystery && !breed.isLocked ? <TrainerClassLabel trainerClass={breed.trainerClass} card /> : null}
                          </View>
                          {!isMystery && firstDiscovery?.breedId === breed.id ? <FirstDiscoveryBadge firstDog={firstDiscovery?.isFirstDog} starterBonus={getOriginalStarterBreedId(progressionProfile) === breed.id} /> : null}
                        </View>
                        <MaterialIcons
                          name={breed.isLocked ? 'lock-outline' : isMystery ? 'auto-awesome' : isExpanded ? 'expand-less' : 'expand-more'}
                          accessible={false}
                          pointerEvents="none"
                          size={isMystery ? 24 : 20}
                          color={isMystery ? DoggyDexTheme.colors.textSecondary : '#92816F'}
                          style={styles.dexBreedChevron}
                        />
                      </Pressable>

                      {isExpanded ? <View ref={coatsRef} collapsable={false} style={styles.dexCoatGrid}>
                        {breed.coats.map((coat) => {
                          const coatImageSource = resolveCoatImageSource(breed.id, coat, coatImageCatalog);
                          const isUnlocked = Boolean(coatImageSource)
                            && breed.unlockedCoats.some((unlockedCoat) => unlockedCoat.id === coat.id);
                          const isHighlightedCoat = isUnlocked
                            && [coat.id, ...(Array.isArray(coat.aliases) ? coat.aliases : [])]
                              .filter(Boolean)
                              .some((coatId) => highlightedCoatIds.has(String(coatId)));

                          return <DexCoatTile key={coat.id} breedId={breed.id} breedName={breed.name} coat={coat}
                            coatImageSource={getCoatThumbnail(coat.imgFilename) || coatImageSource}
                            isUnlocked={isUnlocked} isHighlightedCoat={isHighlightedCoat} openCoatDetail={openCoatDetail} />;
                        })}
                      </View> : null}
                      </View>);
});

function TrainerClassLabel({ trainerClass, card = false }) {
  if (trainerClass === 'all' && !card) {
    return <View style={styles.dexSharedTrainerClasses}>
      {['companion', 'sleuth', 'adventurer'].map(value => <TrainerClassLabel key={value} trainerClass={value} />)}
    </View>;
  }
  const label = {
    companion: { name: 'Companion', icon: '❤️', color: '#984456' },
    sleuth: { name: 'Sleuth', icon: '🔎', color: '#365F91' },
    adventurer: { name: 'Adventurer', icon: '🧭', color: '#41683B' },
  }[trainerClass];
  if (!label) return null;
  if (!card) return <View accessible accessibilityLabel={label.name + ' trainer class'} style={styles.dexTrainerClassDetailRow}>
    <ThemedText style={[styles.dexTrainerClassLabel, { color: label.color }]}>{label.icon}</ThemedText>
    <ThemedText style={[styles.dexTrainerClassLabel, styles.dexTrainerClassDetailName, { color: label.color }]}>{label.name}</ThemedText>
  </View>;
  return <ThemedText accessibilityLabel={label.name + ' trainer class'} style={[styles.dexTrainerClassLabel, card && styles.dexTrainerClassCardLabel, { color: label.color }]}>
    {label.icon} {label.name}
  </ThemedText>;
}

const dexRowKey = row => row.id;
const DEX_TIERS = Array.from({ length: 16 }, (_, index) => index + 1);
const DEX_TIER_ROWS = [DEX_TIERS.slice(0, 8), DEX_TIERS.slice(8)];

function DexSectionButton({ label, accessibilityLabel, active, disabled = false, onPress, compact = false }) {
  return <Pressable accessibilityLabel={accessibilityLabel} accessibilityRole="button"
    accessibilityState={{ selected: active && !disabled, disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.dexAlphabetButton, compact && styles.dexTierNavButton,
      active && !disabled && styles.dexAlphabetButtonActive, disabled && styles.dexAlphabetButtonDisabled, pressed && !disabled && styles.buttonPressed]}>
    <ThemedText style={[styles.dexAlphabetButtonText, active && !disabled && styles.dexAlphabetButtonTextActive, disabled && styles.dexAlphabetButtonTextDisabled]}>{label}</ThemedText>
  </Pressable>;
}

const DexExpansionControl = memo(function DexExpansionControl({ expanded, disabled, onPress, anchorId }) {
  return <View style={styles.dexExpansionRow}>
    <Pressable accessibilityRole="button"
      accessibilityLabel={expanded ? 'Collapse All' : 'Expand All'}
      accessibilityHint="Applies to discovered breeds in the current collection results"
      accessibilityState={{ disabled }}
      disabled={disabled} onPress={() => onPress(anchorId)}
      style={({ pressed }) => [styles.dexExpansionButton, disabled && styles.dexExpansionDisabled, pressed && styles.dexExpansionPressed]}>
      <MaterialIcons name={expanded ? 'unfold-less' : 'unfold-more'} size={18} color={DoggyDexTheme.colors.textSecondary} />
      <ThemedText style={styles.dexExpansionLabel}>{expanded ? 'Collapse All' : 'Expand All'}</ThemedText>
    </Pressable>
  </View>;
});

function TierStatus({ tier, isNew }) {
  const complete = tier.total > 0 && tier.discovered === tier.total;
  // Already-completed tiers do not celebrate again on mounting or view switches.
  const celebrated = useRef(complete);
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!complete || celebrated.current) return undefined;
    celebrated.current = true;
    let active = true;
    let animation;
    AccessibilityInfo.isReduceMotionEnabled().then((reduceMotion) => {
      if (!active || reduceMotion) return;
      animation = Animated.sequence([
        Animated.timing(scale, { toValue: 1.06, duration: 110, useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1, duration: 190, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]);
      animation.start();
    }).catch(() => {});
    return () => { active = false; animation?.stop(); scale.setValue(1); };
  }, [complete, scale]);
  return (
    <View style={styles.dexTierLabelRow}>
      <ThemedText style={styles.dexTierHeading}>
        {tier.label || (tier.tierNumber == null ? 'UNRANKED' : `TIER ${tier.tierNumber}`)}
        {isNew ? <ThemedText style={styles.dexTierNew}>  NEW</ThemedText> : null}
      </ThemedText>
      <Animated.View style={{ flexShrink: 1, transform: [{ scale }] }}>
        <ThemedText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={styles.dexTierDiscovered}>
          {complete ? '✓ COMPLETE · ' : ''}{tier.discovered}/{tier.total}
        </ThemedText>
      </Animated.View>
    </View>
  );
}

export default function DoggyDexRoute() {
  const { user, profile, loading, error, retry } = useTrainerProfile();
  if (loading) return <SplashTransition />;
  if (error) return <Pressable onPress={retry}><ThemedText>Could not load your profile. Retry</ThemedText></Pressable>;
  if (needsFirstDiscovery(profile)) return <Redirect href="/first-discovery" />;
  return <DoggyDexScreen tutorialUid={user?.uid} tutorialNeeded={profile?.trainerPathState?.stage === 'complete' && profile.dexTutorialCompleted !== true} />;
}
export function DoggyDexScreen({ tutorialUid, tutorialNeeded, publicCollection = null, publicWelcome = false }) {
  const [showDexPhonetics] = useDoggyDexPhonetics();
  const readOnly = Boolean(publicCollection);
  const dexTour = useFeatureTour({ uid: readOnly ? null : tutorialUid, enabled: !readOnly && tutorialNeeded, feature: 'dex' });
  const playTourRef = useRef(null);
  const playStarting = useRef(false);
  const [playPromptDismissed, setPlayPromptDismissed] = useState(false);
  useEffect(() => { setPlayPromptDismissed(false); }, [tutorialUid]);
  const discoveredTourRef = useRef(null), unknownTourRef = useRef(null), coatsTourRef = useRef(null), progressTourRef = useRef(null);
  const tourScrollOffset = useRef(0);
  const [firstDiscovery, setFirstDiscovery] = useState(publicCollection?.profile.firstDiscovery || null);
  const [progressionProfile, setProgressionProfile] = useState(publicCollection?.profile || null);
  const [adventurerBreedIds, setAdventurerBreedIds] = useState([]);
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  useEffect(() => { if (isFocused) playStarting.current = false; }, [isFocused]);
  const router = useRouter();
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const localSearchParams = useLocalSearchParams();
  const [collection, setCollection] = useState([]);
  const [badges, setBadges] = useState([]);
  const [breedProgressRecords, setBreedProgressRecords] = useState(() => Object.entries(publicCollection?.records || {}).map(([breedId, record]) => ({ ...record, breedId })));
  const [playerProgress, setPlayerProgress] = useState(() => getLevelProgress(publicCollection?.profile.totalXP || 0));
  const playerProgressLevel = playerProgress.level;
  const [coatImageCatalog, setCoatImageCatalog] = useState({});
  const [breedDetailsById, setBreedDetailsById] = useState({});
  const [liveBreedCatalog, setLiveBreedCatalog] = useState(null);
  const [isSignedIn, setIsSignedIn] = useState(readOnly);
  const [needsUsernameSetup, setNeedsUsernameSetup] = useState(false);
  const [usernameSetupRequested, setUsernameSetupRequested] = useState(false);
  const [usernameSetupAttempt, setUsernameSetupAttempt] = useState(0);
  const [usernameSetupError, setUsernameSetupError] = useState(false);
  const cancelUsernameSetup = useCallback(() => setUsernameSetupRequested(false), []);
  const failUsernameSetup = useCallback(() => {
    setUsernameSetupRequested(false);
    setUsernameSetupError(true);
  }, []);
  const [checkedAuth, setCheckedAuth] = useState(readOnly || publicWelcome);
  const [landingCatalogCounts, setLandingCatalogCounts] = useState(null);
  const [syncNotice, setSyncNotice] = useState(null);
  const [collectionFilter, setCollectionFilter] = useState('all');
  const [collectionView, setCollectionView] = useState(() => cachedCollectionView || 'tier');
  const [unseenTierLevels, setUnseenTierLevels] = useState([]);
  const [collectionMilestones, setCollectionMilestones] = useState({});
  useEffect(() => {
    const filter = localSearchParams.collectionFilter;
    if (filter === 'completed' || filter === 'all') setCollectionFilter(filter);
  }, [localSearchParams.collectionFilter]);
  const tierVisibility = useTierVisibility({ uid: readOnly ? null : auth.currentUser?.uid, levels: unseenTierLevels, enabled: !readOnly && isFocused && collectionView === 'tier' });
  const [expandedBreedIds, setExpandedBreedIds] = useState(() => new Set());
  const [activeBreedLetter, setActiveBreedLetter] = useState(null);
  const [activeTier, setActiveTier] = useState(1);
  const [selectedCoatDetail, setSelectedCoatDetail] = useState(null);
  const authCheckIdRef = useRef(0);
  const dexScrollRef = useRef(null);
  const detailCoatScrollRef = useRef(null);

  useEffect(() => {
    if (!publicCollection) return;
    const profile = publicCollection.profile;
    setProgressionProfile(profile);
    setPlayerProgress(getLevelProgress(profile.totalXP));
    setFirstDiscovery(profile.firstDiscovery || null);
    setAdventurerBreedIds(profile.adventurerBreedIds || []);
    setCollectionMilestones(profile.collectionMilestones || {});
    setBreedProgressRecords(Object.entries(publicCollection.records).map(([breedId, record]) => ({ ...record, breedId })));
    setCollection([]);
    setBadges([]);
    setCheckedAuth(true);
    setIsSignedIn(true);
  }, [publicCollection]);

  useEffect(() => {
    if (readOnly) return;
    if (cachedCollectionView !== null) return;
    let isActive = true;
    AsyncStorage.getItem(COLLECTION_VIEW_KEY).then((savedView) => {
      // A tap made while storage loads takes precedence over the saved value.
      if (!isActive || cachedCollectionView !== null) return;
      cachedCollectionView = savedView === 'az' ? 'az' : 'tier';
      setCollectionView(cachedCollectionView);
    }).catch((error) => console.warn('Failed to load collection view', error));
    return () => { isActive = false; };
  }, [readOnly]);

  useEffect(() => {
    if (readOnly) return;
    let unsubscribeProfile;
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      unsubscribeProfile?.();
      setPlayerProgress(getLevelProgress(0));
      setFirstDiscovery(null);
      setProgressionProfile(null);
      setAdventurerBreedIds([]);
      setUnseenTierLevels([]);
      setCollectionMilestones({});
      if (user) {
        unsubscribeProfile = onSnapshot(doc(db, 'users', user.uid), (snapshot) => {
          if (auth.currentUser?.uid !== user.uid) return;
          setPlayerProgress(getLevelProgress(snapshot.data()?.totalXP));
          setFirstDiscovery(snapshot.data()?.firstDiscovery || null);
          const profile = snapshot.data();
          setProgressionProfile(profile);
          setAdventurerBreedIds(profile?.trainerStyle === 'adventurer' && Array.isArray(profile.adventurerBreedIds) ? profile.adventurerBreedIds : []);
          setUnseenTierLevels(snapshot.data()?.unseenTierUnlocks || []);
          setCollectionMilestones(snapshot.data()?.collectionMilestones || {});
        }, (error) => {
          console.warn('Failed to sync collection rank', error);
        });
      }
    });
    return () => {
      unsubscribeAuth();
      unsubscribeProfile?.();
    };
  }, [readOnly]);
  const rewardHighlights = useMemo(() => {
    try {
      const rawHighlights = localSearchParams?.rewardHighlights;
      const rawValue = Array.isArray(rawHighlights) ? rawHighlights[0] : rawHighlights;
      const parsed = rawValue ? JSON.parse(rawValue) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      console.warn('Failed to parse reward highlights', error);
      return [];
    }
  }, [localSearchParams]);
  const highlightedBreedIds = useMemo(() => new Set(
    rewardHighlights
      .filter((highlight) => highlight?.type === 'breed')
      .map((highlight) => String(highlight.breedId || ''))
      .filter(Boolean)
  ), [rewardHighlights]);
  const highlightedCoatIds = useMemo(() => new Set(
    rewardHighlights
      .filter((highlight) => highlight?.type === 'coat')
      .map((highlight) => String(highlight.coatId || ''))
      .filter(Boolean)
  ), [rewardHighlights]);

  useEffect(() => {
    if (readOnly) return;
    let isCancelled = false;

    Promise.all([
      getCountFromServer(firestoreCollection(db, 'breeds')),
      getCountFromServer(firestoreCollection(db, 'coats')),
    ]).then(([breedCountSnapshot, coatCountSnapshot]) => {
      if (isCancelled) return;
      setLandingCatalogCounts({
        breeds: breedCountSnapshot.data().count,
        coats: coatCountSnapshot.data().count,
      });
    }).catch((error) => {
      console.warn('Failed to load live welcome catalog totals', error);
    });

    return () => {
      isCancelled = true;
    };
  }, [readOnly]);

  const loadCollection = useCallback(async () => {
    if (readOnly) return [];
    try {
      const stored = await AsyncStorage.getItem('dogCollection');
      const parsed = stored ? JSON.parse(stored) : [];
      const normalized = Array.isArray(parsed) ? parsed : [];
      setCollection(normalized);
      return normalized;
    } catch (e) {
      console.warn('Failed to load collection', e);
      setCollection([]);
      return [];
    }
  }, [readOnly]);

  const loadBadges = useCallback(async () => {
    if (readOnly) return [];
    try {
      const stored = await AsyncStorage.getItem(BREED_BADGES_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        const normalized = Array.isArray(parsed) ? parsed : [];
        setBadges(normalized);
        return normalized;
      }

      setBadges([]);
      return [];
    } catch (e) {
      console.warn('Failed to load breed badges', e);
      setBadges([]);
      return [];
    }
  }, [readOnly]);

  const persistLocalProgress = useCallback(async (nextCollection, nextBadges) => {
    if (readOnly) return;
    try {
      await AsyncStorage.setItem('dogCollection', JSON.stringify(nextCollection));
      await AsyncStorage.setItem(BREED_BADGES_KEY, JSON.stringify(nextBadges));
    } catch (e) {
      console.warn('Failed to persist local progress', e);
    }
  }, [readOnly]);

  const loadRemoteProgress = useCallback(async (uid, localCollection = [], localBadges = []) => {
    if (readOnly || !uid) {
      return;
    }

    try {
      const breedRecords = await loadBreedProgress(uid);
      setBreedProgressRecords(breedRecords);
      const remoteCollection = [...new Set(
        breedRecords.flatMap((breed) => Array.isArray(breed.unlockedCoats) ? breed.unlockedCoats : [])
      )];
      const remoteBadges = breedRecords
        .filter((breed) => breed.discovered)
        .map((breed) => breed.breedName || breed.breedId)
        .filter(Boolean);

      setCollection(remoteCollection.length ? remoteCollection : localCollection);
      setBadges(remoteBadges.length ? remoteBadges : localBadges);
      await persistLocalProgress(
        remoteCollection.length ? remoteCollection : localCollection,
        remoteBadges.length ? remoteBadges : localBadges
      );

      setSyncNotice(null);
    } catch (e) {
      console.warn('Failed to sync cloud progress', e);
      setBreedProgressRecords([]);
      setSyncNotice('Cloud sync is unavailable. Showing device-saved progress.');
    }
  }, [persistLocalProgress, readOnly]);

  useEffect(() => {
    if (!readOnly && isFocused && isSignedIn && auth.currentUser?.uid) loadRemoteProgress(auth.currentUser.uid);
  }, [isFocused, isSignedIn, loadRemoteProgress, readOnly]);

  useEffect(() => {
    // The root gate has already resolved auth before mounting the public chooser.
    // It also owns unmounting this route when the user signs in.
    if (readOnly || publicWelcome) return;
    let isActive = true;
    let loggedOutSettleTimer = null;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const authCheckId = authCheckIdRef.current + 1;
      authCheckIdRef.current = authCheckId;
      const isCurrentAuthCheck = () =>
        isActive
        && authCheckIdRef.current === authCheckId
        && auth.currentUser?.uid === user?.uid;

      if (!isActive) {
        return;
      }

      setCheckedAuth(false);
      setIsSignedIn(Boolean(user));

      if (!user) {
        setNeedsUsernameSetup(false);
        setCollection([]);
        setBadges([]);
        setBreedProgressRecords([]);
        clearTimeout(loggedOutSettleTimer);
        loggedOutSettleTimer = setTimeout(() => {
          if (isActive && !auth.currentUser && !isSignInTransitionPending()) {
            setCheckedAuth(true);
          }
        }, 350);
        return;
      }

      clearTimeout(loggedOutSettleTimer);

      if (requiresEmailVerification(user)) {
        // The root Stack.Protected guard owns verification navigation.
        return;
      }

      try {
        await upsertUserProfile(user);
      } catch (profileError) {
        console.warn('Failed to sync user profile', profileError);
      }

      if (!isCurrentAuthCheck()) {
        return;
      }

      try {
        const storedUsername = await getUserProfileUsername(user.uid);

        if (!isCurrentAuthCheck()) {
          return;
        }

        if (!hasUsername(storedUsername)) {
          setNeedsUsernameSetup(true);
          setCheckedAuth(true);
          return;
        }
      } catch (usernameCheckError) {
        console.warn('Failed to check username requirement', usernameCheckError);
        if (isCurrentAuthCheck()) {
          setSyncNotice('Could not verify your profile. Please check your connection and try again.');
          setCheckedAuth(true);
        }
        return;
      }

      if (isCurrentAuthCheck()) {
        setNeedsUsernameSetup(false);
      }

      const localCollection = await loadCollection();
      if (!isCurrentAuthCheck()) {
        return;
      }

      const localBadges = await loadBadges();
      if (!isCurrentAuthCheck()) {
        return;
      }

      await loadRemoteProgress(user.uid, localCollection, localBadges);
      if (isCurrentAuthCheck()) {
        setCheckedAuth(true);
      }
    });

    return () => {
      isActive = false;
      clearTimeout(loggedOutSettleTimer);
      authCheckIdRef.current += 1;
      unsubscribe();
    };
  }, [loadBadges, loadCollection, loadRemoteProgress, router, readOnly, publicWelcome]);

  useEffect(() => {
    let isActive = true;

    async function loadCoatImageCatalog() {
      try {
        const [coatsSnapshot, breedsSnapshot] = await Promise.all([
          getDocs(firestoreCollection(db, 'coats')),
          getDocs(firestoreCollection(db, 'breeds')),
        ]);
        if (!isActive) return;

        const catalogByBreed = {};
        const breedDetails = {};
        breedsSnapshot.docs.forEach((breedDoc) => {
          const data = breedDoc.data() || {};
          const breedId = typeof data.breed_id === 'string' && data.breed_id.trim()
            ? data.breed_id.trim()
            : breedDoc.id;
          const breedName = typeof data.breed_name === 'string' ? data.breed_name.trim() : '';
          const entry = {
            breedName,
            originCountry: data.origin_country,
            sizeCategory: data.size_category,
            energyLevel: data.energy_level,
            heightMinInches: data.height_min_inches,
            heightMaxInches: data.height_max_inches,
            categoryTags: Array.isArray(data.category_tags) ? data.category_tags : [],
            historicalPurpose: data.historical_purpose,
            funFact: data.fun_fact,
          };

          [breedId, breedDoc.id, toSafeKey(breedName)].filter(Boolean).forEach((key) => {
            breedDetails[String(key)] = entry;
          });
        });
        const coatEntries = await Promise.all(coatsSnapshot.docs.map(async (coatDoc) => {
          const data = coatDoc.data() || {};
          const breedId = typeof data.breed_id === 'string' ? data.breed_id.trim() : '';
          const imgFilename = typeof data.img_filename === 'string' ? data.img_filename.trim() : '';
          const imageExists = !!data.image_exists;
          if (!breedId || !imgFilename || !imageExists) return null;

          const colorName = typeof data.color_name === 'string' ? data.color_name.trim() : '';
          const coatName = typeof data.coat_name === 'string' ? data.coat_name.trim() : '';
          const coatId = data.coat_id != null ? String(data.coat_id) : '';
          const localAsset = getLocalImgAsset(imgFilename);
          let imageSource = localAsset;

          if (!imageSource) {
            try {
              imageSource = await getDownloadURL(storageRef(storage, `img/${imgFilename}`));
            } catch {
              imageSource = null;
            }
          }

          return {
            breedId,
            keys: [
              coatDoc.id,
              toSafeKey(coatDoc.id),
              colorName ? `${breedId}__${toSafeKey(colorName)}` : null,
              coatName,
              coatName ? toSafeKey(coatName) : null,
              coatId,
              imgFilename,
            ].filter(Boolean).map(String),
            entry: {
              imgFilename,
              colorName,
              imageSource,
            },
          };
        }));

        if (!isActive) return;

        coatEntries.filter(Boolean).forEach(({ breedId, keys, entry }) => {
          if (!catalogByBreed[breedId]) catalogByBreed[breedId] = {};
          keys.forEach((key) => {
            catalogByBreed[breedId][key] = entry;
          });
        });

        const coatsByBreed = new Map();
        coatsSnapshot.docs.forEach((coatDoc) => {
          const coat = coatDoc.data();
          const coats = coatsByBreed.get(coat.breed_id) || [];
          coats.push({ ...coat, coat_name: coat.coat_name || coatDoc.id });
          coatsByBreed.set(coat.breed_id, coats);
        });
        setLiveBreedCatalog(breedsSnapshot.docs.map((breedDoc) => ({
          ...breedDoc.data(),
          breed_id: breedDoc.id,
          coats: coatsByBreed.get(breedDoc.id) || [],
        })));
        setCoatImageCatalog(catalogByBreed);
        setBreedDetailsById(breedDetails);
      } catch (error) {
        console.warn('Failed to load DoggyDex coat image catalog', error);
      }
    }

    loadCoatImageCatalog();

    return () => {
      isActive = false;
    };
  }, []);

  const breedCatalog = useMemo(() => {
    const baseCatalog = buildBreedCatalog(liveBreedCatalog || dogBreedsData.breeds, !liveBreedCatalog);

    return baseCatalog.map((breed) => {
      const imageCatalogForBreed = coatImageCatalog[breed.id] || {};
      const coats = breed.coats.map((coat) => {
        const matchingImageEntry = getCoatLookupKeys(breed.id, coat)
          .map((key) => imageCatalogForBreed[String(key)])
          .find(Boolean);

        if (!matchingImageEntry?.imgFilename) return coat;

        return {
          ...coat,
          imgFilename: matchingImageEntry.imgFilename,
          imageSource: matchingImageEntry.imageSource || getLocalImgAsset(matchingImageEntry.imgFilename),
          colorName: coat.colorName || matchingImageEntry.colorName,
        };
      });

      return { ...breed, coats };
    });
  }, [coatImageCatalog, liveBreedCatalog]);
  const rankSections = useMemo(() => {
    const progressByBreed = new Map();

    breedProgressRecords.forEach((record) => {
      const keys = [
        record?.breedId,
        record?.breedName,
        toSafeKey(record?.breedName),
      ].filter(Boolean);

      keys.forEach((key) => progressByBreed.set(String(key), record));
    });

    const localBadgeSet = new Set((badges || []).map((badge) => String(badge).toLowerCase()));
    const localCollectionSet = new Set((collection || []).map((coatId) => String(coatId)));

    const breeds = breedCatalog.map((breed) => {
      const record = progressByBreed.get(breed.id) || progressByBreed.get(breed.name) || progressByBreed.get(toSafeKey(breed.name));
      const unlockedCoatSet = new Set([
        ...(Array.isArray(record?.unlockedCoats) ? record.unlockedCoats.map(String) : []),
        ...localCollectionSet,
      ]);
      const unlockedCoats = breed.coats.filter((coat) => {
        const isProgressUnlocked = [coat.id, ...(Array.isArray(coat.aliases) ? coat.aliases : [])]
          .filter(Boolean)
          .some((coatId) => unlockedCoatSet.has(String(coatId)));

        return isProgressUnlocked && Boolean(resolveCoatImageSource(breed.id, coat, coatImageCatalog));
      });
      const isDiscovered = Boolean(record?.discovered)
        || localBadgeSet.has(breed.name.toLowerCase())
        || unlockedCoats.length > 0;

      return {
        ...breed,
        isLegendary: trainerPathConfig.legendaryTier.slots.some(slot => slot.breedId === breed.id),
        progressRank: getPersonalizedUnlockLevel(breed.id, progressionProfile, breed.progressRank),
        isDiscovered,
        isLocked: !isDiscovered && !isQuizBreedEligible(getPersonalizedUnlockLevel(breed.id, progressionProfile, breed.progressRank), playerProgressLevel, breed.id, adventurerBreedIds),
        unlockedCoats,
        isComplete: unlockedCoats.length >= breed.totalCoats && breed.totalCoats > 0,
      };
    });

    const sectionsByRank = new Map();

    breeds.forEach((breed) => {
      const sectionKey = breed.isLegendary ? 'legendary' : breed.progressRank;
      if (!sectionsByRank.has(sectionKey)) {
        sectionsByRank.set(sectionKey, []);
      }

      sectionsByRank.get(sectionKey).push(breed);
    });

    return Array.from(sectionsByRank.entries())
      .map(([sectionKey, rankBreeds]) => {
        const discoveredBreeds = rankBreeds.filter((breed) => breed.isDiscovered);
        const unlockedCoats = rankBreeds.reduce((sum, breed) => sum + breed.unlockedCoats.length, 0);
        const totalCoats = rankBreeds.reduce((sum, breed) => sum + breed.totalCoats, 0);

        return {
          sectionKey,
          isLegendary: sectionKey === 'legendary',
          progressRank: rankBreeds[0].progressRank,
          breeds: rankBreeds,
          discoveredBreeds,
          isUnlocked: discoveredBreeds.length > 0,
          unlockedCoats,
          totalCoats,
        };
      })
      .sort((a, b) => {
        if (a.isUnlocked !== b.isUnlocked) {
          return a.isUnlocked ? -1 : 1;
        }

        return (a.progressRank ?? Infinity) - (b.progressRank ?? Infinity);
      });
  }, [adventurerBreedIds, badges, breedCatalog, breedProgressRecords, coatImageCatalog, collection, playerProgressLevel, progressionProfile]);
  const totalDiscoveredBreeds = rankSections.reduce((sum, section) => sum + section.discoveredBreeds.length, 0);
  const totalBreedCount = breedCatalog.length;
  const allBreedsDiscovered = totalBreedCount > 0 && totalDiscoveredBreeds === totalBreedCount;
  const totalUnlockedCoats = rankSections.reduce((sum, section) => sum + section.unlockedCoats, 0);
  const totalAvailableCoats = landingCatalogCounts?.coats
    ?? breedCatalog.reduce((sum, breed) => sum + breed.totalCoats, 0);
  const totalCompleteBreeds = rankSections.reduce(
    (sum, section) => sum + section.breeds.filter((breed) => breed.isComplete).length,
    0,
  );
  const breedsDiscoveredPercent = getProgressPercent(totalDiscoveredBreeds, totalBreedCount);
  const allCoatsUnlocked = totalAvailableCoats > 0 && totalUnlockedCoats >= totalAvailableCoats;
  const allBreedsComplete = totalBreedCount > 0 && totalCompleteBreeds === totalBreedCount;
  const coatsUnlockedPercent = getProgressPercent(totalUnlockedCoats, totalAvailableCoats);
  const breedsCompletePercent = getProgressPercent(totalCompleteBreeds, totalBreedCount);
  const filteredBreeds = useMemo(() => rankSections
    .flatMap((section) => section.breeds)
    .filter((breed) => {
      if (collectionFilter === 'completed') return breed.isComplete;
      if (collectionFilter === 'in-progress') return breed.isDiscovered && !breed.isComplete;
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })), [collectionFilter, rankSections]);
  const availableBreedLetters = useMemo(() => Array.from(new Set(
    filteredBreeds
      .map((breed) => breed.name.trim().charAt(0).toUpperCase())
      .filter((letter) => /^[A-Z]$/.test(letter)),
  )), [filteredBreeds]);
  const tierProgress = useMemo(() => new Map(
    [...rankSections]
      .sort((a, b) => (a.progressRank ?? Infinity) - (b.progressRank ?? Infinity))
      .map((section, index) => [section.sectionKey, {
        tierNumber: usesOpeningProgression(progressionProfile) ? getPersonalizedTier(section.breeds[0]?.id, progressionProfile) : section.progressRank == null ? null : index + 1,
        label: section.isLegendary ? 'LEGENDARY' : usesOpeningProgression(progressionProfile) && section.progressRank == null ? (progressionProfile.onboarding?.firstDiscoveryVersion === 3 ? 'OTHER BREEDS' : progressionProfile.starterTierAssignments ? 'FIRST DOG' : 'STARTER POOL') : null,
        discovered: section.discoveredBreeds.length,
        total: section.breeds.length + (progressionProfile?.onboarding?.firstDiscoveryVersion === 3 && !section.isLegendary && section.progressRank != null
          && trainerPathConfig.paths[progressionProfile.selectedTrainerPath]?.tiers.find(t => trainerPathConfig.unlockLevels[t.number - 1] === section.progressRank)?.entries.includes('wildcard')
          && !progressionProfile.trainerPathState?.wildcardAssignments?.[getPersonalizedTier(section.breeds[0]?.id, progressionProfile)] ? 1 : 0),
      }]),
  ), [rankSections, progressionProfile]);
  const tierBreeds = useMemo(() => withDexWildcardSlots(rankSections
    .flatMap((section) => section.breeds), progressionProfile, trainerPathConfig)
    .sort((a, b) => {
      if (a.isLegendary !== b.isLegendary) return a.isLegendary ? 1 : -1;
      if (a.isLegendary) return trainerPathConfig.legendaryTier.slots.findIndex(slot => slot.breedId === a.id) - trainerPathConfig.legendaryTier.slots.findIndex(slot => slot.breedId === b.id);
      // Unassigned starter choices stay together until the First Dog is chosen.
      const unrankedOrder = usesOpeningProgression(progressionProfile) ? -1 : Infinity;
      const rankOrder = (a.progressRank ?? unrankedOrder) - (b.progressRank ?? unrankedOrder);
      if (!rankOrder && a.progressRank != null && b.progressRank != null) {
        const selectedType = progressionProfile?.selectedTrainerPath || progressionProfile?.trainerStyle;
        const typeOrder = dexTypePosition(a, selectedType) - dexTypePosition(b, selectedType);
        if (typeOrder) return typeOrder;
      }
      if (progressionProfile?.onboarding?.firstDiscoveryVersion === 3 && !rankOrder && a.progressRank != null) {
        const tier = a.tierNumber || getPersonalizedTier(a.id, progressionProfile);
        const entries = trainerPathConfig.paths[progressionProfile.selectedTrainerPath]?.tiers[tier - 1]?.entries || [];
        return dexTierPosition(a, entries) - dexTierPosition(b, entries);
      }
      if (!rankOrder && a.progressRank == null && b.progressRank == null) {
        const firstDogOrder = Number(b.id === firstDiscovery?.breedId) - Number(a.id === firstDiscovery?.breedId);
        if (firstDogOrder) return firstDogOrder;
      }
      return rankOrder || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    }), [rankSections, progressionProfile, firstDiscovery?.breedId]);
  const visibleBreeds = collectionView === 'az' ? filteredBreeds : tierBreeds;
  const unlockedTierNumbers = useMemo(() => getUnlockedTierNumbers(rankSections, tierProgress), [rankSections, tierProgress]);
  const expandableBreedIds = useMemo(() => getExpandableBreedIds(visibleBreeds), [visibleBreeds]);
  const listRows = useMemo(() => buildDexListRows(visibleBreeds, collectionView, tierProgress), [visibleBreeds, collectionView, tierProgress]);
  const listNavigation = useDexListNavigation(dexScrollRef, listRows, collectionView);
  const { scrollToRow, capture: captureScrollAnchor, rememberView } = listNavigation;
  const changeCollectionView = useCallback((nextView) => {
    if (nextView === collectionView) return;
    playTouchSound();
    if (!readOnly) cachedCollectionView = nextView;
    rememberView();
    setCollectionView(nextView);
    if (!readOnly) AsyncStorage.setItem(COLLECTION_VIEW_KEY, nextView)
      .catch((error) => console.warn('Failed to save collection view', error));
  }, [collectionView, readOnly, rememberView]);

  const allVisibleBreedsExpanded = expandableBreedIds.length > 0 && expandableBreedIds.every(id => expandedBreedIds.has(id));
  const toggleAllBreeds = useCallback((anchorId) => {
    if (!expandableBreedIds.length) return;
    captureScrollAnchor(anchorId, true);
    playTouchSound();
    // The virtualizer already bounds the work. Commit the label and mounted
    // cards together, without a pending/disabled render between press and resize.
    setExpandedBreedIds(current => toggleVisibleBreedExpansion(current, expandableBreedIds));
  }, [expandableBreedIds, captureScrollAnchor]);
  const discoveredTourBreed = useMemo(() => visibleBreeds.find(b => b.isDiscovered), [visibleBreeds]);
  const unknownTourBreed = useMemo(() => visibleBreeds.find(b => !b.isDiscovered && !b.isWildcardSlot), [visibleBreeds]);
  const selectedDetailBreed = useMemo(() => {
    if (!selectedCoatDetail?.breedId) return null;
    return rankSections
      .flatMap((section) => section.breeds)
      .find((breed) => breed.isDiscovered && String(breed.id) === String(selectedCoatDetail.breedId)) || null;
  }, [selectedCoatDetail?.breedId, rankSections]);
  const selectedDetailCoats = selectedDetailBreed?.unlockedCoats || [];
  const selectedDetailCoatIndex = Math.max(0, selectedDetailCoats.findIndex(
    (coat) => String(coat.id) === String(selectedCoatDetail?.coatId),
  ));
  const selectedDetailCoat = selectedDetailCoats[selectedDetailCoatIndex] || null;
  const selectedBreedDetails = selectedDetailBreed
    ? breedDetailsById[selectedDetailBreed.id] || breedDetailsById[toSafeKey(selectedDetailBreed.name)] || {}
    : {};
  const selectedBreedHeight = formatBreedHeight(
    selectedBreedDetails.heightMinInches,
    selectedBreedDetails.heightMaxInches,
  );
  const detailLayout = getBreedDetailLayout(viewportWidth, viewportHeight, insets);
  const { imageWidth: detailImageWidth, pageWidth: detailPageWidth, imageHeight: detailImageHeight } = detailLayout;
  useEffect(() => {
    setActiveBreedLetter(availableBreedLetters[0] || null);
  }, [availableBreedLetters, collectionFilter]);
  const toggleBreedExpanded = useCallback((breedId) => {
    captureScrollAnchor(String(breedId));
    playTouchSound();
    setExpandedBreedIds((currentIds) => {
      const nextIds = new Set(currentIds);
      if (nextIds.has(breedId)) nextIds.delete(breedId);
      else nextIds.add(breedId);
      return nextIds;
    });
  }, [captureScrollAnchor]);
  const openCoatDetail = useCallback((breedId, coatId) => {
    playTouchSound();
    setSelectedCoatDetail({ breedId, coatId, sessionKey: Date.now() });
  }, []);
  const closeCoatDetail = useCallback(() => {
    playSoundEffect(SFX.PAGE_TURN);
    setSelectedCoatDetail(null);
  }, []);
  const handleDetailCoatSwipe = useCallback((event) => {
    if (!selectedDetailBreed || detailPageWidth <= 0) return;
    const nextIndex = Math.round(event.nativeEvent.contentOffset.x / detailPageWidth);
    const nextCoat = selectedDetailBreed.unlockedCoats[nextIndex];
    if (!nextCoat || String(nextCoat.id) === String(selectedCoatDetail?.coatId)) return;
    playTouchSound();
    setSelectedCoatDetail((current) => current ? { ...current, coatId: nextCoat.id } : current);
  }, [detailPageWidth, selectedDetailBreed, selectedCoatDetail?.coatId]);
  const scrollToBreedLetter = useCallback(letter => {
    playTouchSound();
    setActiveBreedLetter(letter);
    scrollToRow(findDexSectionIndex(listRows, 'az', letter));
  }, [scrollToRow, listRows]);
  const scrollToTier = useCallback(tier => {
    if (!unlockedTierNumbers.has(tier)) return;
    playTouchSound();
    setActiveTier(tier);
    scrollToRow(findDexSectionIndex(listRows, 'tier', tier));
  }, [scrollToRow, listRows, unlockedTierNumbers]);
  const handleDexScroll = useCallback((event) => {
    const y = event.nativeEvent.contentOffset.y;
    tourScrollOffset.current = y;
  }, []);
  const visibilityHandler = useRef(null);
  visibilityHandler.current = ({ viewableItems }) => {
    const first = viewableItems.find(token => token.isViewable)?.item;
    if (first) {
      if (collectionView === 'az') setActiveBreedLetter(first.letter);
      else if (first.tier?.tierNumber) setActiveTier(first.tier.tierNumber);
    }
    tierVisibility.onViewableLevels(collectionView === 'tier'
      ? viewableItems.filter(token => token.isViewable).map(token => token.item.breed.progressRank) : []);
  };
  const onViewableItemsChanged = useCallback(info => visibilityHandler.current?.(info), []);
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 1 }).current;
  // The tutorial adapter shares the same scroll owner as section navigation.
  const tourScrollRef = useRef(null);
  tourScrollRef.current = { scrollTo: ({ y, animated }) => { listNavigation.cancel(); dexScrollRef.current?.scrollToOffset({ offset: y, animated }); } };
  const renderBreed = useCallback(({ item: row }) => {
    const { breed, tier } = row;
    return <View style={styles.dexListRow}>
      {row.startsTier ? <View style={[styles.dexTierMarker, row.first && styles.dexTierMarkerFirst]}>
        <View style={styles.dexSectionHeadingCard}>
          <TierStatus tier={tier} isNew={unseenTierLevels.includes(breed.progressRank)} />
          <DexExpansionControl expanded={allVisibleBreedsExpanded} disabled={!expandableBreedIds.length}
            anchorId={row.id} onPress={toggleAllBreeds} />
        </View>

      </View> : null}
      <View style={styles.dexAlphabetSection}>
        {row.startsLetter ? <View style={styles.dexSectionHeadingCard}>
          <View style={[styles.dexLetterMarker, styles.dexLetterHeadingRow]}>
            <ThemedText style={styles.dexLetterMarkerText}>{row.letter}</ThemedText>
          </View>
          <DexExpansionControl expanded={allVisibleBreedsExpanded} disabled={!expandableBreedIds.length}
            anchorId={row.id} onPress={toggleAllBreeds} />
        </View> : null}
        {breed.isWildcardSlot ? <View style={[styles.dexBreedCard, styles.wildcardSlot]} accessibilityLabel={'Tier ' + breed.tierNumber + ' wildcard, not chosen yet'}>
          <MaterialIcons name="auto-awesome" size={24} color={DoggyDexTheme.colors.gold} />
          <View><ThemedText style={{ fontWeight: '800', color: DoggyDexTheme.colors.text }}>Wildcard</ThemedText>
          <ThemedText style={{ color: DoggyDexTheme.colors.textSecondary }}>A mystery friend for this tier</ThemedText></View>
        </View> : <DexBreedCard breed={breed} isExpanded={breed.isDiscovered && expandedBreedIds.has(breed.id)}
          isHighlightedBreed={breed.isDiscovered && highlightedBreedIds.has(String(breed.id))}
          progressionProfile={progressionProfile} firstDiscovery={firstDiscovery}
          coatImageCatalog={coatImageCatalog} highlightedCoatIds={highlightedCoatIds}
          toggleBreedExpanded={toggleBreedExpanded} openCoatDetail={openCoatDetail}
          cardRef={breed.id === discoveredTourBreed?.id ? discoveredTourRef : breed.id === unknownTourBreed?.id ? unknownTourRef : undefined}
          coatsRef={breed.id === discoveredTourBreed?.id ? coatsTourRef : undefined} />}
      </View>
    </View>;
  }, [unseenTierLevels, expandedBreedIds, highlightedBreedIds, progressionProfile, firstDiscovery,
    coatImageCatalog, highlightedCoatIds, toggleBreedExpanded, openCoatDetail, discoveredTourBreed?.id, unknownTourBreed?.id,
    allVisibleBreedsExpanded, expandableBreedIds.length, toggleAllBreeds]);
  const awaitingSignIn = isSignInTransitionPending();
  useEffect(() => {
    if (isFocused && checkedAuth && !awaitingSignIn && (isSignedIn || needsUsernameSetup) && auth.currentUser) void startLobbyMusic();
  }, [isFocused, checkedAuth, awaitingSignIn, isSignedIn, needsUsernameSetup]);
  if (!checkedAuth || awaitingSignIn) {
    return <SplashTransition />;
  }

  if (!isSignedIn || needsUsernameSetup) {
    const welcome = (
      <ThemedView style={styles.container}>
        <View style={styles.chooserContainer}>
          <View style={styles.chooserBgOverlay} pointerEvents="none" />
          <FrostedGlassCard style={[styles.chooserGlassCard, styles.landingCard, { borderWidth: 0 }]}>
            <View pointerEvents="none" style={styles.cardDecorLayer}>
              <MaterialIcons name="pets" size={44} color={DoggyDexTheme.colors.text} style={styles.decorPawTop} />
              <MaterialIcons name="pets" size={36} color={DoggyDexTheme.colors.text} style={styles.decorPawBottom} />
              <MaterialIcons name="pets" size={28} color={DoggyDexTheme.colors.text} style={styles.decorPawSmall} />
              <MaterialIcons name="horizontal-rule" size={72} color={DoggyDexTheme.colors.text} style={styles.decorBoneLeft} />
              <MaterialIcons name="horizontal-rule" size={58} color={DoggyDexTheme.colors.text} style={styles.decorBoneRight} />
            </View>
            <View pointerEvents="none" style={styles.logoGlow} />
            <DoggyDexHeader style={styles.landingLogo} />
            <ThemedText style={styles.landingHeading}>Welcome, Trainer!</ThemedText>
            <ThemedText style={styles.landingSubtitle}>
              {needsUsernameSetup
                ? 'Finish your profile to save quiz progress and build your DoggyDex.'
                : 'Collect every breed, unlock every coat, and complete your DoggyDex.'}
            </ThemedText>
            <ThemedText style={styles.previewLabel}>Start your collection</ThemedText>
            <View style={styles.collectionPreviewRow}>
              {LANDING_PREVIEW_DOGS.map((source, index) => (
                <View key={`dog-${index}`} style={styles.previewCircle}>
                  <Image source={source} style={styles.previewImage} contentFit="cover" />
                </View>
              ))}
              {[0, 1].map((index) => (
                <View key={`locked-${index}`} style={[styles.previewCircle, styles.previewLockedCircle]}>
                  <MaterialIcons name="pets" size={21} color="#B7A58F" />
                </View>
              ))}
            </View>
            <ThemedText style={styles.previewStatLine}>
              {landingCatalogCounts
                ? <><ThemedText style={styles.previewStatNumber}>{landingCatalogCounts.breeds}</ThemedText>{' breeds • '}<ThemedText style={styles.previewStatNumber}>600+</ThemedText>{' coat variations'}</>
                : 'Discover breeds and coat variations'}
            </ThemedText>
            <View style={styles.chooserCards}>
              <Pressable
                style={({ hovered, pressed }) => [
                  styles.chooserCard,
                  styles.landingActionCard,
                  { backgroundColor: '#FFF9F3' },
                  (hovered || pressed) && [styles.chooserCardHover, { transform: [{ scale: 1.035 }] }],
                  pressed && styles.buttonPressed,
                ]}
                onPress={() => {
                  if (needsUsernameSetup) {
                    if (usernameSetupError) {
                      setUsernameSetupError(false);
                      setUsernameSetupAttempt(value => value + 1);
                    }
                    setUsernameSetupRequested(true);
                  } else router.replace('/signup');
                }}>
                {({ hovered, pressed }) => (
                  <>
                    <GameIcon name={needsUsernameSetup ? 'person' : 'person-add'} size={25} compact style={styles.landingActionIcon} />
                    <View style={styles.chooserCardTextWrap}>
                      <ThemedText style={[styles.chooserCardTitle, (hovered || pressed) && styles.chooserCardTitleHover]}>
                        {needsUsernameSetup ? 'Continue Setup' : 'Create Account'}
                      </ThemedText>
                      <ThemedText style={styles.chooserCardBody}>
                        {usernameSetupError ? 'Could not load setup. Tap to retry.' : needsUsernameSetup ? 'Choose your trainer name' : 'Begin your collection'}
                      </ThemedText>
                    </View>
                    <MaterialIcons name="chevron-right" size={26} color={DoggyDexTheme.colors.textSecondary} />
                  </>
                )}
              </Pressable>
              {!isSignedIn ? <Pressable
                style={({ hovered, pressed }) => [
                  styles.chooserCard,
                  styles.landingActionCard,
                  (hovered || pressed) && [styles.chooserCardHover, { transform: [{ scale: 1.035 }] }],
                  pressed && styles.buttonPressed,
                ]}
                onPress={() => {
                  router.replace('/login');
                }}>
                {({ hovered, pressed }) => (
                  <>
                    <GameIcon name="login" size={25} compact style={styles.landingActionIcon} />
                    <View style={styles.chooserCardTextWrap}>
                      <ThemedText style={[styles.chooserCardTitle, (hovered || pressed) && styles.chooserCardTitleHover]}>Sign in</ThemedText>
                      <ThemedText style={styles.chooserCardBody}>Continue your journey</ThemedText>
                    </View>
                    <MaterialIcons name="chevron-right" size={26} color={DoggyDexTheme.colors.textSecondary} />
                  </>
                )}
              </Pressable> : null}
            </View>
          </FrostedGlassCard>
        </View>
      </ThemedView>
    );
    const welcomeHandoff = publicWelcome ? welcome : <View style={{ flex: 1 }}>{welcome}<SplashHandoff visible={false} loading={false} /></View>;
    return needsUsernameSetup ? <UsernameSetupHandoff
      key={`${auth.currentUser?.uid}-${usernameSetupAttempt}`}
      requested={usernameSetupRequested} preparedUserId={auth.currentUser?.uid}
      onError={failUsernameSetup} onCancel={cancelUsernameSetup}
    >{welcomeHandoff}</UsernameSetupHandoff> : welcomeHandoff;
  }

  return (
    <ThemedView style={styles.dexScreen}>
      <DoggyDexNavigation title={readOnly ? `${publicCollection.profile.username || publicCollection.profile.displayName || 'Trainer'}'s DoggyDex` : undefined}
        backLabel={readOnly ? 'Back to trainer profile' : 'Back to home'}
        onBack={() => {
          playTouchSound();
          if (readOnly) {
            if (router.canGoBack()) router.back();
            else router.replace({ pathname: '/profile', params: { uid: publicCollection.userId } });
          } else router.replace('/');
        }}
        rightAction={!readOnly ? <Pressable
            ref={playTourRef}
            collapsable={false}
            accessibilityLabel="Play quiz"
            accessibilityRole="button"
            onPress={() => {
              playTouchSound();
              if (playStarting.current) return;
              playStarting.current = true;
              setPlayPromptDismissed(true);
              if (dexTour.active) void dexTour.finish();
              router.push('/quiz');
            }}
            style={({ pressed }) => [styles.dexNavButton, styles.dexPlayButton, pressed && styles.buttonPressed]}
          >
            <MaterialIcons name="play-arrow" size={24} color="#FFFFFF" />
          </Pressable> : null} />
      <FlashList
        ref={dexScrollRef}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        style={[styles.dexScroll, { width: '100%', maxWidth: 760, alignSelf: 'center' }]}
        contentContainerStyle={[styles.dexScrollContent, { paddingBottom: insets.bottom + 42, paddingLeft: Math.max(14, insets.left + 14), paddingRight: Math.max(14, insets.right + 14) }]}
        showsVerticalScrollIndicator={false}
        data={listRows}
        extraData={expandedBreedIds}
        renderItem={renderBreed}
        keyExtractor={dexRowKey}
        {...DEX_LIST_CONFIG}
        onScroll={handleDexScroll}
        onScrollBeginDrag={listNavigation.cancel}
        onCommitLayoutEffect={listNavigation.onCommitLayoutEffect}
        onTouchStart={listNavigation.cancel}
        onWheel={Platform.OS === 'web' ? listNavigation.cancel : undefined}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        scrollEventThrottle={32}
        ListHeaderComponent={<View style={styles.dexIntroContent}>


        <View style={styles.dexHeroCard}>
          <View style={styles.dexHeroTop}>
            <TrainerRankImage rank={playerProgress.rank} size={68} />
            <View style={styles.dexHeroCopy}>
              <ThemedText style={styles.dexTitle}>{readOnly ? `${publicCollection.profile.username || publicCollection.profile.displayName || 'Trainer'}'s DoggyDex` : 'Your DoggyDex'}</ThemedText>
              <ThemedText style={styles.dexRankTitle}>
                {playerProgress.rank}
              </ThemedText>
              <ThemedText style={styles.dexRankNumber}>Rank {playerProgressLevel}</ThemedText>
            </View>
          </View>
          <View style={styles.dexRankProgress}>
            <View style={styles.dexRankProgressLabels}>
              <ThemedText style={styles.dexRankProgressLabel}>
                Progress to Rank {playerProgressLevel + 1}
              </ThemedText>
              <ThemedText style={styles.dexRankProgressValue}>{playerProgress.percentage}%</ThemedText>
            </View>
            <View
              style={styles.dexRankTrack}
              accessibilityRole="progressbar"
              accessibilityLabel={`Progress to Rank ${playerProgressLevel + 1}`}
              accessibilityValue={{ min: 0, max: 100, now: playerProgress.percentage }}
            >
              <View style={[styles.dexRankFill, { width: `${playerProgress.percentage}%` }]} />
            </View>
          </View>
        </View>

        {collectionMilestones.ultimateDogMaster?.earnedAt ? <CollectionMilestoneBadge kind="ultimateDogMaster" /> : null}
        <View ref={progressTourRef} collapsable={false} style={styles.dexStatsRow}>
          <View style={[styles.dexStatCard, allBreedsDiscovered && styles.dexDiscoveryCompleteCard]}>
            <View style={styles.dexStatTopRow}>
              <View style={styles.dexStatIcon}>
                <MaterialIcons name="pets" size={17} color={DoggyDexTheme.colors.primary} />
              </View>
              <ThemedText style={styles.dexStatPercent}>{breedsDiscoveredPercent}%</ThemedText>
            </View>
            <View style={styles.dexStatTrack}>
              <View style={[styles.dexStatFill, { width: `${breedsDiscoveredPercent}%` }]} />
            </View>
            <View style={styles.dexDiscoveredValueRow}>
              <ThemedText numberOfLines={1} adjustsFontSizeToFit style={[styles.dexStatValue, viewportWidth < 360 && styles.dexStatValueCompact, { flexShrink: 1 }]}>
                {totalDiscoveredBreeds}/{totalBreedCount}
              </ThemedText>
            </View>
            <ThemedText style={styles.dexStatLabel}>{'Breeds\nDiscovered'}</ThemedText>
            {allBreedsDiscovered ? <View style={styles.dexDiscoveryCompleteBadge}>
              <ThemedText style={styles.dexDiscoveryCompleteText}>COMPLETE</ThemedText>
            </View> : null}
          </View>
          <View style={[styles.dexStatCard, allCoatsUnlocked && styles.dexDiscoveryCompleteCard]}>
            <View style={styles.dexStatTopRow}>
              <View style={styles.dexStatIcon}>
                <MaterialIcons name="auto-awesome" size={17} color={DoggyDexTheme.colors.primary} />
              </View>
              <ThemedText style={styles.dexStatPercent}>{coatsUnlockedPercent}%</ThemedText>
            </View>
            <View style={styles.dexStatTrack}>
              <View style={[styles.dexStatFill, { width: `${coatsUnlockedPercent}%` }]} />
            </View>
            <ThemedText numberOfLines={1} adjustsFontSizeToFit style={[styles.dexStatValue, viewportWidth < 360 && styles.dexStatValueCompact]}>
              {totalUnlockedCoats}/{totalAvailableCoats}
            </ThemedText>
            <ThemedText style={styles.dexStatLabel}>{'Coats\nUnlocked'}</ThemedText>
            {allCoatsUnlocked ? <View style={styles.dexDiscoveryCompleteBadge}>
              <ThemedText style={styles.dexDiscoveryCompleteText}>COMPLETE</ThemedText>
            </View> : null}
          </View>
          <View style={[styles.dexStatCard, allBreedsComplete && styles.dexDiscoveryCompleteCard]}>
            <View style={styles.dexStatTopRow}>
              <View style={styles.dexStatIcon}>
                <MaterialIcons name="emoji-events" size={17} color={DoggyDexTheme.colors.primary} />
              </View>
              <ThemedText style={styles.dexStatPercent}>{breedsCompletePercent}%</ThemedText>
            </View>
            <View style={styles.dexStatTrack}>
              <View style={[styles.dexStatFill, styles.dexStatFillGold, { width: `${breedsCompletePercent}%` }]} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch', flexWrap: 'wrap' }}>
              <ThemedText numberOfLines={1} adjustsFontSizeToFit style={[styles.dexStatValue, viewportWidth < 360 && styles.dexStatValueCompact]}>
                {totalCompleteBreeds}/{totalBreedCount}
              </ThemedText>
            </View>
            <ThemedText style={styles.dexStatLabel}>{'Breeds\nComplete'}</ThemedText>
            {allBreedsComplete ? <View style={styles.dexDiscoveryCompleteBadge}>
              <ThemedText style={styles.dexDiscoveryCompleteText}>COMPLETE</ThemedText>
            </View> : null}
          </View>
        </View>

        {syncNotice ? <ThemedText style={styles.dexSyncNotice}>{syncNotice}</ThemedText> : null}
        <View style={styles.dexCollectionControls}>
        <View style={styles.dexViewSelector} accessibilityRole="tablist">
          {[{ key: 'tier', label: 'Tier' }, { key: 'az', label: 'A–Z' }].map((view) => (
            <Pressable
              key={view.key}
              accessibilityRole="tab"
              accessibilityLabel={view.key === 'az' ? 'View breeds alphabetically' : 'View breeds by tier'}
              accessibilityState={{ selected: collectionView === view.key }}
              onPress={() => changeCollectionView(view.key)}
              style={({ pressed }) => [
                styles.dexViewSegment,
                collectionView === view.key && styles.dexViewSegmentActive,
                pressed && styles.buttonPressed,
              ]}
            >
              <ThemedText style={[
                styles.dexFilterChipText,
                collectionView === view.key && styles.dexFilterChipTextActive,
              ]}>{view.label}</ThemedText>
            </Pressable>
          ))}
        </View>
        {collectionView === 'tier' ? <View style={[styles.dexAlphabetNav, styles.dexTierNav]}>
          {DEX_TIER_ROWS.map((row, index) => <View key={index} style={styles.dexTierNavRow}>
            {row.map(tier => <DexSectionButton key={tier} label={tier} compact
              accessibilityLabel={unlockedTierNumbers.has(tier) ? `Jump to tier ${tier}` : `Tier ${tier}, locked`}
              disabled={!unlockedTierNumbers.has(tier)} active={activeTier === tier && unlockedTierNumbers.has(tier)}
              onPress={() => scrollToTier(tier)} />)}
          </View>)}
        </View> : null}
        {collectionView === 'az' && totalDiscoveredBreeds > 0 ? (
          <View style={styles.dexFilterRow}>
            {[
              { key: 'all', label: 'All', icon: 'grid-view' },
              { key: 'in-progress', label: 'In Progress', icon: 'pending-actions' },
              { key: 'completed', label: 'Completed', icon: 'verified' },
            ].map((filter) => {
              const isActive = collectionFilter === filter.key;
              return (
                <Pressable
                  key={filter.key}
                  onPress={() => {
                    if (isActive) return;
                    playTouchSound();
                    setCollectionFilter(filter.key);
                  }}
                  style={({ pressed }) => [
                    styles.dexFilterChip,
                    isActive && styles.dexFilterChipActive,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <MaterialIcons
                    name={filter.icon}
                    size={15}
                    color={isActive ? '#FFFFFF' : DoggyDexTheme.colors.textSecondary}
                  />
                  <ThemedText style={[styles.dexFilterChipText, isActive && styles.dexFilterChipTextActive]}>
                    {filter.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {collectionView === 'az' ? <View style={styles.dexAlphabetNav}>
          {BREED_ALPHABET.map(letter => <DexSectionButton key={letter} label={letter}
            accessibilityLabel={availableBreedLetters.includes(letter) ? `Jump to breeds beginning with ${letter}` : `${letter}, no breeds in this view`}
            disabled={!availableBreedLetters.includes(letter)} active={activeBreedLetter === letter}
            onPress={() => scrollToBreedLetter(letter)} />)}
        </View> : null}
        </View>

        {totalDiscoveredBreeds === 0 ? (
          <View style={styles.emptyDexCard}>
            <GameIcon name="pets" size={30} />
            <ThemedText style={styles.emptyDexTitle}>No breeds discovered yet</ThemedText>
            <ThemedText style={styles.emptyDexBody}>
              {readOnly ? 'This trainer has not discovered any breeds yet.' : 'Play the quiz and correctly identify a breed to add it to your DoggyDex and unlock its coat.'}
            </ThemedText>
            {!readOnly ? <Pressable
              onPress={() => {
                playTouchSound();
                router.push('/quiz');
              }}
              style={({ pressed }) => [styles.emptyDexButton, pressed && styles.buttonPressed]}
            >
              <ThemedText style={styles.emptyDexButtonText}>Start Quiz</ThemedText>
            </Pressable> : null}
          </View>
        ) : null}

        {totalDiscoveredBreeds > 0 && visibleBreeds.length === 0 ? (
          <View style={styles.emptyDexCard}>
            <GameIcon name="pets" size={30} />
            <ThemedText style={styles.emptyDexTitle}>
              {collectionFilter === 'completed' ? 'No completed breeds yet' : 'No breeds in this view'}
            </ThemedText>
            <ThemedText style={styles.emptyDexBody}>
              Keep collecting coats to fill this section of your DoggyDex.
            </ThemedText>
          </View>
        ) : null}

        </View>}
      />
      <FeatureTutorial tour={{ ...dexTour, active: dexTour.active && !playPromptDismissed }} ready={visibleBreeds.length > 0} scrollRef={tourScrollRef} scrollOffset={tourScrollOffset} steps={[
        { title: 'Your Dogs & Coats', body: 'Your discovered dogs live here. Collect their coats to complete each breed.', target: Boolean(discoveredTourBreed) ? coatsTourRef : progressTourRef,
          prepare: () => { const first = discoveredTourBreed; if (first) { setExpandedBreedIds(current => new Set([...current, first.id])); listNavigation.scrollToRow(listRows.findIndex(row => row.id === String(first.id))); } } },
        { title: 'Undiscovered Dogs', body: 'Find mysterious dogs through quizzes and progression.', target: Boolean(unknownTourBreed) ? unknownTourRef : progressTourRef, prepare: () => { if (unknownTourBreed) listNavigation.scrollToRow(listRows.findIndex(row => row.id === String(unknownTourBreed.id))); } },
        { title: 'Collection Progress', body: 'Track your discovered dogs, coats, and completed breeds here.', target: progressTourRef, prepare: () => dexScrollRef.current?.scrollToOffset({ offset: 0, animated: false }) },
        { title: 'Start your adventure', body: "You're all set! \u{1F43E} Tap Play to begin your adventure!", target: playTourRef, interactive: true, completionPrompt: true },
      ]} />

      <Modal
        visible={Boolean(selectedDetailBreed && selectedDetailCoat)}
        animationType="slide"
        transparent
        statusBarTranslucent
        onRequestClose={closeCoatDetail}
      >
        <View style={[styles.coatDetailBackdrop, { paddingTop: detailLayout.topInset, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
          <View style={styles.coatDetailSheet}>
              <View style={styles.coatDetailHeader}>
                <View style={styles.coatDetailTitleWrap}>
                  <BreedPronunciationHeading
                    breedId={selectedDetailBreed?.id}
                    name={selectedBreedDetails.breedName || selectedDetailBreed?.name}
                    questionKey={selectedCoatDetail?.sessionKey}
                    active={isFocused}
                    showPhonetics={showDexPhonetics}
                    textStyle={styles.coatDetailBreedName}
                    phoneticStyle={styles.dexBreedPronunciation}
                  />
                  <ThemedText style={styles.coatDetailCoatName}>{selectedDetailCoat?.colorName}</ThemedText>
                  <TrainerClassLabel trainerClass={selectedDetailBreed?.trainerClass} />
                </View>
                <Pressable
                  accessibilityLabel="Close coat details"
                  accessibilityRole="button"
                  onPress={closeCoatDetail}
                  style={({ pressed }) => [styles.coatDetailCloseButton, pressed && styles.buttonPressed]}
                >
                  <MaterialIcons name="close" size={25} color={DoggyDexTheme.colors.text} />
                </Pressable>
              </View>

            <ScrollView key={selectedDetailBreed?.id} style={styles.coatDetailScroll} contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.coatDetailContent}>
              <View style={[styles.coatDetailImageStage, { width: detailImageWidth, height: detailImageHeight + 4 }]}>
                <ScrollView
                  key={selectedCoatDetail?.sessionKey}
                  ref={detailCoatScrollRef}
                  horizontal
                  pagingEnabled
                  bounces={false}
                  showsHorizontalScrollIndicator={false}
                  contentOffset={{ x: selectedDetailCoatIndex * detailPageWidth, y: 0 }}
                  onMomentumScrollEnd={handleDetailCoatSwipe}
                >
                  {selectedDetailCoats.map((coat) => (
                    <View key={coat.id} style={{ width: detailPageWidth, height: detailImageHeight }}>
                      <Image
                        source={getDoggyDexImageSource(resolveCoatImageSource(selectedDetailBreed?.id, coat, coatImageCatalog))}
                        style={styles.coatDetailImage}
                        contentFit="cover"
                      />
                    </View>
                  ))}
                </ScrollView>
                {firstDiscovery?.breedId === selectedDetailBreed?.id ? <View pointerEvents="none" style={styles.coatDetailFirstStamp}><FirstDiscoveryBadge detail firstDog={firstDiscovery?.isFirstDog} starterBonus={getOriginalStarterBreedId(progressionProfile) === selectedDetailBreed?.id} /></View> : null}
              </View>
              {selectedDetailCoats.length > 1 ? (
                <ThemedText style={styles.coatDetailSwipeHint}>
                  Swipe for unlocked coats  ·  {selectedDetailCoatIndex + 1}/{selectedDetailCoats.length}
                </ThemedText>
              ) : null}

              <View style={styles.coatDetailAboutCard}>
                <ThemedText style={styles.coatDetailAboutTitle}>
                  About the {selectedBreedDetails.breedName || selectedDetailBreed?.name}
                </ThemedText>

                <View style={styles.coatDetailFacts}>
                  {selectedBreedDetails.originCountry ? (
                    <View style={styles.coatDetailFactRow}>
                      <ThemedText style={styles.coatDetailFactLabel}>Origin</ThemedText>
                      <ThemedText style={styles.coatDetailFactValue}>{selectedBreedDetails.originCountry}</ThemedText>
                    </View>
                  ) : null}
                  {selectedBreedDetails.sizeCategory ? (
                    <View style={styles.coatDetailFactRow}>
                      <ThemedText style={styles.coatDetailFactLabel}>Size</ThemedText>
                      <ThemedText style={styles.coatDetailFactValue}>{selectedBreedDetails.sizeCategory}</ThemedText>
                    </View>
                  ) : null}
                  {selectedBreedDetails.energyLevel ? (
                    <View style={styles.coatDetailFactRow}>
                      <View style={styles.coatDetailEnergyLabel}><MaterialIcons name="bolt" size={16} color={DoggyDexTheme.colors.primary} /><ThemedText style={[styles.coatDetailFactLabel, { width: undefined }]}>Energy</ThemedText></View>
                      <ThemedText style={styles.coatDetailFactValue}>{selectedBreedDetails.energyLevel}</ThemedText>
                    </View>
                  ) : null}
                  {selectedBreedHeight ? (
                    <View style={styles.coatDetailFactRow}>
                      <ThemedText style={styles.coatDetailFactLabel}>Height</ThemedText>
                      <ThemedText style={styles.coatDetailFactValue}>{selectedBreedHeight}</ThemedText>
                    </View>
                  ) : null}
                  {selectedBreedDetails.categoryTags?.length ? (
                    <View style={styles.coatDetailFactRow}>
                      <ThemedText style={styles.coatDetailFactLabel}>Group</ThemedText>
                      <ThemedText style={styles.coatDetailFactValue}>
                        {selectedBreedDetails.categoryTags.join(', ')}
                      </ThemedText>
                    </View>
                  ) : null}
                </View>

                {selectedBreedDetails.historicalPurpose ? (
                  <View style={styles.coatDetailStoryBlock}>
                    <ThemedText style={styles.coatDetailStoryLabel}>Originally bred for</ThemedText>
                    <ThemedText style={styles.coatDetailStoryText}>{selectedBreedDetails.historicalPurpose}</ThemedText>
                  </View>
                ) : null}
                {selectedBreedDetails.funFact ? (
                  <View style={styles.coatDetailTrivia}>
                    <View style={styles.coatDetailTriviaHeading}><MaterialIcons name="lightbulb-outline" size={18} color={DoggyDexTheme.colors.primary} /><ThemedText style={[styles.coatDetailStoryLabel, { color: DoggyDexTheme.colors.primary }]}>Did you know?</ThemedText></View>
                    <ThemedText style={styles.coatDetailStoryText}>{selectedBreedDetails.funFact}</ThemedText>
                  </View>
                ) : null}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  dexScreen: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  dexScroll: {
    flex: 1,
    minHeight: 0,
  },
  dexScrollContent: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 42,
  },
  dexListRow: { paddingBottom: 12, gap: 12 },
  dexIntroContent: {
    paddingBottom: 12,
    gap: 12,
  },
  dexNavButton: {
    width: 44, height: 44, borderRadius: 22, flexShrink: 0,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1,
    ...DoggyDexTheme.shadow,
  },
  dexPlayButton: { backgroundColor: DoggyDexTheme.colors.primary, borderColor: DoggyDexTheme.colors.gold },
  dexHeroCard: {
    marginTop: 0,
    gap: 6,
    padding: 12,
    borderRadius: DoggyDexTheme.radii.large,
    backgroundColor: '#FFF0D9',
    borderWidth: 1,
    borderColor: '#F2C58D',
    borderTopColor: '#FFFDF7',
    ...DoggyDexTheme.shadow,
    shadowColor: '#874516',
    shadowOpacity: 0.18,
  },
  dexHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  dexHeroIcon: {
    width: 56,
    height: 56,
    flexShrink: 0,
    borderRadius: DoggyDexTheme.radii.medium,
    backgroundColor: '#FFF9EF',
    transform: [{ rotate: '-5deg' }],
  },
  dexHeroCopy: {
    flex: 1,
    minWidth: 0,
  },
  dexTitle: {
    color: DoggyDexTheme.colors.text,
    fontSize: 24,
    lineHeight: 29,
    fontWeight: '900',
  },
  dexRankTitle: {
    color: '#A84C16',
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '800',
    marginTop: 0,
  },
  dexRankNumber: {
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    marginTop: 0,
  },
  dexRankProgress: {
    gap: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#EED6B5',
  },
  dexRankProgressLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
  },
  dexRankProgressLabel: {
    flex: 1,
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
  },
  dexRankProgressValue: {
    color: '#A84C16',
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '800',
  },
  dexRankTrack: {
    height: 5,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: '#EBD7BB',
  },
  dexRankFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: DoggyDexTheme.colors.primary,
  },
  dexStatsRow: {
    flexDirection: 'row',
    gap: 7,
  },
  dexStatCard: {
    minWidth: 0,
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
    flex: 1,
    justifyContent: 'flex-start',
    minHeight: 112,
    paddingVertical: 9,
    paddingHorizontal: 7,
    borderRadius: DoggyDexTheme.radii.medium,
    backgroundColor: 'rgba(255,253,247,0.96)',
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.border,
    ...DoggyDexTheme.shadow,
  },
  dexStatTopRow: {
    height: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 3,
    width: '100%',
  },
  dexStatIcon: {
    width: 22,
    height: 22,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderColor: '#F0D394',
  },
  dexStatPercent: {
    fontVariant: ['tabular-nums'],
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  dexStatTrack: {
    width: '100%',
    height: 4,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: '#E8DDCF',
    marginTop: 7,
    marginBottom: 7,
  },
  dexStatFill: {
    height: '100%',
    minWidth: 3,
    borderRadius: 999,
    backgroundColor: DoggyDexTheme.colors.primary,
  },
  dexStatFillGold: {
    backgroundColor: DoggyDexTheme.colors.gold,
  },
  dexDiscoveredValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    gap: 7,
  },
  dexDiscoveryCompleteCard: {
    backgroundColor: '#FFF5DF',
    borderColor: '#DCA640',
  },
  dexDiscoveryCompleteBadge: {
    alignSelf: 'center',
    transform: [{ translateY: 4 }],
    marginTop: 3,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#FFE5AD',
  },
  dexDiscoveryCompleteText: {
    fontSize: 8,
    lineHeight: 10,
    fontWeight: '700',
    color: '#8A570E',
    textAlign: 'center',
  },
  dexStatValue: {
    fontVariant: ['tabular-nums'],
    color: DoggyDexTheme.colors.primary,
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '900',
    textAlign: 'center',
  },
  dexStatLabel: {
    height: 26,
    marginTop: 2,
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 9,
    lineHeight: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.15,
    textAlign: 'center',
  },
  dexSyncNotice: {
    color: DoggyDexTheme.colors.error,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '800',
    textAlign: 'center',
    backgroundColor: 'rgba(255,246,232,0.94)',
    borderRadius: DoggyDexTheme.radii.small,
    padding: 10,
  },
  dexCollectionControls: {
    padding: 10,
    paddingBottom: 6,
    gap: 8,
    borderRadius: DoggyDexTheme.radii.medium,
    backgroundColor: 'rgba(255,246,232,0.97)',
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.border,
  },
  dexStatValueCompact: {
    fontSize: 16,
  },
  dexViewSelector: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: DoggyDexTheme.radii.small,
    backgroundColor: '#EFE0CB',
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.border,
  },
  dexViewSegment: {
    flex: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: DoggyDexTheme.radii.small - 4,
  },
  dexViewSegmentActive: {
    backgroundColor: DoggyDexTheme.colors.primary,
    shadowColor: '#98400C',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 3,
    elevation: 2,
  },
  dexTierHeading: {
    flexShrink: 0,
    color: '#3F291D',
    fontSize: 19,
    lineHeight: 26,
    fontWeight: '700',
  },
  dexTierNew: { color: DoggyDexTheme.colors.primary, fontSize: 10, fontWeight: '900' },
  dexTierMarker: {
    gap: 10,
    paddingHorizontal: 4,
    // Direct list children have a 12px gap: 27px above and 19px below.
    marginTop: 15,
    marginBottom: 7,
  },
  dexTierMarkerFirst: {
    marginTop: 0,
  },
  dexTierLabelRow: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-start',
    gap: 1,
  },
  dexSectionHeadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255,246,232,0.86)',
  },
  dexLetterHeadingRow: { flex: 1, paddingHorizontal: 0, paddingVertical: 0, marginTop: 0, marginBottom: 0 },
  dexTierDiscovered: {
    textAlign: 'left',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    color: '#594333',
    fontSize: 11,
    lineHeight: 22,
    fontWeight: '700',
  },
  dexFilterRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  dexFilterChip: {
    flexGrow: 1,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: 'rgba(255,253,247,0.92)',
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.border,
    paddingVertical: 8,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dexFilterChipActive: {
    backgroundColor: DoggyDexTheme.colors.primary,
    borderColor: DoggyDexTheme.colors.gold,
  },
  dexFilterChipText: {
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '900',
  },
  dexFilterChipTextActive: {
    color: '#FFFFFF',
  },
  dexAlphabetNav: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: DoggyDexTheme.colors.border,
    gap: 5,
  },
  dexTierNav: { flexDirection: 'column', alignItems: 'center' },
  dexTierNavRow: { flexDirection: 'row', justifyContent: 'center', width: '100%', gap: 5 },
  dexTierNavButton: { flexShrink: 1, height: undefined, aspectRatio: 1 },
  dexAlphabetButtonDisabled: {
    backgroundColor: '#E1E1DE',
    borderColor: '#C3C5C2',
  },
  dexAlphabetButtonTextDisabled: { color: '#777D78' },
  dexExpansionRow: { justifyContent: 'center', flexShrink: 0 },
  dexExpansionButton: { minHeight: 44, minWidth: 124, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, borderWidth: 1, borderColor: DoggyDexTheme.colors.border, backgroundColor: 'rgba(255,253,247,0.65)' },
  dexExpansionPressed: { backgroundColor: 'rgba(239,125,87,0.08)' },
  dexExpansionLabel: { fontSize: 13, fontWeight: '700', color: DoggyDexTheme.colors.textSecondary },
  dexExpansionDisabled: { opacity: 0.45 },
  dexAlphabetButton: {
    width: 31,
    height: 31,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,253,247,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(239,125,87,0.58)',
  },
  dexAlphabetButtonActive: {
    backgroundColor: DoggyDexTheme.colors.primary,
    borderColor: DoggyDexTheme.colors.primary,
  },
  dexAlphabetButtonText: {
    color: DoggyDexTheme.colors.primary,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '900',
  },
  dexAlphabetButtonTextActive: {
    color: '#FFFFFF',
  },
  emptyDexCard: {
    alignItems: 'center',
    padding: 22,
    borderRadius: DoggyDexTheme.radii.large,
    backgroundColor: 'rgba(255,246,232,0.96)',
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.border,
    ...DoggyDexTheme.shadow,
  },
  emptyDexTitle: {
    color: DoggyDexTheme.colors.text,
    fontSize: 22,
    lineHeight: 27,
    fontWeight: '900',
    marginTop: 12,
    textAlign: 'center',
  },
  emptyDexBody: {
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 430,
  },
  emptyDexButton: {
    marginTop: 16,
    borderRadius: DoggyDexTheme.radii.medium,
    backgroundColor: DoggyDexTheme.colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.gold,
  },
  emptyDexButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '900',
  },
  wildcardSlot: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  dexTierSection: {
    gap: 20,
    padding: 14,
    borderRadius: DoggyDexTheme.radii.large,
    backgroundColor: 'rgba(255,246,232,0.95)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.86)',
    ...DoggyDexTheme.shadow,
  },
  dexTierHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  dexTierHeaderCopy: {
    flex: 1,
    minWidth: 0,
  },
  dexTierTitle: {
    color: DoggyDexTheme.colors.text,
    fontSize: 25,
    lineHeight: 30,
    fontWeight: '900',
  },
  dexTierMeta: {
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '800',
    marginTop: 2,
  },
  dexTierPercent: {
    color: DoggyDexTheme.colors.primary,
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '900',
  },
  dexTierProgressTrack: {
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: '#E8DDCF',
    marginTop: -9,
  },
  dexTierProgressFill: {
    height: '100%',
    minWidth: 3,
    borderRadius: 999,
    backgroundColor: DoggyDexTheme.colors.primary,
  },
  dexBreedCard: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: DoggyDexTheme.radii.medium,
    backgroundColor: '#FFFDF7',
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.border,
  },
  dexBreedCardHighlighted: {
    borderColor: DoggyDexTheme.colors.gold,
    borderWidth: 2,
  },
  dexAlphabetSection: {
    gap: 6,
  },
  dexLetterMarker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
    paddingVertical: 5,
    marginTop: 4,
    marginBottom: 2,
  },
  dexLetterMarkerText: {
    width: 27,
    height: 27,
    borderRadius: 14,
    color: '#FFFFFF',
    backgroundColor: DoggyDexTheme.colors.primary,
    fontSize: 14,
    lineHeight: 27,
    fontWeight: '900',
    textAlign: 'center',
    overflow: 'hidden',
  },
  dexBreedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  dexBreedHeaderCollapsed: {
    marginBottom: 0,
  },
  dexBreedCardLocked: {
    backgroundColor: '#E9DFD1',
    borderColor: '#C2AC91',
  },
  dexBreedCardUndiscovered: {
    backgroundColor: '#FFF4DF',
    borderColor: '#D9B67E',
  },
  dexBreedHeaderPressed: {
    opacity: 0.78,
  },
  dexBreedChevron: {
    flexShrink: 0,
  },
  dexBreedIcon: {
    flexShrink: 0,
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF2D2',
    borderWidth: 2,
    borderColor: DoggyDexTheme.colors.gold,
  },
  dexBreedIconComplete: {
    backgroundColor: '#FFF6D8',
    borderColor: DoggyDexTheme.colors.gold,
  },
  dexBreedSilhouette: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    overflow: 'visible',
  },
  dexBreedTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  dexBreedNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
  },
  dexBreedName: {
    flexShrink: 1,
    color: DoggyDexTheme.colors.text,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '900',
  },
  dexBreedMeta: {
    flexShrink: 1,
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '500',
    marginTop: 0,
  },
  dexBreedMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 8,
    marginTop: 2,
  },
  dexBreedProgressGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: 6,
    rowGap: 3,
  },
  dexSharedTrainerClasses: {
    alignSelf: 'stretch',
    alignItems: 'stretch',
    flexShrink: 0,
    gap: 2,
  },
  dexTrainerClassDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    flexShrink: 0,
    gap: 4,
  },
  dexTrainerClassDetailName: {
    flex: 1,
    minWidth: 0,
  },
  dexTrainerClassLabel: {
    flexShrink: 0,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
  },
  dexTrainerClassCardLabel: {
    // Reserve the longest class name's space before laying out coat progress.
    // Natural text width can grow beyond this minimum for larger font scales.
    minWidth: 96,
    textAlign: 'right',
  },
  dexBreedNewBadge: {
    borderRadius: 999,
    backgroundColor: DoggyDexTheme.colors.primary,
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.gold,
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  dexCompleteBadge: {
    flexShrink: 0,
    borderRadius: 999,
    backgroundColor: '#FFF0D9',
    borderWidth: 1,
    borderColor: '#EDC393',
    paddingVertical: 1,
    paddingHorizontal: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dexCompleteBadgeText: {
    color: '#995015',
    fontSize: 9,
    lineHeight: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  dexCoatGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  dexCoatTile: {
    width: Platform.select({ web: 104, default: '30.5%' }),
    minWidth: 86,
    borderRadius: DoggyDexTheme.radii.small,
    backgroundColor: '#FFF8EC',
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.border,
    padding: 7,
    position: 'relative',
  },
  dexCoatTileLocked: {
    backgroundColor: '#F3ECE3',
    borderStyle: 'dashed',
    borderColor: '#D6C8B7',
  },
  dexCoatTileHighlighted: {
    borderColor: DoggyDexTheme.colors.gold,
    borderWidth: 2,
    backgroundColor: '#FFF9EA',
  },
  dexNewBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    zIndex: 3,
    borderRadius: 999,
    backgroundColor: DoggyDexTheme.colors.primary,
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.gold,
    paddingVertical: 2,
    paddingHorizontal: 5,
  },
  dexNewBadgeText: {
    color: '#FFFFFF',
    fontSize: 8,
    lineHeight: 10,
    fontWeight: '900',
  },
  dexCoatImageWrap: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#EDE1D2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dexCoatImage: {
    width: '100%',
    height: '100%',
  },
  dexCoatImageButton: {
    width: '100%',
    height: '100%',
  },
  dexCoatImagePressed: {
    opacity: 0.82,
  },
  dexCoatPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEE7DE',
  },
  dexLockedCoatIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8F3EC',
    borderWidth: 1,
    borderColor: '#D6C8B7',
  },
  dexCoatName: {
    color: DoggyDexTheme.colors.text,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 6,
    minHeight: 28,
  },
  dexCoatNameLocked: {
    color: DoggyDexTheme.colors.textMuted,
  },
  coatDetailBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(43,31,22,0.48)',
  },
  coatDetailSheet: {
    width: '100%',
    maxWidth: 760,
    flex: 1,
    minHeight: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#FFF8EE',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    ...DoggyDexTheme.shadow,
  },
  coatDetailContent: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 42,
    gap: 14,
  },
  coatDetailScroll: { flex: 1, minHeight: 0 },
  coatDetailHeader: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    flexShrink: 0,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  coatDetailTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  coatDetailBreedName: {
    flexShrink: 1,
    color: DoggyDexTheme.colors.text,
    fontSize: 27,
    lineHeight: 32,
    fontWeight: '900',
  },
  dexBreedPronunciation: { textAlign: 'left', flexShrink: 1, minWidth: 0 },
  coatDetailCoatName: {
    color: DoggyDexTheme.colors.primary,
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '900',
    marginTop: 2,
  },
  coatDetailCloseButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFDF8',
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.border,
  },
  coatDetailImageStage: {
    maxWidth: '100%',
    alignSelf: 'center',
    overflow: 'hidden',
    borderRadius: DoggyDexTheme.radii.large,
    backgroundColor: '#EDE1D2',
    borderWidth: 2,
    borderColor: DoggyDexTheme.colors.gold,
    ...DoggyDexTheme.shadow,
  },
  coatDetailImage: {
    width: '100%',
    height: '100%',
  },
  coatDetailSwipeHint: {
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  coatDetailAboutCard: {
    width: '100%',
    gap: 14,
    padding: 16,
    borderRadius: DoggyDexTheme.radii.large,
    backgroundColor: 'rgba(255,253,247,0.96)',
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.border,
  },
  coatDetailAboutTitle: {
    color: DoggyDexTheme.colors.primary,
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.55,
  },
  coatDetailFacts: {
    gap: 4,
  },
  coatDetailFactRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#FFF5E5',
  },
  coatDetailFactLabel: {
    width: 72,
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '900',
  },
  coatDetailFactValue: {
    flex: 1,
    color: DoggyDexTheme.colors.text,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '800',
    textAlign: 'right',
  },
  coatDetailFirstStamp: { position: 'absolute', top: 12, left: 12, zIndex: 2 },
  coatDetailEnergyLabel: { width: 72, flexDirection: 'row', alignItems: 'center', gap: 3 },
  coatDetailTrivia: { gap: 5, paddingVertical: 9, paddingHorizontal: 12, borderLeftWidth: 3, borderLeftColor: DoggyDexTheme.colors.primary, borderRadius: 8, backgroundColor: '#FFF0D9' },
  coatDetailTriviaHeading: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  coatDetailStoryBlock: {
    gap: 4,
  },
  coatDetailStoryLabel: {
    color: DoggyDexTheme.colors.text,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '900',
  },
  coatDetailStoryText: {
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '600',
  },
  lockedTierCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 15,
    borderRadius: DoggyDexTheme.radii.large,
    backgroundColor: 'rgba(255,253,247,0.88)',
    borderWidth: 1,
    borderColor: 'rgba(231,205,168,0.78)',
  },
  lockedTierIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFE2CF',
    borderWidth: 1,
    borderColor: '#DDC8AA',
  },
  lockedTierCopy: {
    flex: 1,
    minWidth: 0,
  },
  lockedTierTitle: {
    color: DoggyDexTheme.colors.text,
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '900',
  },
  lockedTierBody: {
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  lockedTierCount: {
    color: DoggyDexTheme.colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '900',
  },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
    paddingHorizontal: 14,
    paddingTop: 14,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 14,
    lineHeight: 20,
    opacity: 0.85,
  },
  contentContainer: {
    flex: 1,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  breedSection: {
    marginTop: 12,
    marginBottom: 2,
  },
  coatGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  coatTile: {
    width: 66,
    alignItems: 'center',
    gap: 3,
  },
  lockSquare: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C6D4E1',
    backgroundColor: '#F0F4F8',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  coatPreview: {
    ...StyleSheet.absoluteFillObject,
  },
  coatLockedOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(24, 29, 34, 0.45)',
  },
  coatLabel: {
    fontSize: 11,
    lineHeight: 14,
    textAlign: 'center',
  },
  countText: {
    opacity: 0.9,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: '#2F6B3D',
    alignSelf: 'flex-start',
    marginTop: 40,
    marginBottom: 4,
  },
  countNumberText: {
    color: '#FF9F1C',
  },
  syncNotice: {
    fontSize: 12,
    lineHeight: 16,
    opacity: 0.8,
    marginBottom: 6,
  },
  syncMeta: {
    fontSize: 12,
    lineHeight: 16,
    opacity: 0.75,
    marginBottom: 2,
  },
  scroll: {
    flex: 1,
    width: '100%',
    marginTop: 4,
    marginBottom: 27.92,
  },
  scrollContent: {
    width: '100%',
    paddingBottom: 52,
  },
  sectionTitle: {
    fontSize: 12,
    lineHeight: 16,
    color: '#000000',
    marginTop: 8,
    marginBottom: 5,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  card: {
    width: '48.3%',
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    paddingBottom: 8,
    backgroundColor: '#F7F9FC',
    borderWidth: 1,
    borderColor: '#687076',
  },
  image: {
    width: '100%',
    height: 132,
  },
  breedText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 6,
    paddingHorizontal: 6,
  },
  breedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    paddingHorizontal: 6,
    gap: 4,
  },
  badgeIcon: {
    fontSize: 12,
    lineHeight: 16,
  },
  coatText: {
    fontSize: 11,
    lineHeight: 16,
    opacity: 0.7,
    textAlign: 'center',
    paddingHorizontal: 6,
  },
  locked: {
    opacity: 0.45,
    position: 'relative',
  },
  lockedOverlay: {
    width: '100%',
    height: 132,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#333',
  },
  lockIcon: {
    fontSize: 40,
  },
  switchLink: {
    alignSelf: 'flex-start',
    marginTop: 8,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: 'rgba(255,255,255,0.32)',
  },
  // bottomBackWrap removed for mobile full-screen experience
  switchLinkHover: {
    backgroundColor: 'rgba(255,255,255,0.42)',
    transform: [{ translateX: -2 }],
  },
  switchLinkPressed: {
    transform: [{ scale: 0.99 }],
  },
  switchLinkText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
    color: '#4A2A1F',
    letterSpacing: 0.2,
    ...(Platform.OS === 'web'
      ? {
          transitionProperty: 'color, transform',
          transitionDuration: '0.2s, 0.15s',
          transitionTimingFunction: 'ease, ease',
        }
      : null),
  },
  switchLinkTextHover: {
    color: '#6B3E2E',
    textDecorationLine: 'underline',
  },
  switchLinkTextPressed: {
    color: '#3A2018',
  },
  gateContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    maxWidth: 360,
    alignSelf: 'center',
  },
  chooserContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  chooserPageBackground: {
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  chooserSubtitle: {
    fontSize: 17,
    lineHeight: 24,
    marginTop: 12,
    marginBottom: 22,
    textAlign: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
    backgroundColor: 'rgba(255,255,255,0.18)',
    color: '#2F3742',
    boxShadow: '0 2px 6px 0 #ffffff22',
    elevation: 1,
  },
  landingCard: {
    paddingTop: 34,
    paddingBottom: 30,
    paddingHorizontal: 30,
  },
  cardDecorLayer: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.035,
    zIndex: 0,
  },
  decorPawTop: {
    position: 'absolute',
    top: 24,
    right: 28,
    transform: [{ rotate: '18deg' }],
  },
  decorPawBottom: {
    position: 'absolute',
    bottom: 92,
    left: 24,
    transform: [{ rotate: '-16deg' }],
  },
  decorPawSmall: {
    position: 'absolute',
    bottom: 26,
    right: 42,
    transform: [{ rotate: '12deg' }],
  },
  decorBoneLeft: {
    position: 'absolute',
    top: 154,
    left: -8,
    transform: [{ rotate: '-22deg' }],
  },
  decorBoneRight: {
    position: 'absolute',
    top: 214,
    right: 0,
    transform: [{ rotate: '24deg' }],
  },
  logoGlow: {
    position: 'absolute',
    top: 22,
    alignSelf: 'center',
    width: 285,
    height: 132,
    borderRadius: 999,
    backgroundColor: DoggyDexTheme.colors.gold,
    opacity: 0.055,
    shadowColor: DoggyDexTheme.colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 36,
  },
  landingLogo: {
    marginBottom: 18,
    transform: [{ scale: 1.12 }],
    zIndex: 2,
  },
  landingHeading: {
    color: DoggyDexTheme.colors.text,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 0.2,
    marginBottom: 8,
  },
  landingSubtitle: {
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 16,
    lineHeight: 23,
    fontWeight: '600',
    textAlign: 'center',
    maxWidth: 350,
    alignSelf: 'center',
    marginBottom: 16,
  },
  previewLabel: {
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '800',
    letterSpacing: 1,
    textAlign: 'center',
    textTransform: 'uppercase',
    marginBottom: 9,
  },
  collectionPreviewRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  previewStatLine: {
    color: '#716B67',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 24,
  },
  previewStatNumber: {
    color: '#716B67',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
  },
  previewCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    overflow: 'hidden',
    backgroundColor: DoggyDexTheme.colors.surface,
    borderWidth: 2,
    borderColor: DoggyDexTheme.colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: DoggyDexTheme.colors.text,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  previewLockedCircle: {
    backgroundColor: '#EFE2CF',
    borderColor: '#DCC5A6',
    opacity: 0.82,
  },
  chooserCards: {
    width: '100%',
    maxWidth: 420,
    gap: 24,
  },
  chooserCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    paddingVertical: 18,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: DoggyDexTheme.colors.border,
    borderRadius: DoggyDexTheme.radii.medium,
    backgroundColor: DoggyDexTheme.colors.surface,
    ...DoggyDexTheme.shadow,
  },
  chooserCardHover: {
    borderColor: PAW_FOCUS_COLOR,
    boxShadow: '0 4px 10px 0 #0002',
    elevation: 2,
  },
  landingActionCard: {
    paddingVertical: 15,
    paddingHorizontal: 16,
    borderWidth: 2,
  },
  landingActionIcon: {
    backgroundColor: '#FFF2D2',
  },
  chooserIcon: {
    fontSize: 28,
    lineHeight: 34,
  },
  chooserCardTextWrap: {
    flex: 1,
    gap: 2,
    justifyContent: 'center',
    flexDirection: 'column',
    minHeight: 44,
  },
  chooserCardTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    color: DoggyDexTheme.colors.text,
  },
  chooserCardTitleHover: {
    color: DoggyDexTheme.colors.primary,
  },
  chooserCardBody: {
    fontSize: 14,
    lineHeight: 20,
    color: DoggyDexTheme.colors.textSecondary,
  },
  gateIcon: {
    width: 56,
    height: 56,
    marginBottom: 10,
  },
  gateText: {
    fontSize: 15,
    lineHeight: 22,
    marginTop: 12,
    textAlign: 'center',
  },
  authControls: {
    marginTop: 14,
    gap: 10,
    alignItems: 'stretch',
    width: '100%',
    maxWidth: 340,
  },
  authActionButton: {
    width: '100%',
    alignItems: 'center',
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  authPrimaryButton: {
    backgroundColor: '#FF9F1C',
    borderWidth: 1,
    borderColor: '#E68A00',
    boxShadow: '0 2px 6px 0 #1E3A8A33',
    elevation: 2,
  },
  authPrimaryHover: {
    backgroundColor: '#E58E19',
    borderColor: '#E68A00',
  },
  authSecondary: {
    backgroundColor: '#FFE066',
  },
  authSecondaryHover: {
    backgroundColor: '#F7D64A',
  },
  authTertiary: {
    backgroundColor: '#B8E1FF',
  },
  authTertiaryHover: {
    backgroundColor: '#9BD3F7',
  },
  googleButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#DADCE0',
  },
  googleButtonHover: {
    backgroundColor: 'rgba(255,140,102,0.14)',
    borderColor: PAW_FOCUS_COLOR,
  },
  googleButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  googleLogo: {
    width: 18,
    height: 18,
  },
  googleButtonLabel: {
    fontWeight: '600',
    color: '#202124',
    textAlign: 'center',
  },
  orRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#B6BDC4',
  },
  orText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.3,
    color: '#687076',
  },
  input: {
    fontFamily: APP_FONT_FAMILY,
    width: '100%',
    maxWidth: 340,
    marginTop: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#687076',
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    lineHeight: 20,
    ...(Platform.OS === 'web'
      ? {
          outlineStyle: 'none',
          outlineWidth: 0,
        }
      : null),
  },
  inputFocused: {
    borderColor: PAW_FOCUS_COLOR,
    ...(Platform.OS === 'web'
      ? {
          outlineStyle: 'solid',
          outlineWidth: 2,
          outlineColor: PAW_FOCUS_COLOR,
        }
      : null),
  },
  buttonPressed: {
    transform: [{ scale: 0.98 }],
  },
  buttonLabel: {
    fontWeight: '600',
    textAlign: 'center',
    width: '100%',
  },
  authPrimaryLabel: {
    color: '#FFFFFF',
    fontSize: Platform.select({ web: 18, default: 16 }),
    lineHeight: Platform.select({ web: 24, default: 22 }),
    letterSpacing: 0.75,
    fontWeight: '500',
  },
  authSecondaryLabel: {
    color: '#2D2100',
    fontSize: Platform.select({ web: 16, default: 15 }),
    lineHeight: Platform.select({ web: 22, default: 20 }),
    letterSpacing: 0.4,
    fontWeight: '600',
  },
  signInError: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 12,
    width: '100%',
    maxWidth: 340,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FDA29B',
    backgroundColor: '#FEF3F2',
    color: '#B42318',
    fontWeight: '600',
    textAlign: 'center',
  },
  signOutLink: {
    marginTop: 6,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: '#0A7EA4',
  },
  signOutLinkHover: {
    opacity: 0.7,
  },
});
