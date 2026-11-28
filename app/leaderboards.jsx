import { useTrainerProfile } from '@/hooks/use-trainer-profile';
import { LeaderboardsLocked } from '@/components/leaderboards-locked';
import { leaderboardAccess } from '@/lib/leaderboard-access';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DoggyDexTheme } from '@/constants/theme';
import { resolveProfilePhotoURL } from '@/lib/profile-photo';
import { loadPublicTrainer } from '@/lib/public-trainer-store';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase-services';
import { LEADERBOARD_CATEGORIES, loadLeaderboard } from '@/lib/leaderboard-store';
import { getLevelProgress } from '@/lib/progression-store';
import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const EMPTY_ENTRIES = [];
const entryKey = entry => entry.uid;
function RowSeparator() { return <View style={styles.rowGap} />; }

const CATEGORY_KEYS = ['weekly', 'allTime', 'xp', 'streak'];
const MEDALS = ['🥇', '🥈', '🥉'];

function formatValue(categoryKey, value) {
  const normalized = Math.max(0, Number(value) || 0).toLocaleString();
  if (categoryKey === 'xp') return `${normalized} XP`;
  if (categoryKey === 'streak') return `🔥 ${normalized}`;
  return normalized;
}

function Avatar({ entry }) {
  const photo = entry.photoURL;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [entry.uid, entry.photoURL]);
  if (photo && !failed) {
    return <Image source={photo} style={styles.avatar} contentFit="cover" onError={() => setFailed(true)} />;
  }

  return (
    <View style={[styles.avatar, styles.avatarFallback]}>
      <ThemedText style={styles.avatarLetter}>{entry.username.charAt(0).toUpperCase()}</ThemedText>
    </View>
  );
}

function useLeaderboardIdentity(entry) {
  const [identity, setIdentity] = useState(null);
  const viewerUid = auth.currentUser?.uid;
  useEffect(() => {
    setIdentity(null);
    if (!entry.uid || !viewerUid) return undefined;
    let active = true;
    if (entry.uid !== viewerUid) {
      loadPublicTrainer(entry.uid, { includeCollection: false }).then(({ profile }) => {
        if (active) setIdentity({ uid: entry.uid, viewerUid, profile });
      }).catch(() => { if (active) setIdentity(null); });
      return () => { active = false; };
    }
    const unsubscribe = onSnapshot(doc(db, 'users', entry.uid), snapshot => {
      if (active) setIdentity({ uid: entry.uid, viewerUid, profile: snapshot.data() });
    }, () => {
      // Keep rankings usable if the profile is unavailable.
      if (active) setIdentity(null);
    });
    return () => { active = false; unsubscribe(); };
  }, [entry.uid, viewerUid]);
  const profile = identity?.uid === entry.uid && identity?.viewerUid === viewerUid ? identity.profile : null;
  if (!profile) return entry;
  // Names belong to the live profile; competitive metrics stay server-owned.
  const username = String(profile.username || profile.displayName || '').trim();
  return { ...entry, username: username || entry.username, photoURL: resolveProfilePhotoURL(profile) };
}

function LeaderboardRow({ entry: record, categoryKey, isCurrentUser = false, showYourRank = false }) {
  const entry = useLeaderboardIdentity(record);
  const router = useRouter();
  const progress = getLevelProgress(entry.totalXP);
  const medal = entry.rank && entry.rank <= 3 ? MEDALS[entry.rank - 1] : null;

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`View ${entry.username}'s trainer profile`} onPress={() => router.push({ pathname: '/profile', params: { uid: entry.uid } })} style={[
      styles.rankCard,
      entry.rank && entry.rank <= 3 && styles.topThreeCard,
      isCurrentUser && styles.currentUserCard,
    ]}>
      {showYourRank ? <ThemedText style={styles.yourRankLabel}>YOUR RANK</ThemedText> : null}
      <View style={styles.rankRow}>
        <View style={styles.rankNumberWrap}>
          <ThemedText style={styles.rankNumber}>{medal || (entry.rank ? `#${entry.rank}` : '—')}</ThemedText>
        </View>
        <Avatar entry={entry} />
        <View style={styles.trainerCopy}>
          <View style={styles.nameRow}><ThemedText style={styles.username} numberOfLines={1}>{entry.username}</ThemedText>{isCurrentUser ? <View style={styles.youBadge}><ThemedText style={styles.youText}>YOU</ThemedText></View> : null}</View>
          <ThemedText style={styles.trainerMeta} numberOfLines={1}>
            Level {progress.level} · {progress.rank}
          </ThemedText>
        </View>
        <ThemedText style={[styles.metric, categoryKey === 'streak' && styles.streakMetric]}>
          {formatValue(categoryKey, entry.value)}
        </ThemedText>
      </View>
    </Pressable>
  );
}

