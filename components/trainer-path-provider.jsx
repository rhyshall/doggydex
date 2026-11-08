import { prepareQuizCatalog } from '@/lib/catalog-snapshots';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from 'react-native';
import { usePathname } from 'expo-router';
import { useTrainerProfile } from '@/hooks/use-trainer-profile';
import { useQuizSync } from '@/hooks/use-quiz-sync';
import { advanceTrainerPath, loadTrainerPathCatalog, loadTrainerPathConfiguration } from '@/lib/trainer-path-store';
import { config, eligibleTier, levelForXP } from '@/lib/trainer-path-rules';
import { ThemedText } from './themed-text';
import { MysteryFriends } from './mystery-friends';
import { LeaderboardUnlockCelebration } from './leaderboard-unlock-celebration';
import { TrainerPathGraduation } from './trainer-path-graduation';
import { LegendaryDiscoveryCelebration } from './legendary-discovery-celebration';
import { createLegendaryCelebrationQueue } from '@/lib/legendary-celebration-queue';
import { getLocalImgAsset } from '@/lib/local-image-assets';
import { TrainerTierUnlockCard } from './trainer-tier-unlock-card';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DoggyDexTheme } from '@/constants/theme';
import bundledCatalog from '@/data/dog-breeds.json';
import { SplashTransition } from './splash-transition';

