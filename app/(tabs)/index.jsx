import { prepareQuizCatalog } from '@/lib/catalog-snapshots';
import { PlayerWelcome } from '@/components/player-onboarding';
import { useUserOnboarding } from '@/hooks/use-user-onboarding';
import { requiresEmailVerification } from '@/lib/email-verification';
import { canShowHomeWelcome, shouldOfferGuidedTutorial } from '@/lib/onboarding-rules';
import { SplashHandoff, SplashTransition } from '@/components/splash-transition';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DoggyDexTheme } from '@/constants/theme';
import { auth, db } from '@/lib/firebase-services';
import { logoutUserSession } from '@/lib/auth-session';
import { finishSignInTransition } from '@/lib/auth-transition';
import { getLocalImgAsset } from '@/lib/local-image-assets';
import { playTouchSound } from '@/lib/audio-manager';
import { getLevelProgress, getNextTrainerRank, loadBreedProgress } from '@/lib/progression-store';
import { TrainerRankImage } from '@/components/trainer-rank-image';
import { resolveProfilePhotoURL } from '@/lib/profile-photo';
import { claimUserTutorial, getUserProfileUsername, hasUsername, upsertUserProfile } from '@/lib/user-store';
import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import dogBreedsData from '../../data/dog-breeds.json';

const DOGGYDEX_LOGO = require('../../img/doggydex.png');
const TOTAL_CATALOG_BREEDS = dogBreedsData.breeds.length;

function toSafeKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const BREED_COMPLETION_CATALOG = dogBreedsData.breeds.map((breed) => {
  const breedName = String(breed?.breed || breed?.breed_name || '').trim();
  const coats = Array.isArray(breed?.coats) ? breed.coats : [];
  const breedId = String(coats[0]?.breed_id || breed?.breed_id || toSafeKey(breedName));

  return {
    breedId,
    breedName,
    coatAliases: coats.map((coat) => {
      const colorName = coat?.color_name || coat?.coat_color || coat?.name || '';
      return [
        coat?.coat_name,
        coat?.coat_id,
        `${breedId}__${toSafeKey(colorName)}`,
      ].filter((value) => value !== null && value !== undefined && String(value).trim());
    }),
  };
});

function buildFirestoreCompletionCatalog(breedsSnapshot, coatsSnapshot) {
  const coatsByBreed = new Map();

  coatsSnapshot.docs.forEach((coatDoc) => {
    const coat = coatDoc.data() || {};
    const breedId = String(coat.breed_id || '').trim();
    if (!breedId) return;
    if (!coatsByBreed.has(breedId)) coatsByBreed.set(breedId, []);
    coatsByBreed.get(breedId).push([
      coatDoc.id,
      coat.coat_name,
      coat.coat_id,
      `${breedId}__${toSafeKey(coat.color_name || coat.coat_color || '')}`,
    ].filter((value) => value !== null && value !== undefined && String(value).trim()));
  });

  return breedsSnapshot.docs.map((breedDoc) => {
    const breed = breedDoc.data() || {};
    const breedId = String(breed.breed_id || breedDoc.id).trim();
    return {
      breedId,
      breedName: String(breed.breed_name || '').trim(),
      coatAliases: coatsByBreed.get(breedId) || [],
    };
  });
}

function buildRecentDiscoveryCatalog(breedsSnapshot, coatsSnapshot) {
  const catalog = new Map();
  const breedNames = new Map(breedsSnapshot.docs.map((breedDoc) => {
    const breed = breedDoc.data() || {};
    const breedId = String(breed.breed_id || breedDoc.id).trim();
    return [breedId, String(breed.breed_name || breed.breed || breedId).trim()];
  }));

  coatsSnapshot.docs.forEach((coatDoc) => {
    const coat = coatDoc.data() || {};
    const discovery = {
      breedId: String(coat.breed_id || '').trim(),
      breedName: breedNames.get(String(coat.breed_id || '').trim()) || String(coat.breed_id || '').trim(),
      coatId: coatDoc.id,
      coatName: String(coat.color_name || coat.coat_color || coat.coat_name || coatDoc.id).trim(),
      image: getLocalImgAsset(coat.img_filename),
    };

    [coatDoc.id, coat.coat_name, coat.coat_id]
      .filter((value) => value !== null && value !== undefined && String(value).trim())
      .forEach((alias) => catalog.set(String(alias), discovery));
  });

  return catalog;
}

function getTimestampMillis(value) {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  return Number(value?.seconds || value?._seconds || 0) * 1000;
}

function resolveRecentDiscoveries(userData, breedProgress, coatCatalog) {
  const exactHistory = Array.isArray(userData?.recentlyUnlockedCoats)
    ? userData.recentlyUnlockedCoats
    : [];
  const fallbackHistory = [...breedProgress]
    .sort((left, right) => getTimestampMillis(right?.lastCorrectAt) - getTimestampMillis(left?.lastCorrectAt))
    .flatMap((record) => [...(Array.isArray(record?.unlockedCoats) ? record.unlockedCoats : [])].reverse());
  const history = exactHistory.length ? exactHistory : fallbackHistory;
  const seen = new Set();

  return history
    .map((entry) => coatCatalog.get(String(entry?.coatId ?? entry)))
    .filter((discovery) => {
      if (!discovery?.image || seen.has(discovery.coatId)) return false;
      seen.add(discovery.coatId);
      return true;
    })
    .slice(0, 5);
}