export default function LeaderboardsRoute() {
  const { profile, loading, error, retry } = useTrainerProfile();
  const router = useRouter();
  if (leaderboardAccess({ profile, loading, error }).status !== 'unlocked') return <LeaderboardsLocked profile={profile} loading={loading} error={error} onRetry={retry} onBack={() => router.replace('/doggydex')} />;
  return <StableLeaderboardsScreen />;
}
function LeaderboardsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState(auth.currentUser);
  const [authChecked, setAuthChecked] = useState(false);
  const [categoryKey, setCategoryKey] = useState('weekly');
  const [leaderboard, setLeaderboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [retryToken, setRetryToken] = useState(0);
  // null means the loaded list has not reported its visible rows yet.
  const [visibleUids, setVisibleUids] = useState(null);
  const viewability = useRef({ itemVisiblePercentThreshold: 10 }).current;
  const onViewableItemsChanged = useRef(({ viewableItems }) => {
    const next = viewableItems.map(item => item.item.uid);
    setVisibleUids(previous => {
      // FlatList can report an empty loading layout before measuring real rows.
      if (previous === null && next.length === 0) return previous;
      return previous?.length === next.length && previous.every((uid, index) => uid === next[index]) ? previous : next;
    });
  }).current;
  const userUid = user?.uid;
  const routerRef = useRef(router);
  routerRef.current = router;
  const renderEntry = useCallback(({ item }) => <StableLeaderboardRow entry={item} categoryKey={categoryKey} isCurrentUser={item.uid === userUid} />, [categoryKey, userUid]);

  useEffect(() => onAuthStateChanged(auth, (nextUser) => {
    setUser(previous => previous?.uid === nextUser?.uid ? previous : nextUser);
    setAuthChecked(true);
  }), []);

  useEffect(() => {
    if (!authChecked) return undefined;
    if (!userUid) {
      routerRef.current.replace('/');
      return undefined;
    }

    let active = true;
    setLoading(true);
    setLeaderboard(null);
    setVisibleUids(null);
    setError(null);
    loadLeaderboard(categoryKey, userUid)
      .then((result) => {
        if (active) setLeaderboard(result);
      })
      .catch((loadError) => {
        console.warn('Failed to load leaderboard', loadError);
        if (active) setError('Could not load the leaderboard. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authChecked, categoryKey, retryToken, userUid]);

  const entries = leaderboard?.entries || EMPTY_ENTRIES;
  const currentUserInList = entries.some(entry => entry.uid === userUid);
  // Outside the ranked list there is no duplicate to wait for. Otherwise wait
  // for measurement before deciding whether the pinned rank should be shown.
  const hidePinnedRank = currentUserInList && (visibleUids === null || visibleUids.includes(userUid));
  const emptyMessage = categoryKey === 'weekly'
    ? 'No scores yet this week.\nPlay a quiz to get on the board!'
    : categoryKey === 'streak'
      ? 'No streaks recorded yet.\nPlay a quiz to start a streak!'
      : 'No scores recorded yet.\nPlay a quiz to get on the board!';

  return (
    <ThemedView style={styles.screen}>
      <FlatList
        key={categoryKey}
        style={{ flex: 1 }}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewability}
        data={loading || error ? EMPTY_ENTRIES : entries}
        keyExtractor={entryKey}
        contentContainerStyle={[styles.content, {
          paddingTop: Math.max(insets.top + 12, 24),
          paddingBottom: Math.max(insets.bottom + 24, 32),
        }]}
        ListHeaderComponent={(
          <>
            <View style={styles.headerRow}>
              <Pressable
                accessibilityLabel="Back to Home"
                accessibilityRole="button"
                onPress={() => router.back()}
                style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
              >
                <MaterialIcons name="arrow-back" size={24} color={DoggyDexTheme.colors.text} />
              </Pressable>
              <View style={styles.headerCopy}>
                <ThemedText style={styles.title}>Leaderboards</ThemedText>
                <ThemedText style={styles.subtitle}>See how you rank against other trainers</ThemedText>
              </View>
            </View>

            <View style={styles.tabs}>
              {CATEGORY_KEYS.map((key) => {
                const selected = categoryKey === key;
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    onPress={() => { if (key !== categoryKey) { setLoading(true); setLeaderboard(null); setVisibleUids(null); setCategoryKey(key); } }}
                    style={[styles.tab, selected && styles.selectedTab]}
                  >
                    <ThemedText style={[styles.tabText, selected && styles.selectedTabText]}>
                      {LEADERBOARD_CATEGORIES[key].label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>



            {loading ? (
              <View style={styles.stateWrap}>
                <ActivityIndicator color={DoggyDexTheme.colors.primary} size="large" />
                <ThemedText style={styles.stateText}>Loading leaderboard…</ThemedText>
              </View>
            ) : null}
            {error ? (
              <View style={styles.stateWrap}>
                <MaterialIcons name="cloud-off" size={34} color={DoggyDexTheme.colors.textMuted} />
                <ThemedText style={styles.stateText}>{error}</ThemedText>
                <Pressable onPress={() => setRetryToken((token) => token + 1)} style={styles.retryButton}>
                  <ThemedText style={styles.retryText}>Try again</ThemedText>
                </Pressable>
              </View>
            ) : null}
            {!loading && !error && entries.length === 0 ? (
              <View style={styles.stateWrap}>
                <MaterialIcons name="emoji-events" size={38} color="#C88727" />
                <ThemedText style={styles.stateText}>{emptyMessage}</ThemedText>
              </View>
            ) : null}
          </>
        )}
        renderItem={renderEntry}
        ItemSeparatorComponent={RowSeparator}
        showsVerticalScrollIndicator={false}
      />
      {!loading && !error && leaderboard?.currentUser?.uid === user?.uid ? <View style={[styles.pinnedRank, { minHeight: 112 + Math.max(12, insets.bottom), paddingBottom: Math.max(12, insets.bottom) }]}>
        <View style={hidePinnedRank && styles.rankInList}
          pointerEvents={hidePinnedRank ? 'none' : 'auto'}
          accessibilityElementsHidden={hidePinnedRank}
          importantForAccessibility={hidePinnedRank ? 'no-hide-descendants' : 'auto'}
          aria-hidden={hidePinnedRank}>
          <StableLeaderboardRow entry={leaderboard.currentUser} categoryKey={categoryKey} isCurrentUser showYourRank />
        </View>
      </View> : null}
    </ThemedView>
  );
}

// Visibility changes must not remount avatars/listeners or resize the list's
// viewport, which can feed back into FlatList's viewability calculation.
const StableLeaderboardRow = memo(LeaderboardRow);
const StableLeaderboardsScreen = memo(LeaderboardsScreen);

const styles = StyleSheet.create({
  rankInList: { opacity: 0 },
  screen: { flex: 1, backgroundColor: 'transparent' },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 14 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,246,232,0.96)',
    ...DoggyDexTheme.shadow,
  },
  headerCopy: { flex: 1 },
  title: { color: '#FFFFFF', fontSize: 30, lineHeight: 36, fontWeight: '900' },
  subtitle: { color: '#3F3026', fontSize: 13, lineHeight: 18, fontWeight: '600', marginTop: 1 },
  tabs: {
    flexDirection: 'row',
    marginTop: 20,
    marginBottom: 16,
    padding: 4,
    borderRadius: 15,
    backgroundColor: 'rgba(255,246,232,0.96)',
    ...DoggyDexTheme.shadow,
  },
  tab: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  selectedTab: { backgroundColor: DoggyDexTheme.colors.primary },
  tabText: { color: '#514338', fontSize: 12, fontWeight: '900' },
  selectedTabText: { color: '#FFFFFF', fontWeight: '800' },
  pinnedRank: { minHeight: 112, width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 14, paddingTop: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  youBadge: { backgroundColor: '#FFD9AD', borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
  youText: { fontSize: 10, lineHeight: 14, fontWeight: '800', color: '#5C2B08' },
  rankCard: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(255,246,232,0.96)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.82)',
    ...DoggyDexTheme.shadow,
  },
  topThreeCard: { borderColor: '#E6B653' },
  currentUserCard: { borderColor: DoggyDexTheme.colors.primary, borderWidth: 2, backgroundColor: '#FFEBCD' },
  yourRankLabel: { color: DoggyDexTheme.colors.primary, fontSize: 9, letterSpacing: 0.8, fontWeight: '900', marginBottom: 6 },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rankNumberWrap: { width: 38, alignItems: 'center' },
  rankNumber: { color: DoggyDexTheme.colors.text, fontSize: 15, fontWeight: '900' },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#6B4F36' },
  avatarLetter: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  trainerCopy: { flex: 1, minWidth: 0 },
  username: { flexShrink: 1, color: DoggyDexTheme.colors.text, fontSize: 15, lineHeight: 19, fontWeight: '900' },
  trainerMeta: { color: '#514338', fontSize: 10, lineHeight: 14, fontWeight: '600', marginTop: 1 },
  metric: { maxWidth: '30%', flexShrink: 1, color: '#8C3D16', fontSize: 15, fontWeight: '900', textAlign: 'right' },
  streakMetric: { color: '#8C3D16' },
  rowGap: { height: 9 },
  stateWrap: { alignItems: 'center', paddingVertical: 54, paddingHorizontal: 24 },
  stateText: { color: '#FFF8EC', fontSize: 14, lineHeight: 21, fontWeight: '700', textAlign: 'center', marginTop: 12 },
  retryButton: { marginTop: 14, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 12, backgroundColor: DoggyDexTheme.colors.primary },
  retryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  pressed: { opacity: 0.72 },
});