const Context = createContext({ blocked: false, flush: async () => true, celebrateLegendary: async () => true });
export const useTrainerPathFlow = () => useContext(Context);
export function TrainerPathProvider({ children }) {
  const insets = useSafeAreaInsets();
  const [quizPresentation, setQuizPresentation] = useState(false);
  const [configurationReady, setConfigurationReady] = useState(false);
  const [configurationError, setConfigurationError] = useState(null);
  const [configurationAttempt, setConfigurationAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    loadTrainerPathConfiguration().then(() => { if (active) { setConfigurationReady(true); void prepareQuizCatalog().catch(() => {}); } })
      .catch(e => { if (active) setConfigurationError(e.message); });
    return () => { active = false; };
  }, [configurationAttempt]);
  const account = useTrainerProfile(), pathname = usePathname();
  const quizSync = useQuizSync(account.user?.uid);
  const answersPending = Boolean(account.user && (!quizSync.ready || quizSync.pending.length
    || pathname !== '/quiz' && quizSync.receipts.some(item => !item.presented || item.reward.legendaryBreedIds?.length && !item.legendaryPresented)));
  const [legendaryEvents, setLegendaryEvents] = useState([]);
  const legendaryQueue = useRef(null), currentUid = useRef(null);
  currentUid.current = account.user?.uid;
  if (!legendaryQueue.current) legendaryQueue.current = createLegendaryCelebrationQueue(setLegendaryEvents);
  useEffect(() => {
    legendaryQueue.current.reset(account.user?.uid);
    return () => legendaryQueue.current.reset(null);
  }, [account.user?.uid]);
  const celebrateLegendary = useCallback((ids, uid) => {
    if (!uid || currentUid.current !== uid) return Promise.resolve(false);
    return legendaryQueue.current.enqueue(uid, ids, config.legendaryTier.slots);
  }, []);
  const legendaryEvent = legendaryEvents.find(event => event.uid === account.user?.uid);
  const legendaryBreed = legendaryEvent && config.breeds[legendaryEvent.id];
  const legendaryPhoto = legendaryEvent && bundledCatalog.breeds.find(b => b.breed_id === legendaryEvent.id)?.coats.find(c => c.coat_id === legendaryBreed.defaultCoatId);
  const [catalog, setCatalog] = useState(null), [saved, setSaved] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [localWildcard, setLocalWildcard] = useState(null);
  const lock = useRef(false), waiters = useRef([]), latest = useRef(null);
  const reconciledUser = useRef(null);
  const confirmedProfile = useRef(null);
  const failedAction = useRef(null);
  const profile = account.user?.uid && saved?.profile && saved.uid === account.user.uid && saved.profile.trainerPathState?.revision > (account.profile?.trainerPathState?.revision || 0) ? saved.profile : account.profile;
  latest.current = profile;
  const state = profile?.trainerPathState;
  const pending = useMemo(() => state?.pending?.phase === 'graduation' && state.pending.tier && state.pending.id !== 'graduation' ? { ...state.pending, phase: 'tier' } : state?.pending, [state?.pending]);
  const enabled = configurationReady && state?.stage === 'complete' && !['/first-discovery','/login','/signup','/verify-email','/username-setup','/endgame'].includes(pathname);
  const hasMore = enabled && (state.progressionRevision !== config.progressionRevision || config.paths[profile.selectedTrainerPath]?.tiers.some(t => t.number > 1 && t.number <= eligibleTier(levelForXP(profile.totalXP)) && !state.processedTiers.includes(t.number)));
  const act = useCallback(async (type, extra = {}, retry = false) => {
    if (lock.current || !account.user) return;
    if (failedAction.current && !retry) return;
    const uid = account.user.uid;
    const action = retry && failedAction.current?.uid === uid ? failedAction.current.action : { type, revision: latest.current?.trainerPathState?.revision, ...extra };
    lock.current = true; setBusy(true); setError(null);
    if (action.type === 'wildcard-pick') {
      const offer = latest.current?.trainerPathState?.pending;
      const breedId = offer?.breedIds?.[action.slot];
      if (breedId) setLocalWildcard({ uid, offerId: offer.id, breedId });
    }
    try {
      const result = await advanceTrainerPath(uid, action, ids => { celebrateLegendary(ids, uid); });
      if (currentUid.current !== uid) return;
      failedAction.current = null;
      confirmedProfile.current = { uid, profile: result };
      latest.current = result; setSaved({ uid, profile: result });
    } catch (e) {
      if (currentUid.current === uid) {
        failedAction.current = { uid, action };
        setError(e.message || 'Could not save. Please retry.');
      }
    }
    finally { lock.current = false; setBusy(false); }
  }, [account.user, celebrateLegendary]);
  useEffect(() => { failedAction.current = null; setError(null); }, [account.user?.uid]);
  useEffect(() => {
    if (!account.user) { reconciledUser.current = null; return; }
    if (!answersPending && (pathname !== '/quiz' || waiters.current.length) && enabled && (hasMore || reconciledUser.current !== account.user.uid) && !pending && !busy && !error && !legendaryEvent) {
      reconciledUser.current = account.user.uid;
      act('sync');
    }
  }, [answersPending, account.user, pathname, enabled, hasMore, pending, busy, error, act, legendaryEvent]);
  useEffect(() => {
    if (!['wildcard', 'wildcard-reveal'].includes(pending?.phase) || catalog) return;
    let active = true;
    loadTrainerPathCatalog().then(c => { if (active) setCatalog(c); }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [pending, catalog, attempt]);
  useEffect(() => {
    if (enabled && !pending && !hasMore && !busy && !error && !legendaryEvent) {
      waiters.current.splice(0).forEach(resolve => resolve(true));
      setQuizPresentation(false);
    }
  }, [enabled, pending, hasMore, busy, error, legendaryEvent]);
  useEffect(() => {
    setQuizPresentation(false);
    const queue = waiters.current;
    return () => { queue.splice(0).forEach(resolve => resolve(false)); };
  }, [account.user?.uid, pathname]);
  const flush = useCallback(async () => {
    if (latest.current?.trainerPathState?.stage !== 'complete') return true;
    // Explicit refresh closes the gap between a quiz callable returning and its
    // profile snapshot arriving. A later tier is never processed twice.
    const promise = new Promise(resolve => waiters.current.push(resolve));
    setQuizPresentation(true);
    reconciledUser.current = account.user?.uid;
    await act('sync');
    return promise;
  }, [act, account.user?.uid]);
  const getProfile = useCallback(uid => currentUid.current === uid && confirmedProfile.current?.uid === uid ? confirmedProfile.current.profile : null, []);
  const blocked = Boolean(legendaryEvent || enabled && (pathname !== '/quiz' || quizPresentation) && (pending || (pathname !== '/quiz' && (hasMore || busy)) || error));
  const pendingRevealId = localWildcard && localWildcard.uid === account.user?.uid && localWildcard.offerId === pending?.id
    ? localWildcard.breedId : null;
  // Synchronizing progression can block play without having anything to present.
  // Mount only meaningful content, and unmount the entire modal when it clears:
  // iOS retains a Modal's children during dismissal after visible becomes false.
  // Rendering the !pending spinner there flashes a small cream card at the top.
  const showRewardModal = blocked && Boolean(legendaryEvent || error || (pending && (!['wildcard', 'wildcard-reveal'].includes(pending.phase) || catalog)));
  const contextValue = useMemo(() => ({ blocked, presenting: showRewardModal, flush, celebrateLegendary, getProfile }), [blocked, showRewardModal, flush, celebrateLegendary, getProfile]);
  if (!configurationReady && !configurationError) return <SplashTransition message="Preparing your trainer journey…" />;
  if (!configurationReady) return <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
    {configurationError ? <><ThemedText>Could not load trainer paths. Please retry.</ThemedText><Pressable accessibilityRole="button" onPress={() => { setConfigurationError(null); setConfigurationAttempt(n => n + 1); }}><ThemedText>Retry</ThemedText></Pressable></> : <ActivityIndicator />}
  </View>;
  return <Context.Provider value={contextValue}>{children}
    {showRewardModal ? <Modal visible transparent={!legendaryEvent} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => {}}>
      {legendaryEvent ? <LegendaryDiscoveryCelebration key={`${legendaryEvent.uid}-${legendaryEvent.id}`} breed={legendaryBreed} trainerClass={legendaryBreed.class} imageSource={getLocalImgAsset(legendaryPhoto?.img_filename)} onContinue={() => legendaryQueue.current.complete(legendaryEvent.uid, legendaryEvent.id)} /> : <View accessibilityViewIsModal style={{ flex: 1, justifyContent: 'center', backgroundColor: '#0008', paddingHorizontal: 20, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }}>
        <View style={{ flexShrink: 1, width: '100%', maxWidth: 460, alignSelf: 'center', backgroundColor: '#FFF9EF', borderRadius: 24, overflow: 'hidden' }}>
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ padding: 22, gap: 16 }}>
          {error ? <><ThemedText accessibilityLiveRegion="polite">{error}</ThemedText><Pressable accessibilityRole="button" disabled={busy} onPress={() => { if (failedAction.current) { act(null, {}, true); return; } setError(null); setCatalog(null); setAttempt(n => n + 1); if (!pending) act('sync'); else if (pending.phase === 'wildcard') act('refresh-wildcard'); }}><ThemedText>Retry</ThemedText></Pressable></> : null}
          {pending?.phase === 'leaderboard' ? <LeaderboardUnlockCelebration key={pending.id} busy={busy} onContinue={() => act('ack-leaderboard')} /> : pending?.phase === 'graduation' ? <TrainerPathGraduation trainerClass={pending.trainerClass || profile.selectedTrainerPath} busy={busy} onContinue={() => act('ack-graduation')} /> : !pending || (['wildcard', 'wildcard-reveal'].includes(pending.phase) && !catalog) ? null : <>
            {pending.phase === 'tier' ? <TrainerTierUnlockCard key={pending.id} pending={pending} trainerClass={profile.selectedTrainerPath} /> : <ThemedText accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34, fontWeight: '800', textAlign: 'center' }}>Choose your Wildcard</ThemedText>}
            {['wildcard', 'wildcard-reveal'].includes(pending.phase) ? <><ThemedText>Pick a mystery card to discover a new dog!</ThemedText><MysteryFriends wildcard allChoices key={pending.id} ids={pending.breedIds} catalog={catalog}
              pendingRevealId={pendingRevealId}
              selectedIds={pending.selectedBreedId ? [pending.selectedBreedId] : []} revealId={pending.phase === 'wildcard-reveal' ? pending.selectedBreedId : null}
              trainerClass={profile.selectedTrainerPath} busy={busy} error={error} onChoose={slot => act('wildcard-pick', { slot })} onContinue={() => act('ack-wildcard')} /></> : null}
            {!['tier', 'wildcard', 'wildcard-reveal'].includes(pending.phase) ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => act(({ tier: 'ack-tier', 'wildcard-reveal': 'ack-wildcard', leaderboard: 'ack-leaderboard' })[pending.phase])} style={{ padding: 16, backgroundColor: DoggyDexTheme.colors.primary, borderRadius: 16 }}><ThemedText style={{ color: 'white', textAlign: 'center' }}>{busy ? 'Saving…' : 'Continue'}</ThemedText></Pressable> : null}
          </>}
        </ScrollView>
        {pending?.phase === 'tier' ? <View style={{ padding: 16, borderTopWidth: 1, borderTopColor: DoggyDexTheme.colors.border }}>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy || Boolean(error) }} disabled={busy || Boolean(error)} onPress={() => act('ack-tier')} style={{ minHeight: 50, justifyContent: 'center', backgroundColor: DoggyDexTheme.colors.primary, borderRadius: 16, opacity: busy || error ? 0.5 : 1 }}><ThemedText style={{ color: 'white', textAlign: 'center', fontWeight: '800' }}>{busy ? 'Saving?' : 'Continue'}</ThemedText></Pressable>
        </View> : null}
        </View>
      </View>}
    </Modal> : null}
  </Context.Provider>;
}