function getBalancedRankLabel(rank = '') {
  const words = String(rank).trim().toUpperCase().split(/\s+/).filter(Boolean);

  if (words.join(' ') === 'SENIOR SNOOPERVISOR') {
    return 'SENIOR\nSNOOPER-\nVISOR';
  }

  if (words.length <= 1) {
    return words[0] || '';
  }

  if (words.length === 2) {
    return `${words[0]}\n${words[1]}`;
  }

  const totalLength = words.join('').length;
  if (words.length === 3 && totalLength >= 24) {
    return words.join('\n');
  }

  let bestSplit = 1;
  let bestDelta = Number.POSITIVE_INFINITY;

  for (let splitIndex = 1; splitIndex < words.length; splitIndex += 1) {
    const firstLineLength = words.slice(0, splitIndex).join('').length;
    const secondLineLength = totalLength - firstLineLength;
    const delta = Math.abs(firstLineLength - secondLineLength);

    if (delta < bestDelta) {
      bestDelta = delta;
      bestSplit = splitIndex;
    }
  }

  return `${words.slice(0, bestSplit).join(' ')}\n${words.slice(bestSplit).join(' ')}`;
}

function getRankBadgeLabelStyle(rank = '') {
  const words = String(rank).trim().split(/\s+/).filter(Boolean);
  const longestWordLength = words.reduce((longest, word) => Math.max(longest, word.length), 0);

  if (longestWordLength >= 10) {
    return styles.levelBadgeLabelLong;
  }

  if (longestWordLength >= 9 || words.join('').length >= 15) {
    return styles.levelBadgeLabelMedium;
  }

  return null;
}

