import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { CollectionMilestoneBadge } from '@/components/collection-milestone-badge';
import { DoggyDexTheme } from '@/constants/theme';
import { auth, db } from '@/lib/firebase-services';
import { getTrainerProfile } from '@/lib/trainer-profile';
import { getLocalImgAsset } from '@/lib/local-image-assets';
import { TrainerRankImage } from '@/components/trainer-rank-image';
import { RankArmoury } from '@/components/rank-armoury';
import { TRAINER_CLASS_PRESENTATION } from '@/lib/trainer-class-presentation';
import { ProfileCollectionCard } from '@/components/profile-collection-card';
import { RunDiscoveriesModal } from '@/components/run-discoveries';
import { loadPublicTrainer } from '@/lib/public-trainer-store';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

const STYLE_DESCRIPTIONS = {
  Companion: 'Loyal, friendly, and all about the bond.',
  Sleuth: 'Curious, observant, and always following a clue.',
  Adventurer: 'Bold, curious, and ready to explore.',
};

export default function TrainerProfileScreen() {
  const { uid } = useLocalSearchParams();
  const requestedUid = Array.isArray(uid) ? uid[0] : uid;
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [photoOpen, setPhotoOpen] = useState(false);
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const photoSize = Math.max(0, Math.min(480, width - insets.left - insets.right - 32, height - insets.top - insets.bottom - 100));
  const [result, setResult] = useState({ loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setPhotoOpen(false);
    setDiscoveryOpen(false);
    let active = true;
    let stopProfile;
    const stopAuth = onAuthStateChanged(auth, user => {
      stopProfile?.();
      if (!active) return;
      if (!user) { setResult({ signInRequired: true }); return; }
      const targetUid = requestedUid || user.uid;
      if (typeof targetUid !== 'string' || targetUid.includes('/')) { setResult({ missing: true }); return; }
      setResult({ loading: true });
      if (targetUid !== user.uid) {
        loadPublicTrainer(targetUid, { refresh: true }).then(({ profile }) => {
          if (active && auth.currentUser?.uid === user.uid) setResult({ data: profile, userId: targetUid, own: false });
        }).catch(error => {
          if (active && auth.currentUser?.uid === user.uid) setResult(error.code === 'functions/not-found' && error.details?.reason === 'trainer-not-found' ? { missing: true } : { error: true });
        });
        return;
      }
      stopProfile = onSnapshot(doc(db, 'users', targetUid), snapshot => {
        if (!active || auth.currentUser?.uid !== user.uid) return;
        setResult(snapshot.exists()
          ? { data: snapshot.data(), userId: targetUid, own: targetUid === user.uid }
          : { missing: true });
      }, () => { if (active && auth.currentUser?.uid === user.uid) setResult({ error: true }); });
    });
    return () => { active = false; stopAuth(); stopProfile?.(); };
  }, [requestedUid, attempt]);
  const profile = result.data ? getTrainerProfile(result.data) : null;
  const progress = profile?.progress;
  const discoveryImage = getLocalImgAsset(profile?.firstDiscoveryImage);
  const styleTheme = TRAINER_CLASS_PRESENTATION[profile?.trainerStyle?.name.toLowerCase()];
  const levelPercentage = progress ? progress.currentLevelXP / progress.xpForNextLevel * 100 : 0;
  const goBack = () => router.canGoBack() ? router.back() : router.replace('/');
  return <ThemedView style={styles.screen}>
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24, paddingLeft: Math.max(16, insets.left || 0), paddingRight: Math.max(16, insets.right || 0) }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={goBack} style={styles.back}><MaterialIcons name="arrow-back" size={27} color={DoggyDexTheme.colors.text} /></Pressable>
        <ThemedText accessibilityRole="header" style={styles.pageTitle}>{result.own ? 'Your Profile' : 'Trainer Profile'}</ThemedText>
      </View>
      {result.loading ? <ActivityIndicator size="large" color={DoggyDexTheme.colors.primary} accessibilityLabel="Loading trainer profile" /> : null}
      {result.error || result.missing || result.signInRequired ? <View style={styles.card}>
        <ThemedText style={styles.body}>{result.signInRequired ? 'Sign in to view trainer profiles.' : result.missing ? 'This trainer profile is no longer available.' : 'Could not load this profile. Check your connection and try again.'}</ThemedText>
        {!result.missing ? <Pressable accessibilityRole="button" style={styles.action} onPress={() => result.signInRequired ? router.push('/login') : setAttempt(value => value + 1)}><ThemedText style={styles.actionText}>{result.signInRequired ? 'Sign in' : 'Try again'}</ThemedText></Pressable> : null}
      </View> : null}
      {profile ? <>
        <View style={[styles.card, styles.identity]}>
          <View style={styles.identityRow}>
          {profile.photoURL ? <Pressable accessibilityRole="button" accessibilityLabel={`Enlarge ${profile.username}'s profile picture`} onPress={() => setPhotoOpen(true)}><Image source={{ uri: profile.photoURL }} style={styles.avatar} contentFit="cover" /></Pressable> : <View style={[styles.avatar, styles.avatarFallback]}><ThemedText style={styles.initial}>{profile.username.charAt(0).toUpperCase()}</ThemedText></View>}
          <View style={styles.identityCopy}>
          <ThemedText style={styles.username}>{profile.username}</ThemedText>
          <View style={styles.rankBadge}><TrainerRankImage rank={progress.rank} size={32} /><ThemedText style={styles.rankText}>{progress.rank}</ThemedText></View>
          {profile.joinedDate ? <ThemedText style={styles.joinedDate}>Trainer since {profile.joinedDate.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</ThemedText> : null}
          </View>
          </View>
          {result.data.collectionMilestones?.ultimateDogMaster?.earnedAt ? <CollectionMilestoneBadge kind="ultimateDogMaster" /> : null}
        </View>
        <View style={[styles.card, styles.progressCard]}>
          <ThemedText accessibilityRole="header" style={styles.sectionTitle}>TRAINER PROGRESS</ThemedText>
          <View style={styles.levelHeading}><View><ThemedText style={styles.journeyLabel}>CURRENT LEVEL</ThemedText><ThemedText style={styles.levelNumber}>{progress.level}</ThemedText></View><View style={styles.levelCopy}><ThemedText style={styles.endpointLevel}>Next up: Level {progress.level + 1}</ThemedText><ThemedText style={styles.body}>{progress.xpRemaining.toLocaleString()} XP to go</ThemedText></View></View>
          <View accessibilityRole="progressbar" accessibilityLabel="Current level XP" accessibilityValue={{ min: 0, max: progress.xpForNextLevel, now: progress.currentLevelXP }} style={styles.track}><View style={[styles.fill, { width: levelPercentage + '%' }]} /></View>
          <ThemedText style={styles.xpCaption}>{progress.currentLevelXP.toLocaleString()} / {progress.xpForNextLevel.toLocaleString()} XP this level</ThemedText>
          <View style={styles.rankPanel}>
            <View style={styles.rankEndpoints}>
              <View style={styles.rankEndpoint}><TrainerRankImage rank={progress.rank} size={58} /><ThemedText style={styles.journeyLabel}>CURRENT RANK</ThemedText><ThemedText style={styles.endpointName}>{progress.rank}</ThemedText></View>
              <MaterialIcons name={profile.nextRank ? 'east' : 'verified'} size={20} color={DoggyDexTheme.colors.textSecondary} />
              <View style={styles.rankEndpoint}><TrainerRankImage rank={profile.nextRank?.name || progress.rank} size={58} /><ThemedText style={styles.journeyLabel}>{profile.nextRank ? 'UNLOCKS AT LEVEL ' + profile.nextRank.minLevel : 'TOP RANK'}</ThemedText><ThemedText style={styles.endpointName}>{profile.nextRank?.name || 'Achieved'}</ThemedText></View>
            </View>
            <View accessibilityRole="progressbar" accessibilityLabel={profile.nextRank ? 'Progress toward ' + profile.nextRank.name : 'Top trainer rank achieved'} accessibilityValue={{ min: 0, max: 100, now: Math.round(profile.rankPercentage) }} style={styles.rankTrack}><View style={[styles.rankFill, { width: profile.rankPercentage + '%' }]} /></View>
            <ThemedText style={styles.rankCaption}>{profile.nextRank ? profile.nextRank.minLevel === progress.level + 1 ? 'Next rank at Level ' + profile.nextRank.minLevel : profile.rankXPRemaining.toLocaleString() + ' XP to your next rank' : 'You have reached the highest trainer rank.'}</ThemedText>
          </View>
        </View>
        <ProfileCollectionCard userId={result.userId} trainerName={profile.username} readOnly={!result.own} />
        {profile.firstDiscoveryName || profile.trainerStyle ? <View style={[styles.card, styles.journeyCard]}>
          <ThemedText accessibilityRole="header" style={styles.sectionTitle}>{result.own ? 'YOUR JOURNEY' : 'JOURNEY'}</ThemedText>
          {profile.firstDiscoveryName ? <View style={styles.detailRow}><Pressable style={styles.firstDogPortrait} disabled={!discoveryImage} accessibilityRole="button" accessibilityLabel={`Enlarge ${profile.firstDiscoveryName}, First Discovery`} onPress={() => setDiscoveryOpen(true)}>{discoveryImage ? <Image source={discoveryImage} accessibilityLabel={profile.firstDiscoveryName + ', First Discovery'} style={styles.firstDogImage} contentFit="cover" /> : <MaterialIcons name="pets" size={25} color={DoggyDexTheme.colors.primary} />}<View style={styles.firstDogStamp}><MaterialIcons name="pets" size={12} color={DoggyDexTheme.colors.primary} /></View></Pressable><View style={styles.detailCopy}><ThemedText style={styles.journeyLabel}>{result.own ? 'YOUR FIRST DISCOVERY' : 'FIRST DISCOVERY'}</ThemedText><ThemedText style={styles.detailName}>{profile.firstDiscoveryName}</ThemedText>{profile.firstDiscoveryDate ? <ThemedText style={styles.styleDescription}>{profile.firstDiscoveryDate.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</ThemedText> : null}</View></View> : null}
          {profile.firstDiscoveryName && profile.trainerStyle ? <View style={styles.journeyDivider} /> : null}
          {profile.trainerStyle ? <View style={[styles.detailRow, styles.stylePanel, { backgroundColor: styleTheme?.selectedTint, borderColor: styleTheme?.selectedBorder }]}><View style={[styles.journeyStyleIcon, { backgroundColor: styleTheme?.tint }]}><MaterialIcons name={profile.trainerStyle.icon} size={25} color={styleTheme?.accent} /></View><View style={styles.detailCopy}><ThemedText style={styles.journeyLabel}>{result.own ? 'YOUR TRAINER STYLE' : 'TRAINER STYLE'}</ThemedText><ThemedText style={[styles.detailName, { color: styleTheme?.accent }]}>{profile.trainerStyle.name}</ThemedText><ThemedText style={styles.styleDescription}>{STYLE_DESCRIPTIONS[profile.trainerStyle.name]}</ThemedText></View></View> : null}
        </View> : null}
        <View style={[styles.card, styles.statsCard]}>
          <ThemedText accessibilityRole="header" style={styles.sectionTitle}>TRAINER STATS</ThemedText>
          <View style={styles.stats}>
            <Stat icon="stars" label="Total XP" value={profile.totalXP} />
            <Stat icon="trending-up" label="Levels Gained" value={progress.level - 1} />
            <Stat icon="emoji-events" label="High Score" value={profile.leaderboardEligible ? profile.highScore : '—'} />
            <Stat icon="local-fire-department" label="Best Streak" value={profile.leaderboardEligible ? profile.bestStreak : '—'} />
            <Stat icon="check-circle" label="Correct Answers" value={profile.correctAnswers ?? '—'} />
            <Stat icon="gps-fixed" label="Quiz Accuracy" value={profile.quizAccuracy == null ? '—' : profile.quizAccuracy + '%'} />
          </View>
        </View>
        <RankArmoury key={result.userId} level={progress.level} />
      </> : null}
    </ScrollView>
    <RunDiscoveriesModal visible={discoveryOpen && Boolean(discoveryImage)} reduceMotion={reduceMotion} selectedImage={discoveryImage ? { imageSource: discoveryImage, name: [profile?.firstDiscoveryName, profile?.firstDiscoveryCoatName].filter(Boolean).join(' · ') } : null} imageBackLabel="Back to trainer profile" onClose={() => setDiscoveryOpen(false)} />
    <Modal visible={photoOpen && Boolean(profile?.photoURL)} transparent animationType="fade" onRequestClose={() => setPhotoOpen(false)}>
      <View style={[styles.photoOverlay, { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]} accessibilityViewIsModal onAccessibilityEscape={() => setPhotoOpen(false)}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close enlarged profile picture" onPress={() => setPhotoOpen(false)} />
        <View style={{ width: photoSize, gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close enlarged profile picture" onPress={() => setPhotoOpen(false)} style={styles.photoClose}><MaterialIcons name="close" size={26} color={DoggyDexTheme.colors.text} /></Pressable>
          {profile?.photoURL ? <Image source={{ uri: profile.photoURL }} style={[styles.enlargedPhoto, { width: photoSize, height: photoSize }]} contentFit="contain" accessible accessibilityLabel={`${profile.username}'s profile picture`} /> : null}
        </View>
      </View>
    </Modal>
  </ThemedView>;
}

function Stat({ icon, label, value }) {
  return <View style={styles.stat}><MaterialIcons name={icon} size={24} color={DoggyDexTheme.colors.primary} /><ThemedText style={styles.statValue}>{value.toLocaleString()}</ThemedText><ThemedText style={styles.statLabel}>{label}</ThemedText></View>;
}

const styles = StyleSheet.create({
  styleHint: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  levelHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  levelNumber: { fontSize: 42, lineHeight: 48, fontWeight: '900', color: DoggyDexTheme.colors.text },
  levelCopy: { flexShrink: 1, alignItems: 'flex-end' },
  xpCaption: { fontSize: 12, lineHeight: 18, color: DoggyDexTheme.colors.textSecondary },
  rankPanel: { paddingHorizontal: 12, paddingVertical: 10, gap: 8, borderRadius: 16, backgroundColor: DoggyDexTheme.colors.surface },
  rankTrack: { height: 7, borderRadius: 4, overflow: 'hidden', backgroundColor: '#E8DDCF' },
  rankFill: { height: '100%', backgroundColor: '#A57B35', borderRadius: 4 },
  rankCaption: { fontSize: 12, lineHeight: 18, textAlign: 'center', color: DoggyDexTheme.colors.textSecondary },
  stylePanel: { padding: 12, borderWidth: 1, borderRadius: 16 },
  screen: { flex: 1, backgroundColor: 'transparent' },
  content: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 16, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: '#FFF6E8' },
  pageTitle: { flex: 1, fontSize: 28, lineHeight: 34, fontWeight: '900', color: '#FFFFFF' },
  card: { paddingHorizontal: 16, paddingVertical: 14, gap: 8, borderRadius: 22, backgroundColor: '#FFF6E8', borderWidth: 1, borderColor: '#E8DDCF', ...DoggyDexTheme.shadow },
  identity: { paddingVertical: 14, gap: 8 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  identityCopy: { flex: 1, minWidth: 0, justifyContent: 'center', alignItems: 'flex-start', gap: 5 },
  avatar: { width: 104, height: 104, flexShrink: 0, borderRadius: 52, borderWidth: 3, borderColor: DoggyDexTheme.colors.primary },
  photoOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.8)' },
  photoClose: { alignSelf: 'flex-end', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF6E8' },
  enlargedPhoto: { borderRadius: 22, backgroundColor: '#FFF6E8', borderWidth: 2, borderColor: DoggyDexTheme.colors.gold },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#6B4F36' },
  initial: { fontSize: 38, lineHeight: 44, fontWeight: '900', color: '#FFFFFF' },
  username: { maxWidth: '100%', flexShrink: 1, fontSize: 24, lineHeight: 30, fontWeight: '900', textAlign: 'left', color: DoggyDexTheme.colors.text },
  rankBadge: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, maxWidth: '100%', paddingHorizontal: 14, paddingVertical: 2, borderRadius: 16, backgroundColor: '#FFE9C4', borderWidth: 1, borderColor: '#E7CDA8' },
  rankText: { flexShrink: 1, textAlign: 'center', fontSize: 14, lineHeight: 20, fontWeight: '800', color: DoggyDexTheme.colors.text },
  sectionTitle: { fontSize: 12, lineHeight: 18, letterSpacing: 1, fontWeight: '900', color: DoggyDexTheme.colors.primary },
  body: { fontSize: 14, lineHeight: 21, color: DoggyDexTheme.colors.textSecondary },
  joinedDate: { maxWidth: '100%', fontSize: 12, lineHeight: 18, textAlign: 'left', color: DoggyDexTheme.colors.textSecondary },
  progressCard: { paddingVertical: 13, gap: 8, borderColor: '#E7CDA8', borderTopWidth: 3 },
  rankEndpoints: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rankEndpoint: { flex: 1, alignItems: 'center', gap: 3 },
  endpointLevel: { fontSize: 16, lineHeight: 22, fontWeight: '800', color: DoggyDexTheme.colors.text },
  endpointName: { fontSize: 13, lineHeight: 18, fontWeight: '800', textAlign: 'center', color: DoggyDexTheme.colors.text },
  firstDogPortrait: { width: 74, height: 74, borderRadius: 16, backgroundColor: '#FFE9C4', alignItems: 'center', justifyContent: 'center' },
  firstDogImage: { width: 74, height: 74, borderRadius: 16 },
  firstDogStamp: { position: 'absolute', right: -3, bottom: -3, width: 23, height: 23, borderRadius: 12, backgroundColor: '#FFF6E8', borderWidth: 1, borderColor: DoggyDexTheme.colors.gold, alignItems: 'center', justifyContent: 'center' },
  track: { height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: '#E8DDCF' },
  fill: { height: '100%', borderRadius: 5, backgroundColor: DoggyDexTheme.colors.primary },
  journeyLabel: { fontSize: 10, lineHeight: 15, fontWeight: '800', letterSpacing: 0.6, color: DoggyDexTheme.colors.textSecondary },
  journeyCard: { gap: 8 },
  journeyStyleIcon: { width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  journeyDivider: { height: 1, backgroundColor: '#E8DDCF' },
  styleDescription: { fontSize: 12, lineHeight: 17, color: DoggyDexTheme.colors.textSecondary },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  detailCopy: { flex: 1, gap: 2 },
  detailName: { fontSize: 18, lineHeight: 25, fontWeight: '800', color: DoggyDexTheme.colors.text },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statsCard: { paddingBottom: 12 },
  stat: { flexGrow: 1, flexBasis: '45%', alignItems: 'flex-start', gap: 3, padding: 11, borderRadius: 14, backgroundColor: '#FFFDF7' },
  statValue: { fontSize: 24, lineHeight: 30, fontWeight: '900', color: DoggyDexTheme.colors.text },
  statLabel: { fontSize: 13, lineHeight: 19, textAlign: 'center', color: DoggyDexTheme.colors.textSecondary },
  action: { minHeight: 48, borderRadius: 12, backgroundColor: DoggyDexTheme.colors.primary, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontWeight: '800', color: '#FFFFFF' },
});
