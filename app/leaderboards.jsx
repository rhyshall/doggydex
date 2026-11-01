import { useTrainerProfile } from '@/hooks/use-trainer-profile';
import { LeaderboardsLocked } from '@/components/leaderboards-locked';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DoggyDexTheme } from '@/constants/theme';
import { resolveProfilePhotoURL } from '@/lib/profile-photo';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase-services';
import { LEADERBOARD_CATEGORIES, loadLeaderboard } from '@/lib/leaderboard-store';
import { getLevelProgress } from '@/lib/progression-store';
import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const CATEGORY_KEYS = ['weekly', 'allTime', 'xp', 'streak'];
const MEDALS = ['🥇', '🥈', '🥉'];

function formatValue(categoryKey, value) {
  const normalized = Math.max(0, Number(value) || 0).toLocaleString();
  if (categoryKey === 'xp') return `${normalized} XP`;
  if (categoryKey === 'streak') return `🔥 ${normalized}`;
  return normalized;
}

const photoCache = new Map();
function Avatar({ entry }) {
  const [photo, setPhoto] = useState(entry.photoURL);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setFailed(false); setPhoto(entry.photoURL);
    if (!entry.photoURL && entry.uid && auth.currentUser) {
      const key = auth.currentUser.uid + ':' + entry.uid;
      if (photoCache.size > 200) photoCache.clear();
      if (!photoCache.has(key)) photoCache.set(key, getDoc(doc(db, 'users', entry.uid)).then(snapshot => resolveProfilePhotoURL(snapshot.data())).catch(() => { photoCache.delete(key); return null; }));
      photoCache.get(key).then(url => { if (active) setPhoto(url); });
    }
    return () => { active = false; };
  }, [entry.uid, entry.photoURL]);
  if (photo && !failed) {
    return <Image source={{ uri: photo }} style={styles.avatar} contentFit="cover" onError={() => setFailed(true)} />;
  }

  return (
    <View style={[styles.avatar, styles.avatarFallback]}>
      <ThemedText style={styles.avatarLetter}>{entry.username.charAt(0).toUpperCase()}</ThemedText>
    </View>
  );
}

function LeaderboardRow({ entry, categoryKey, isCurrentUser = false, showYourRank = false }) {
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
  if (loading || error || !profile?.leaderboardEligible) return <LeaderboardsLocked profile={profile} loading={loading} error={error} onRetry={retry} onBack={() => router.replace('/doggydex')} />;
  return <LeaderboardsScreen />;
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
  const [visibleUids, setVisibleUids] = useState([]);
  const viewability = useRef({ itemVisiblePercentThreshold: 10 }).current;
  const onViewableItemsChanged = useRef(({ viewableItems }) => setVisibleUids(viewableItems.map(item => item.item.uid))).current;

  useEffect(() => onAuthStateChanged(auth, (nextUser) => {
    setUser(nextUser);
    setAuthChecked(true);
  }), []);

  useEffect(() => {
    if (!authChecked) return undefined;
    if (!user) {
      router.replace('/');
      return undefined;
    }

    let active = true;
    setLoading(true);
    setLeaderboard(null);
    setVisibleUids([]);
    setError(null);
    loadLeaderboard(categoryKey, user.uid)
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
  }, [authChecked, categoryKey, retryToken, router, user]);

  const entries = leaderboard?.entries || [];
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
        data={loading || error ? [] : entries}
        keyExtractor={(entry) => entry.uid}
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
                    onPress={() => { if (key !== categoryKey) { setLoading(true); setLeaderboard(null); setVisibleUids([]); setCategoryKey(key); } }}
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
        renderItem={({ item }) => (
          <LeaderboardRow
            entry={item}
            categoryKey={categoryKey}
            isCurrentUser={item.uid === user?.uid}
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.rowGap} />}
        showsVerticalScrollIndicator={false}
      />
      {!loading && !error && leaderboard?.currentUser?.uid === user?.uid ? <View style={[styles.pinnedRank, { minHeight: 112 + Math.max(12, insets.bottom), paddingBottom: Math.max(12, insets.bottom) }]}>
        {!visibleUids.includes(user.uid) ? <LeaderboardRow entry={leaderboard.currentUser} categoryKey={categoryKey} isCurrentUser showYourRank /> : null}
      </View> : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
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
  subtitle: { color: '#FFF8EC', fontSize: 13, lineHeight: 18, fontWeight: '600', marginTop: 1 },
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
  tabText: { color: DoggyDexTheme.colors.textSecondary, fontSize: 12, fontWeight: '800' },
  selectedTabText: { color: '#FFFFFF' },
  pinnedRank: { minHeight: 112, width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 14, paddingTop: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  youBadge: { backgroundColor: '#FFD9AD', borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
  youText: { fontSize: 10, lineHeight: 14, fontWeight: '800', color: '#793D0B' },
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
  trainerMeta: { color: DoggyDexTheme.colors.textSecondary, fontSize: 10, lineHeight: 14, fontWeight: '600', marginTop: 1 },
  metric: { maxWidth: '30%', flexShrink: 1, color: DoggyDexTheme.colors.primary, fontSize: 15, fontWeight: '900', textAlign: 'right' },
  streakMetric: { color: '#B44D2A' },
  rowGap: { height: 9 },
  stateWrap: { alignItems: 'center', paddingVertical: 54, paddingHorizontal: 24 },
  stateText: { color: '#FFF8EC', fontSize: 14, lineHeight: 21, fontWeight: '700', textAlign: 'center', marginTop: 12 },
  retryButton: { marginTop: 14, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 12, backgroundColor: DoggyDexTheme.colors.primary },
  retryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  pressed: { opacity: 0.72 },
});