function CollectionRing({ percentage, loading = false }) {
  const radius = 43;
  const circumference = 2 * Math.PI * radius;

  return (
    <View style={styles.collectionRingWrap}>
      <Svg width={102} height={102} viewBox="0 0 108 108" style={styles.collectionRingSvg}>
        <Circle cx="54" cy="54" r={radius} stroke="#E8DDCF" strokeWidth="8" fill="none" />
        <Circle
          cx="54"
          cy="54"
          r={radius}
          stroke="#F29032"
          strokeWidth="8"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - percentage / 100)}
          rotation="-90"
          origin="54, 54"
        />
      </Svg>
      <ThemedText style={styles.collectionPercent}>{loading ? '…' : `${percentage}%`}</ThemedText>
      <ThemedText style={styles.collectionComplete}>DISCOVERED</ThemedText>
    </View>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const [user, setUser] = useState(null);
  const onboarding = useUserOnboarding(user);
  const showFirstQuizCta = shouldOfferGuidedTutorial(onboarding);
  const [welcomeUid, setWelcomeUid] = useState(null);
  const [verifiedUsernameUid, setVerifiedUsernameUid] = useState(null);
  const [isHomeFocused, setIsHomeFocused] = useState(false);
  const homeFocusedRef = useRef(false);
  const welcomeClaimRef = useRef(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [breedProgress, setBreedProgress] = useState([]);
  const [collectionReadyUid, setCollectionReadyUid] = useState(null);
  const [recentDiscoveries, setRecentDiscoveries] = useState([]);
  const [completionCatalog, setCompletionCatalog] = useState(BREED_COMPLETION_CATALOG);
  const [totalXP, setTotalXP] = useState(0);
  const [username, setUsername] = useState('Trainer');
  const [profilePhotoURL, setProfilePhotoURL] = useState(null);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(null);
  const [isLaunchingQuiz, setIsLaunchingQuiz] = useState(false);
  const [isHomeLoading, setIsHomeLoading] = useState(true);
  const authCheckIdRef = useRef(0);
  const playPulse = useRef(new Animated.Value(0)).current;
  const profileAvatarScale = useRef(new Animated.Value(1)).current;

  useFocusEffect(useCallback(() => {
    homeFocusedRef.current = true;
    setIsHomeFocused(true);
    setIsLaunchingQuiz(false);
    welcomeClaimRef.current = null;
    return () => { homeFocusedRef.current = false; setIsHomeFocused(false); };
  }, []));

  useEffect(() => {
    if (!canShowHomeWelcome({ uid: user?.uid, verifiedUsernameUid, isFocused: isHomeFocused, isLoading: isHomeLoading, isLaunchingQuiz, onboarding })) return;
    if (welcomeClaimRef.current === user.uid) return;
    welcomeClaimRef.current = user.uid;
    const uid = user.uid;
    claimUserTutorial(uid, 'hasSeenWelcome').then((claimed) => {
      if (claimed && homeFocusedRef.current && auth.currentUser?.uid === uid) setWelcomeUid(uid);
    }).catch((error) => {
      welcomeClaimRef.current = null;
      console.warn('Could not save welcome tutorial', error);
    });
  }, [isHomeFocused, isHomeLoading, isLaunchingQuiz, onboarding, user?.uid, verifiedUsernameUid]);

  useEffect(() => {
    const animation = Animated.timing(profileAvatarScale, {
      toValue: isProfileMenuOpen ? 1.12 : 1,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });

    animation.start();
    return () => animation.stop();
  }, [isProfileMenuOpen, profileAvatarScale]);

  useEffect(() => {
    if (!isHomeFocused) return undefined;
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(playPulse, {
          toValue: 1,
          duration: 1700,
          useNativeDriver: true,
        }),
        Animated.timing(playPulse, {
          toValue: 0,
          duration: 1700,
          useNativeDriver: true,
        }),
      ])
    );

    animation.start();
    return () => animation.stop();
  }, [isHomeFocused, playPulse]);

  useEffect(() => {
    let isActive = true;

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      const authCheckId = authCheckIdRef.current + 1;
      authCheckIdRef.current = authCheckId;
      const isCurrentAuthCheck = () =>
        isActive
        && authCheckIdRef.current === authCheckId
        && auth.currentUser?.uid === firebaseUser?.uid;

      if (!isActive) return;

      setIsHomeLoading(true);
      setVerifiedUsernameUid(null);
      setUser(firebaseUser ?? null);
      setProfilePhotoURL(firebaseUser?.photoURL ?? null);
      setAuthChecked(true);

      try {
        if (!firebaseUser) {
          setBreedProgress([]);
          setRecentDiscoveries([]);
          setTotalXP(0);
          setUsername('Trainer');
          return;
        }

        if (requiresEmailVerification(firebaseUser)) {
          router.replace('/verify-email');
          return;
        }

        try {
          await upsertUserProfile(firebaseUser);
        } catch (profileError) {
          console.warn('Failed to sync user profile', profileError);
        }

        if (!isCurrentAuthCheck()) return;

        try {
          const storedUsername = await getUserProfileUsername(firebaseUser.uid);

          if (!isCurrentAuthCheck()) return;

          if (!hasUsername(storedUsername)) {
            router.replace('/doggydex');
            return;
          }
          setUsername(storedUsername);
          setVerifiedUsernameUid(firebaseUser.uid);
        } catch (usernameCheckError) {
          console.warn('Failed to check username requirement', usernameCheckError);
          if (isCurrentAuthCheck()) {
            setUsername(firebaseUser.displayName || 'Trainer');
          }
          return;
        }

        if (!isCurrentAuthCheck()) return;

        try {
          const [storedBreedProgress, userSnap, liveCatalogSnapshots] = await Promise.all([
            loadBreedProgress(firebaseUser.uid),
            getDoc(doc(db, 'users', firebaseUser.uid)),
            prepareQuizCatalog().then(([coats, breeds]) => [breeds, coats]).catch((catalogError) => {
              console.warn('[HOME] Failed to load live breed catalog; using bundled fallback', catalogError);
              return null;
            }),
          ]);

          if (!isCurrentAuthCheck()) return;

          const userData = userSnap.exists() ? userSnap.data() : {};
          setProfilePhotoURL(resolveProfilePhotoURL(userData, firebaseUser.photoURL || null));
          const storedTotalXP = Math.max(0, Number(userData.totalXP) || 0);
          const recalculatedProgress = getLevelProgress(storedTotalXP);

          // The focused collection listener owns discovery counts.
          if (liveCatalogSnapshots) {
            setCompletionCatalog(buildFirestoreCompletionCatalog(...liveCatalogSnapshots));
            const coatCatalog = buildRecentDiscoveryCatalog(...liveCatalogSnapshots);
            setRecentDiscoveries(resolveRecentDiscoveries(userData, storedBreedProgress, coatCatalog));
          } else {
            setRecentDiscoveries([]);
          }
          setTotalXP(storedTotalXP);

          if (
            Number(userData.level) !== recalculatedProgress.level
            || userData.trainerRank !== recalculatedProgress.rank
          ) {
            await setDoc(doc(db, 'users', firebaseUser.uid), {
              level: recalculatedProgress.level,
              trainerRank: recalculatedProgress.rank,
            }, { merge: true });
          }
        } catch (progressError) {
          if (!isCurrentAuthCheck()) return;

          setRecentDiscoveries([]);
          setTotalXP(0);
          console.warn('[HOME] Failed to load player progress', progressError);
        }
      } finally {
        if (isCurrentAuthCheck() || (isActive && !firebaseUser)) {
          setIsHomeLoading(false);
          if (firebaseUser) {
            finishSignInTransition();
          }
        }
      }
    });

    return () => {
      isActive = false;
      authCheckIdRef.current += 1;
      unsubscribe();
    };
  }, [router]);

  useFocusEffect(useCallback(() => {
    const currentUser = auth.currentUser;
    if (!currentUser?.uid) return undefined;

    let active = true;
    Promise.all([
      getUserProfileUsername(currentUser.uid),
      getDoc(doc(db, 'users', currentUser.uid)).catch(() => null),
      currentUser.reload().catch(() => null),
      loadBreedProgress(currentUser.uid),
      prepareQuizCatalog().catch(() => null),
    ])
      .then(([storedUsername, profileSnapshot, , refreshedBreedProgress, catalogSnapshots]) => {
        if (!active || auth.currentUser?.uid !== currentUser.uid) return;
        // Do not overwrite a newer collection snapshot with this one-time read.
        if (profileSnapshot?.exists()) {
          const profile = profileSnapshot.data();
          setTotalXP(Math.max(0, Number(profile.totalXP) || 0));
          if (catalogSnapshots) {
            const [coats, breeds] = catalogSnapshots;
            setCompletionCatalog(buildFirestoreCompletionCatalog(breeds, coats));
            setRecentDiscoveries(resolveRecentDiscoveries(profile, refreshedBreedProgress, buildRecentDiscoveryCatalog(breeds, coats)));
          }
        }
        if (hasUsername(storedUsername) && auth.currentUser?.uid === currentUser.uid) {
          setUsername(storedUsername);
          setVerifiedUsernameUid(currentUser.uid);
        }
        setProfilePhotoURL(resolveProfilePhotoURL(profileSnapshot?.data(), auth.currentUser?.photoURL || null));
      })
      .catch((error) => console.warn('Failed to refresh home profile and collection', error));

    return () => {
      active = false;
    };
  }, []));

  // Home can remain mounted throughout onboarding. Only this live subscription
  // publishes collection counts, so delayed sign-in reads cannot restore zero.
  useFocusEffect(useCallback(() => {
    const uid = user?.uid;
    if (!uid || auth.currentUser?.uid !== uid) return undefined;
    let active = true;
    setCollectionReadyUid(null);
    const unsubscribe = onSnapshot(collection(db, 'users', uid, 'breedProgress'),
      { includeMetadataChanges: true }, snapshot => {
        if (!active || auth.currentUser?.uid !== uid) return;
        // An empty local cache is not evidence of an empty saved collection.
        if (snapshot.metadata.fromCache && snapshot.empty) return;
        setBreedProgress(snapshot.docs.map(record => ({ id: record.id, ...record.data() })));
        setCollectionReadyUid(uid);
      }, error => console.warn('[HOME] Could not watch collection progress', error));
    return () => { active = false; unsubscribe(); };
  }, [user?.uid]));

  function handleOpenQuiz() {
    if (isLaunchingQuiz) return;
    playTouchSound();
    setIsProfileMenuOpen(false);
    setIsLaunchingQuiz(true);
    router.push(showFirstQuizCta ? '/quiz?mode=tutorial' : '/quiz');
  }

  function handleOpenLeaderboards() {
    playTouchSound();
    setIsProfileMenuOpen(false);
    router.push('/leaderboards');
  }

  function handleOpenHelp() {
    playTouchSound();
    setIsProfileMenuOpen(false);
    router.push('/help');
  }

  function handleOpenAbout() {
    playTouchSound();
    setIsProfileMenuOpen(false);
    router.push('/about');
  }

  function handleOpenAccount() {
    playTouchSound();
    setIsProfileMenuOpen(false);
    router.push('/account');
  }

  function handleOpenSettings() {
    playTouchSound();
    setIsProfileMenuOpen(false);
    router.push('/settings');
  }

  async function handleSignOut() {
    playTouchSound();
    setIsProfileMenuOpen(false);
    setSignOutError(null);
    setIsSigningOut(true);

    try {
      await logoutUserSession();
      authCheckIdRef.current += 1;
      setUser(null);
      setBreedProgress([]);
      setRecentDiscoveries([]);
      setTotalXP(0);
      setUsername('Trainer');
      setIsLaunchingQuiz(false);
      router.replace('/doggydex');
    } catch (error) {
      console.warn('Failed to clear signed-in user', error);
      setSignOutError('Could not sign out. Please try again.');
    } finally {
      setIsSigningOut(false);
    }
  }

  if (!authChecked) return <SplashTransition />;
  if (!user) return <Redirect href="/doggydex" />;

  const discoveredBreeds = completionCatalog.filter(breed => breedProgress.some(record =>
    [record.id, record.breedId, toSafeKey(record.breedName)].includes(breed.breedId)
    && (record.discovered === true || record.completed === true || record.unlockedCoats?.length > 0)
  )).length;
  const totalCatalogBreeds = completionCatalog.length || TOTAL_CATALOG_BREEDS;
  const levelProgress = getLevelProgress(totalXP);
  const nextRank = getNextTrainerRank(levelProgress.level);
  const collectionPercentage = Math.min(
    100,
    Math.round((discoveredBreeds / totalCatalogBreeds) * 100)
  );
  const avatarLetter = username.charAt(0).toUpperCase();
  const visibleRecentDiscoveries = recentDiscoveries.slice(0, 5);
  const collectionCardWidth = Math.min(Math.max(0, windowWidth - 28), 620);
  const compactTrainer = windowWidth < 360;
  const trainerTextWidth = collectionCardWidth - 32 - (compactTrainer ? 16 + 80 + 84 : 26 + 102 + 94);
  // Keep the three existing columns readable on narrow phones (including web,
  // where Text's native font-fitting behavior is unavailable).
  const trainerLevelFontSize = Math.min(28, trainerTextWidth / (`Level ${levelProgress.level}`.length * 0.72));
  const trainerXpFontSize = Math.min(16, trainerTextWidth / (`${levelProgress.currentLevelXP} / ${levelProgress.xpForNextLevel} XP`.length * 0.64));
  const badgeLongestWord = Math.max(...levelProgress.rank.split(/\s+/).map((word) => word.length));
  const isSnoopervisorRank = levelProgress.rank.trim().toLowerCase() === 'senior snoopervisor';
  const badgeFontSize = isSnoopervisorRank
    ? (compactTrainer ? 10 : 12)
    : Math.min(15, ((compactTrainer ? 80 : 102) - 22) / (badgeLongestWord * 0.75));
  const recentThumbnailSize = Math.min(80, Math.max(40, (collectionCardWidth - 74) / 5 - 4));

  return (
    <ThemedView style={styles.screen}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 14, 32),
            paddingBottom: Math.max(insets.bottom + 20, 28),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.content}>
          <View style={styles.topBar}>
            <View style={styles.profileMenuAnchor}>
              <Pressable
                accessibilityLabel="Open player menu"
                accessibilityRole="button"
                accessibilityState={{ expanded: isProfileMenuOpen }}
                onPress={() => {
                  playTouchSound();
                  setIsProfileMenuOpen((open) => !open);
                }}
                style={({ pressed }) => [styles.profileGroup, pressed && styles.profilePressed]}
              >
                <Animated.View style={{ transform: [{ scale: profileAvatarScale }] }}>
                  {profilePhotoURL ? (
                    <Image source={{ uri: profilePhotoURL }} style={styles.avatar} contentFit="cover" />
                  ) : (
                    <View style={[styles.avatar, styles.avatarFallback]}>
                      <ThemedText style={styles.avatarLetter}>{avatarLetter}</ThemedText>
                    </View>
                  )}
                  <View style={styles.avatarMenuBadge}>
                    <MaterialIcons name="keyboard-arrow-down" size={15} color="#6B4F36" />
                  </View>
                </Animated.View>
              </Pressable>
            </View>
          </View>

          {signOutError ? <ThemedText style={styles.signOutError}>{signOutError}</ThemedText> : null}

          <View style={styles.hero}>
            <Image source={DOGGYDEX_LOGO} style={styles.heroLogo} contentFit="contain" />
            <View style={styles.heroTagline}>
              <ThemedText style={styles.heroTaglineLine}>Guess dog breeds.</ThemedText>
              <View style={styles.heroTaglineRow}>
                <ThemedText style={styles.heroTaglineLine}>Unlock </ThemedText>
                <ThemedText style={styles.heroAccent}>every</ThemedText>
                <ThemedText style={styles.heroTaglineLine}> coat.</ThemedText>
              </View>
            </View>
          </View>

          <Pressable accessibilityRole="button" accessibilityLabel="View your trainer profile and progress" onPress={() => { playTouchSound(); router.push(user ? '/profile' : '/login'); }} style={[styles.infoCard, styles.trainerCard, compactTrainer && styles.trainerCardCompact]}>
            <View style={[styles.levelBadge, compactTrainer && styles.levelBadgeCompact, isSnoopervisorRank && { paddingHorizontal: 3 }]}>
              <TrainerRankImage rank={levelProgress.rank} size={compactTrainer ? 48 : 60} />
              <ThemedText
                style={[styles.levelBadgeLabel, getRankBadgeLabelStyle(levelProgress.rank), { fontSize: badgeFontSize }, isSnoopervisorRank && { lineHeight: compactTrainer ? 14 : 16 }]}
                accessibilityLabel={levelProgress.rank}
                numberOfLines={3}
                adjustsFontSizeToFit
                minimumFontScale={0.76}
                ellipsizeMode="clip"
              >
                {getBalancedRankLabel(levelProgress.rank)}
              </ThemedText>
            </View>

            <View style={styles.progressDetails}>
              <ThemedText style={[styles.eyebrow, { fontSize: Math.min(13, trainerTextWidth / 9) }]} numberOfLines={2} adjustsFontSizeToFit>TRAINER PROGRESS</ThemedText>
              <ThemedText style={[styles.levelTitle, { fontSize: trainerLevelFontSize }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                Level <ThemedText style={[styles.orange, styles.levelValue, { fontSize: trainerLevelFontSize + 3 }]}>{levelProgress.level}</ThemedText>
              </ThemedText>
              <ThemedText style={[styles.xpText, { fontSize: trainerXpFontSize }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                <ThemedText style={[styles.orange, { fontSize: trainerXpFontSize }]}>{levelProgress.currentLevelXP}</ThemedText> / {levelProgress.xpForNextLevel} XP
              </ThemedText>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${levelProgress.percentage}%` }]} />
              </View>
              <ThemedText style={[styles.helperText, styles.xpHelperText]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85}>
                {levelProgress.xpRemaining} XP until Level {levelProgress.level + 1}
              </ThemedText>
            </View>

            <View style={[styles.rewardWrap, compactTrainer && styles.rewardWrapCompact]}>
              <View style={styles.rewardIcon}>
                <TrainerRankImage rank={nextRank?.name || levelProgress.rank} size={48} />
              </View>
              <ThemedText style={styles.rewardLabel}>{nextRank ? 'NEXT RANK' : 'TOP RANK'}</ThemedText>
              <ThemedText
                style={[styles.rewardRank, getRankBadgeLabelStyle(nextRank?.name || 'Champion') === styles.levelBadgeLabelLong && styles.rewardRankLong]}
                numberOfLines={3}
                adjustsFontSizeToFit
                minimumFontScale={0.76}
              >
                {nextRank ? nextRank.name : 'Champion'}
              </ThemedText>
              {nextRank ? <ThemedText style={styles.rewardLevel}>Level {nextRank.minLevel}</ThemedText> : null}
            </View>
          </Pressable>

          <Pressable
            onPress={() => {
              playTouchSound();
              router.push('/doggydex');
            }}
            style={({ pressed }) => [styles.infoCard, styles.collectionCard, pressed && styles.pressed]}
          >
            <View style={styles.collectionSummary}>
              <CollectionRing percentage={collectionPercentage} loading={collectionReadyUid !== user?.uid} />
              <View style={styles.collectionDetails}>
                <ThemedText style={styles.eyebrow}>DOGGYDEX COLLECTION</ThemedText>
                <ThemedText style={styles.collectionCount}>
                  <ThemedText style={styles.orange}>{collectionReadyUid === user?.uid ? discoveredBreeds : '…'}</ThemedText> / {totalCatalogBreeds}
                </ThemedText>
                <ThemedText style={styles.helperText}>Breeds discovered</ThemedText>
              </View>
              <View style={styles.collectionLink}>
                <MaterialIcons name="chevron-right" size={26} color="#3D332B" />
              </View>
            </View>
            {recentDiscoveries.length ? (
              <View style={styles.recentDiscoveries}>
                <ThemedText style={styles.recentDiscoveriesLabel}>Recently discovered</ThemedText>
                <View style={styles.previewRow}>
                  {visibleRecentDiscoveries.map((discovery) => (
                    <View key={discovery.coatId} style={styles.previewItem}>
                      <Image
                        source={discovery.image}
                        style={[
                          styles.previewDog,
                          { width: recentThumbnailSize, height: recentThumbnailSize },
                        ]}
                        contentFit="cover"
                      />
                      <View style={styles.previewLabelArea}>
                        <ThemedText style={styles.previewBreedName} numberOfLines={3} ellipsizeMode="tail">
                          {discovery.breedName}
                        </ThemedText>
                        <ThemedText style={styles.previewCoatName} numberOfLines={1} ellipsizeMode="tail">
                          {discovery.coatName}
                        </ThemedText>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </Pressable>

          <Pressable
            onPress={handleOpenQuiz}
            disabled={isLaunchingQuiz}
            style={({ pressed }) => [
              styles.primaryAction,
              (pressed || isLaunchingQuiz) && styles.primaryActionPressed,
            ]}
          >
            <Animated.View
              pointerEvents="none"
              style={[
                styles.primaryActionGlow,
                {
                  opacity: playPulse.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.18, 0.38],
                  }),
                  transform: [
                    {
                      scale: playPulse.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.98, 1.035],
                      }),
                    },
                  ],
                },
              ]}
            />
            <View style={styles.playCircle}>
              <MaterialIcons name="play-arrow" size={32} color={DoggyDexTheme.colors.primary} />
            </View>
            <View style={styles.actionCopy}>
              <ThemedText style={[styles.primaryActionTitle, showFirstQuizCta && styles.firstQuizTitle]}>
                {showFirstQuizCta ? (onboarding.guidedTutorialCorrectAnswers > 0 ? 'RESUME TUTORIAL' : 'START TUTORIAL') : 'Play Quiz'}
              </ThemedText>
              <ThemedText style={styles.primaryActionBody}>
                {showFirstQuizCta ? 'Learn to play in 3 guided questions' : 'Guess correct breeds to unlock new coats'}
              </ThemedText>
            </View>
          </Pressable>

        </View>
      </ScrollView>

      {isProfileMenuOpen ? (
        <>
          <Pressable
            accessibilityLabel="Close player menu"
            accessibilityRole="button"
            onPress={() => {
              playTouchSound();
              setIsProfileMenuOpen(false);
            }}
            style={styles.profileMenuBackdrop}
          />
          <View
            style={[
              styles.profileMenu,
              {
                top: Math.max(insets.top + 14, 32) + 82,
                left: Math.max(14, (windowWidth - 620) / 2),
              },
            ]}
          >
            <ThemedText style={styles.profileMenuName}>{username}</ThemedText>
            <ThemedText style={styles.profileMenuEmail} numberOfLines={1}>
              {user.email || 'Signed-in player'}
            </ThemedText>
            <Pressable
              accessibilityRole="button"
              onPress={handleOpenAccount}
              style={({ pressed }) => [styles.profileMenuItem, pressed && styles.profilePressed]}
            >
              <MaterialIcons name="manage-accounts" size={21} color="#C88727" />
              <ThemedText style={styles.profileMenuItemText}>Account</ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={handleOpenLeaderboards}
              style={({ pressed }) => [styles.profileMenuItem, styles.profileMenuItemFollowing, pressed && styles.profilePressed]}
            >
              <MaterialIcons name="emoji-events" size={21} color="#C88727" />
              <ThemedText style={styles.profileMenuItemText}>Leaderboards</ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={handleOpenSettings}
              style={({ pressed }) => [styles.profileMenuItem, styles.profileMenuItemFollowing, pressed && styles.profilePressed]}
            >
              <MaterialIcons name="settings" size={21} color="#C88727" />
              <ThemedText style={styles.profileMenuItemText}>Settings</ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={handleOpenHelp}
              style={({ pressed }) => [styles.profileMenuItem, styles.profileMenuItemFollowing, pressed && styles.profilePressed]}
            >
              <MaterialIcons name="help-outline" size={21} color="#C88727" />
              <ThemedText style={styles.profileMenuItemText}>Help</ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={handleOpenAbout}
              style={({ pressed }) => [styles.profileMenuItem, styles.profileMenuItemFollowing, pressed && styles.profilePressed]}
            >
              <MaterialIcons name="info-outline" size={21} color="#C88727" />
              <ThemedText style={styles.profileMenuItemText}>About</ThemedText>
            </Pressable>
            <View style={styles.profileMenuDivider} />
            <Pressable
              accessibilityRole="button"
              disabled={isSigningOut}
              onPress={handleSignOut}
              style={({ pressed }) => [styles.signOutMenuButton, pressed && styles.profilePressed]}
            >
              <MaterialIcons name="logout" size={21} color="#B42318" />
              <ThemedText style={styles.signOutMenuText}>
                {isSigningOut ? 'Signing out…' : 'Sign out'}
              </ThemedText>
            </Pressable>
          </View>
        </>
      ) : null}

      <SplashHandoff visible={isLaunchingQuiz || isHomeLoading} message={isLaunchingQuiz ? 'Preparing your quiz…' : 'Loading your collection…'} />
      <PlayerWelcome
        visible={welcomeUid === user?.uid && isHomeFocused && !isHomeLoading && !isLaunchingQuiz}
        username={username}
        onStart={() => { setWelcomeUid(null); handleOpenQuiz(); }}
        onExplore={() => { playTouchSound(); setWelcomeUid(null); }}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  firstQuizTitle: { fontSize: 19, lineHeight: 25 },
  screen: { flex: 1, backgroundColor: 'transparent' },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingHorizontal: 14 },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', gap: 12 },
  topBar: { flexDirection: 'row', alignItems: 'center', zIndex: 100, marginTop: -8 },
  profileMenuAnchor: { flex: 1, position: 'relative' },
  profileGroup: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 18, position: 'relative' },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3,
    borderColor: '#FFF6E7',
  },
  avatarMenuBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF6E7',
    borderWidth: 1,
    borderColor: '#E5C98D',
    ...DoggyDexTheme.shadow,
  },
  avatarFallback: { backgroundColor: DoggyDexTheme.colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: '#FFFFFF', fontSize: 25, fontWeight: '900' },
  profilePressed: { opacity: 0.72 },
  profileMenuBackdrop: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1000,
  },
  profileMenu: {
    position: 'absolute',
    width: 250,
    borderRadius: DoggyDexTheme.radii.medium,
    padding: 14,
    backgroundColor: 'rgba(255,246,232,0.98)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    ...DoggyDexTheme.shadow,
    zIndex: 1001,
  },
  profileMenuName: { color: '#2D241D', fontSize: 17, lineHeight: 22, fontWeight: '900' },
  profileMenuEmail: { color: '#71665D', fontSize: 12, lineHeight: 17, marginTop: 1 },
  profileMenuItem: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 13, paddingVertical: 6 },
  profileMenuItemFollowing: { marginTop: 3 },
  profileMenuItemText: { flex: 1, color: DoggyDexTheme.colors.text, fontSize: 14, lineHeight: 18, fontWeight: '800' },
  profileMenuDivider: { height: 1, backgroundColor: '#E6D8C8', marginVertical: 11 },
  signOutMenuButton: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 5 },
  signOutMenuText: { color: '#B42318', fontSize: 15, lineHeight: 20, fontWeight: '800' },
  signOutError: {
    fontSize: 12,
    lineHeight: 16,
    color: '#B42318',
    fontWeight: '700',
    backgroundColor: 'rgba(255,245,235,0.94)',
    padding: 8,
    borderRadius: 8,
  },
  hero: { alignItems: 'center', marginTop: -44, marginBottom: 24 },
  heroLogo: { width: '74%', maxWidth: 378, aspectRatio: 1.5 },
  heroTagline: {
    marginTop: -30,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  heroTaglineLine: {
    color: '#FFFFFF',
    fontSize: 23,
    lineHeight: 32,
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  heroTaglineRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'baseline',
  },
  heroAccent: {
    color: DoggyDexTheme.colors.primary,
    fontSize: 27,
    lineHeight: 36,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    padding: 15,
    borderRadius: DoggyDexTheme.radii.large,
    backgroundColor: 'rgba(255,246,232,0.96)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.8)',
    ...DoggyDexTheme.shadow,
  },
  trainerCard: {
    paddingVertical: 12,
  },
  trainerCardCompact: { gap: 8 },
  levelBadgeCompact: { width: 80, paddingHorizontal: 5 },
  levelBadge: {
    width: 102,
    minHeight: 110,
    borderRadius: 20,
    paddingVertical: 9,
    paddingHorizontal: 7,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#342541',
    borderWidth: 4,
    borderColor: '#C88727',
  },
  levelBadgeLabel: {
    width: '100%',
    marginTop: 6,
    color: '#FFFFFF',
    textAlign: 'center',
    fontSize: 15,
    lineHeight: 16,
    fontWeight: '900',
    flexShrink: 1,
    includeFontPadding: false,
    wordBreak: 'normal',
    overflowWrap: 'normal',
  },
  levelBadgeLabelMedium: { fontSize: 13, lineHeight: 15 },
  levelBadgeLabelLong: { fontSize: 12, lineHeight: 14 },
  progressDetails: { flex: 1, minWidth: 0, alignSelf: 'flex-start', paddingTop: 3 },
  eyebrow: {
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 17,
    letterSpacing: 1.1,
    fontWeight: '900',
    marginBottom: 4,
  },
  levelTitle: { color: DoggyDexTheme.colors.text, fontSize: 28, lineHeight: 33, fontWeight: '900', marginBottom: 3 },
  levelValue: { fontSize: 31 },
  orange: { color: DoggyDexTheme.colors.primary, fontWeight: '900' },
  xpText: { color: DoggyDexTheme.colors.text, fontSize: 16, lineHeight: 22, fontWeight: '900', marginTop: 0, marginBottom: 3 },
  progressTrack: {
    height: 11,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: DoggyDexTheme.colors.track,
    marginTop: 8,
    marginBottom: 8,
  },
  progressFill: { height: '100%', minWidth: 3, borderRadius: 6, backgroundColor: DoggyDexTheme.colors.primary },
  helperText: { color: DoggyDexTheme.colors.textSecondary, fontSize: 13, lineHeight: 17, fontWeight: '600' },
  xpHelperText: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
  rewardWrap: { width: 94, flexShrink: 0, alignItems: 'center', paddingVertical: 8, paddingHorizontal: 0 },
  rewardWrapCompact: { width: 84 },
  rewardIcon: { alignItems: 'center', justifyContent: 'center' },
  rewardLabel: {
    marginTop: 10,
    color: DoggyDexTheme.colors.textMuted,
    fontSize: 8,
    lineHeight: 12,
    textAlign: 'center',
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  rewardRank: {
    width: '100%',
    marginTop: 2,
    color: DoggyDexTheme.colors.text,
    fontSize: 12,
    lineHeight: 15,
    textAlign: 'center',
    fontWeight: '900',
    flexShrink: 1,
    includeFontPadding: false,
  },
  rewardRankLong: { fontSize: 10.5, lineHeight: 14 },
  rewardLevel: {
    marginTop: 1,
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 11,
    lineHeight: 13,
    textAlign: 'center',
    fontWeight: '800',
  },
  collectionCard: {
    minHeight: 138,
    marginTop: 8,
    paddingVertical: 5,
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  collectionSummary: { minHeight: 102, flexDirection: 'row', alignItems: 'center', gap: 13 },
  collectionRingWrap: { width: 102, height: 102, alignItems: 'center', justifyContent: 'center', opacity: 0.9 },
  collectionRingSvg: { position: 'absolute' },
  collectionPercent: { color: '#231F1B', fontSize: 23, lineHeight: 27, fontWeight: '900' },
  collectionComplete: { color: '#6B625A', fontSize: 8, lineHeight: 10, fontWeight: '800' },
  collectionDetails: { flex: 1, minWidth: 0 },
  collectionCount: { color: '#28221D', fontSize: 29, lineHeight: 34, fontWeight: '900' },
  recentDiscoveries: { width: '100%', marginTop: -4, paddingBottom: 6 },
  recentDiscoveriesLabel: {
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '800',
    marginLeft: 14,
    marginBottom: 3,
  },
  previewRow: {
    marginHorizontal: 8,
    flexDirection: 'row',
    gap: 4,
    marginTop: 3,
  },
  previewItem: { flex: 1, minWidth: 0, alignItems: 'center' },
  previewDog: {
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#FFF8EC',
  },
  previewLabelArea: {
    width: '100%',
    marginTop: 4,
    alignItems: 'center',
  },
  previewBreedName: {
    width: '100%',
    color: '#503D2E',
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  previewCoatName: {
    width: '100%',
    marginTop: 4,
    color: DoggyDexTheme.colors.textSecondary,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '400',
    textAlign: 'center',
  },
  collectionLink: { marginLeft: 'auto', alignItems: 'center', justifyContent: 'center' },
  primaryAction: {
    minHeight: 76,
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: DoggyDexTheme.radii.medium,
    backgroundColor: DoggyDexTheme.colors.primary,
    borderWidth: 2,
    borderColor: '#FF8E29',
    position: 'relative',
    overflow: 'hidden',
    shadowColor: '#2F251F',
    shadowOffset: { width: 0, height: 9 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 10,
  },
  primaryActionGlow: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#FFD260',
    borderRadius: DoggyDexTheme.radii.medium,
  },
  primaryActionPressed: { transform: [{ scale: 0.965 }, { translateY: 2 }] },
  playCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF9EF',
  },
  actionCopy: { flex: 1, minWidth: 0 },
  primaryActionTitle: { color: '#FFFFFF', fontSize: 24, lineHeight: 28, fontWeight: '900' },
  primaryActionBody: { color: '#FFFDF7', fontSize: 12, lineHeight: 17, fontWeight: '700', marginTop: 3 },
  pressed: { opacity: 0.9, transform: [{ scale: 0.985 }] },
});
