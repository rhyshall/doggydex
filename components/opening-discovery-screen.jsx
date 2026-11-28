import { TRAINER_CLASS_PRESENTATION } from '@/lib/trainer-class-presentation';
import { OnboardingClassCards } from './onboarding-class-cards';
import { DoggyDexTheme } from '@/constants/theme';
import { config as pathConfig, starterPath } from '@/lib/trainer-path-rules';
import { advanceTrainerPath, loadTrainerPathCatalog } from '@/lib/trainer-path-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { auth } from '@/lib/firebase-services';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText } from './themed-text';
import { FirstDiscoveryCelebration } from './first-discovery-celebration';
import { DiscoveryCards } from './discovery-cards';
import { CelebrationConfetti } from './celebration-confetti';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { getDiscoveryPacing, useWildDiscoveryReveal } from '@/hooks/use-wild-discovery-reveal';
import { advanceOpeningDiscovery } from '@/lib/opening-discovery-store';
import { loadFirstDiscoveryCatalog } from '@/lib/first-discovery-store';
import { STARTER_POOL, OPENING_ROUNDS, getDiscoveryRarity, getStarterCategory } from '@/lib/opening-discovery-rules';
import baseTiers from '@/data/opening-breed-tiers.json';
import { getLocalImgAsset } from '@/lib/local-image-assets';
import { startLobbyMusic, playTouchSound } from '@/lib/audio-manager';

const CATEGORIES = {
  companion: { name: 'Companion', icon: 'favorite', ability: 'Make a Friend', description: 'Sociable · Keep one extra friend.' },
  sleuth: { name: 'Sleuth', icon: 'psychology', ability: 'Sniff Out a Clue', description: 'Curious · Spot rarity clues in the wild.' },
  adventurer: { name: 'Adventurer', icon: 'explore', ability: 'Off the Beaten Path', description: 'Bold · Explore Tier 7+ on an Expedition.' },
};

// Local selection accents preserve established class presentation elsewhere.
const SELECTION_STYLES = {
  companion: { accent: TRAINER_CLASS_PRESENTATION.companion.accent, tint: '#FAEEE8', subtitle: 'Loyal & Loving' },
  sleuth: { accent: '#507A94', tint: '#EDF3F7', subtitle: 'Clever & Curious' },
  adventurer: { accent: '#587C60', tint: '#EBF3E7', subtitle: 'Bold & Spirited' },
};

function SelectionEntrance({ children, style, reduced, selected, delay = 0 }) {
  const progress = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced !== false) { progress.setValue(1); return undefined; }
    progress.setValue(0);
    const animation = Animated.timing(progress, { toValue: 1, duration: 180, delay, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [progress, reduced, selected, delay]);
  return <Animated.View style={[style, {
    opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [.8, 1] }),
    transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [.985, 1] }) }],
  }]}>{children}</Animated.View>;
}

// Keep the persisted interlude for compatibility, but don't require a tutorial tap.
async function enterWildCards(uid, profile, catalog) {
  const setup = profile.firstDiscoverySetup;
  if (setup?.stage !== 'wild-intro') return profile;
  return advanceOpeningDiscovery(uid, catalog, { type: 'continue', stage: setup.stage, round: setup.round });
}

export function OpeningDiscoveryScreen({ user, profile: incomingProfile }) {
  const modern = incomingProfile.onboarding?.firstDiscoveryVersion === 3;
  const liveProfile = modern ? { ...incomingProfile, firstDiscoverySetup: incomingProfile.trainerPathState } : incomingProfile;
  const starterPool = modern ? Object.fromEntries(Object.entries(pathConfig.paths).map(([key, p]) => [key, p.starters])) : STARTER_POOL;
  const categoryFor = modern ? starterPath : getStarterCategory;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { fontScale } = useWindowDimensions();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const initialPathState = useRef(incomingProfile.trainerPathState);
  const [catalog, setCatalog] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [pendingAction, setPendingAction] = useState(null);
  const [openingPickCounts, setOpeningPickCounts] = useState({});
  const [pendingStarterId, setPendingStarterId] = useState(null);
  const busy = pendingAction !== null;
  const confirming = pendingAction === 'confirm';
  const [confirmedProfile, setConfirmedProfile] = useState(null);
  // Show committed picks and round completion without waiting for the listener.
  // A newer live revision always wins over a previous action's response.
  const profile = confirmedProfile?.uid === user.uid && (modern
    ? confirmedProfile.profile.trainerPathState?.revision > (liveProfile.trainerPathState?.revision ?? -1)
    : liveProfile.firstDiscoverySetup?.stage === 'choose')
    ? confirmedProfile.profile : liveProfile;
  const [preparedImage, setPreparedImage] = useState(null);
  const imageRequest = useRef(null);
  const [chosenCategory, setChosenCategory] = useState(null);
  const inFlight = useRef(false);
  const persistedSetup = profile.firstDiscoverySetup;
  const previousSetup = useRef(persistedSetup);
  if (persistedSetup?.stage !== 'wild-intro') previousSetup.current = persistedSetup;
  // Keep the completed collection visible while the next offer is saved.
  const setup = persistedSetup?.stage === 'wild-intro' ? previousSetup.current : persistedSetup;
  const selectedStarterId = pendingStarterId || setup?.selectedBreedId;
  const activeCategory = chosenCategory || categoryFor(selectedStarterId);
  const category = CATEGORIES[profile.starterCategory];
  const stage = setup?.stage;
  useEffect(() => { if (stage) void startLobbyMusic(); }, [stage]);
  const onOpeningSelectionCount = useCallback(count => {
    setOpeningPickCounts(previous => previous[setup?.phase] === count ? previous : { ...previous, [setup?.phase]: count });
  }, [setup?.phase]);
  const picksRemaining = Math.max(0, (setup?.choiceTarget || 0) - (modern && openingPickCounts[setup?.phase] !== undefined ? openingPickCounts[setup?.phase] : (setup?.selections || []).filter(s => s.phase === setup?.phase).length));
  const preloadFirstDog = useCallback((breedId) => {
    const filename = catalog?.[breedId]?.coats[0]?.filename;
    if (!filename || imageRequest.current === breedId) return;
    imageRequest.current = breedId;
    // Decode into memory while the player considers their choice. This is
    // best-effort and must never block a save or the subsequent reveal.
    Image.loadAsync(getLocalImgAsset(filename)).then(image => {
      if (mounted.current && imageRequest.current === breedId) setPreparedImage({ breedId, image });
    }).catch(() => { if (imageRequest.current === breedId) imageRequest.current = null; });
  }, [catalog]);
  useEffect(() => {
    if (stage === 'choose' && setup.selectedBreedId) preloadFirstDog(setup.selectedBreedId);
  }, [stage, setup?.selectedBreedId, preloadFirstDog]);
  useEffect(() => {
    let active = true;
    setError(null);
    const load = async () => {
      if (modern) {
        // Account preparation does not depend on the public image catalog.
        const [loaded, prepared] = await Promise.all([
          loadTrainerPathCatalog(),
          initialPathState.current ? Promise.resolve(null) : advanceTrainerPath(user.uid, { type: 'prepare' }),
        ]);
        if (!active) return;
        if (prepared?.trainerPathState) {
          initialPathState.current = prepared.trainerPathState;
          setConfirmedProfile({ uid: user.uid, profile: { ...prepared, firstDiscoverySetup: prepared.trainerPathState } });
        }
        setCatalog(Object.fromEntries(Object.values(loaded).map(breed => [breed.id, { ...breed, tier: baseTiers.breeds[breed.id] ?? null }])));
      } else {
        const loaded = await loadFirstDiscoveryCatalog();
        const next = Object.fromEntries(Object.values(loaded).map(breed => [breed.id, { ...breed, tier: baseTiers.breeds[breed.id] ?? null }]));
        const prepared = await advanceOpeningDiscovery(user.uid, next);
        await enterWildCards(user.uid, prepared, next);
        if (active) setCatalog(next);
      }
    };
    load().catch(cause => { if (active) setError(cause.message || 'Could not load your discoveries.'); });
    return () => { active = false; };
  }, [user.uid, attempt, modern]);
  async function act(type, extra = {}) {
    if (inFlight.current || !setup || auth.currentUser?.uid !== user?.uid) return;
    inFlight.current = true;
    if (type === 'select') setPendingStarterId(extra.breedId);
    setPendingAction(type); setError(null); playTouchSound();
    try {
      const saved = modern ? await advanceTrainerPath(user.uid, { type, revision: setup.revision, ...extra }) : await advanceOpeningDiscovery(user.uid, catalog, { type, stage, round: setup.round, ...extra });
      const next = modern ? { ...saved, firstDiscoverySetup: saved.trainerPathState } : await enterWildCards(user.uid, saved, catalog);
      if (!mounted.current || auth.currentUser?.uid !== user.uid) return;
      if (modern || type === 'select' || type === 'confirm' && next.firstDiscoverySetup?.stage === 'first-reveal') {
        setConfirmedProfile({ uid: user.uid, profile: next });
      }
      if (next.firstDiscoverySetup?.stage === 'complete') router.replace(modern ? '/' : '/doggydex');
    } catch (cause) { if (mounted.current) setError(cause.message || 'Your choice could not be saved. Please try again.'); }
    finally { inFlight.current = false; if (mounted.current) { setPendingAction(null); setPendingStarterId(null); } }
  }
  const button = (label, type = 'continue', accent = false) => <Pressable accessibilityRole="button" disabled={busy} onPress={() => act(type)} style={({ pressed }) => [styles.button, accent && { backgroundColor: DoggyDexTheme.colors.primary }, accent && pressed && !busy && styles.confirmPressed, busy && styles.disabled]}><ThemedText style={styles.buttonText}>{busy ? 'Saving…' : label}</ThemedText></Pressable>;
  const last = setup?.selections?.[setup.selections.length - 1];
  const offer = setup?.offer;
  const offerBreeds = offer?.breedIds.map(id => catalog?.[id]);
  const unavailable = catalog && setup && [...(setup.choices || []).map(choice => choice.breedId), ...(offer?.breedIds || []), ...(setup.selections || []).map(item => item.breedId)].some(id => !catalog[id]);
  const wild = setup?.round >= 6;
  const revealing = stage === 'reveal' || stage === 'companion-reveal';
  const picking = stage === 'pick' || stage === 'companion-pick';
  const companion = stage === 'companion-pick' || stage === 'companion-reveal';
  const revealKey = revealing && catalog && !unavailable
    ? `${user.uid}-${setup.round}-${setup.selectedSlot}-${setup.bonusSlot ?? ''}` : null;
  const pacing = getDiscoveryPacing(setup?.round, reduced === true);
  const { revealAll, showReward } = useWildDiscoveryReveal(revealKey, pacing);
  const selectedSlots = stage === 'pick' ? [] : stage === 'companion-reveal'
    ? [setup.selectedSlot, setup.bonusSlot] : [setup?.selectedSlot];
  return <ScrollView contentContainerStyle={[styles.page, (picking || revealing) && (modern ? styles.mysteryPage : styles.collectionPage), { paddingTop: insets.top + (modern && (picking || revealing) ? 10 : 22), paddingBottom: insets.bottom + (modern && (picking || revealing) ? 10 : 24) }]}>
    <View style={[styles.panel, (stage === 'choose' || modern && (picking || revealing)) && styles.choosePanel, modern && (picking || revealing) && styles.mysteryPanel]}>
      {stage === 'choose' ? <View style={styles.brand}><MaterialIcons name="pets" size={18} color={stage === 'choose' ? DoggyDexTheme.colors.primary : '#9D683C'} /><ThemedText style={[styles.eyebrow, stage === 'choose' && styles.firstChapter]}>YOUR JOURNEY BEGINS</ThemedText></View> : null}
      {error || unavailable ? <View accessibilityLiveRegion="polite" style={styles.error}><ThemedText style={styles.body}>{error || 'A saved breed is unavailable. Please retry when the catalog is restored.'}</ThemedText><Pressable accessibilityRole="button" disabled={busy} onPress={() => setAttempt(value => value + 1)}><ThemedText style={styles.retry}>Retry</ThemedText></Pressable></View> : null}
      {!catalog || !setup ? <ActivityIndicator color="#C37D48" /> : unavailable ? null : <>
        {stage === 'choose' ? <>
          <View style={styles.introduction}>
            <ThemedText accessibilityRole="header" style={styles.title}>Choose Your Trainer Style</ThemedText>
            <ThemedText style={styles.body}>What kind of dog trainer will you be?</ThemedText>
          </View>
          <View accessibilityRole="tablist" style={styles.categoryTabs}>{Object.entries(CATEGORIES).map(([key, item]) => {
            const palette = SELECTION_STYLES[key];
            const selected = activeCategory === key;
            return <Pressable key={key} accessibilityRole="tab" accessibilityLabel={item.name + ', ' + palette.subtitle} accessibilityState={{ selected, disabled: busy }} disabled={busy}
              onPress={() => { playTouchSound(); setChosenCategory(key); }}
              style={[styles.categoryTab, selected && { borderColor: palette.accent, backgroundColor: palette.tint }]}>
              <MaterialIcons name={item.icon} size={25} color={selected ? palette.accent : '#846D5C'} />
              <ThemedText style={styles.categoryLabel}>{item.name}</ThemedText>
              <ThemedText style={styles.categorySubtitle}>{palette.subtitle}</ThemedText>
            </Pressable>;
          })}</View>
          <ThemedText style={styles.fine}>Your style shapes the dogs you&apos;ll discover first.</ThemedText>
          {Object.entries(starterPool).filter(([key]) => key === activeCategory).map(([key, ids]) => {
            const palette = SELECTION_STYLES[key];
            return <SelectionEntrance key={key} reduced={reduced} style={styles.category}>
              <View style={styles.grid}>{ids.map(id => {
                const selected = selectedStarterId === id;
                return <SelectionEntrance key={id} reduced={reduced} selected={selected} style={styles.starterSlot}>
                  <Pressable accessibilityRole="button" accessibilityLabel={catalog[id].name} aria-selected={selected} accessibilityState={{ selected, disabled: busy }} disabled={busy}
                    onPress={() => { preloadFirstDog(id); if (selectedStarterId !== id) act('select', { breedId: id }); }}
                    style={[styles.starter, selected && { borderColor: palette.accent, backgroundColor: palette.tint }]}>
                    <View style={styles.badgeRow}>
                      {selected ? <View style={[styles.checkBadge, { backgroundColor: palette.accent }]}><MaterialIcons name="check" size={15} color="#FFFFFF" accessible={false} /></View> : null}
                    </View>
                    <Image source={getLocalImgAsset(catalog[id].coats[0].filename)} style={styles.starterImage} contentFit="cover" />
                    <ThemedText android_hyphenationFrequency="normal" textBreakStrategy="highQuality" style={[styles.breedName, { minHeight: 40 * fontScale }]}>{catalog[id].name}</ThemedText>
                  </Pressable>
                </SelectionEntrance>;
              })}</View>
              {ids.includes(selectedStarterId) && pendingAction !== 'select' ? <View style={styles.confirmation}>
                <Pressable accessibilityRole="button" aria-busy={confirming} accessibilityState={{ disabled: busy, busy: confirming }} disabled={busy} onPress={() => act('confirm', { breedId: setup.selectedBreedId })} style={({ pressed }) => [styles.button, styles.confirmButton, pressed && !busy && styles.confirmPressed]}>
                  {confirming ? <ActivityIndicator size="small" color="#FFFFFF" accessible={false} /> : null}
                  <ThemedText accessibilityLiveRegion="polite" style={[styles.buttonText, styles.confirmText]}>{confirming ? 'Preparing your First Discovery…' : 'Begin Your Journey →'}</ThemedText>
                </Pressable>
                <ThemedText style={styles.fine}>{catalog[selectedStarterId].name} · {CATEGORIES[key].name}</ThemedText>
              </View> : null}
            </SelectionEntrance>;
          })}
        </> : null}
        {stage === 'first-reveal' ? <>
          <FirstDiscoveryCelebration breed={catalog[profile.firstDiscovery.breedId]} coatId={profile.firstDiscovery.coatId} imageSource={preparedImage?.breedId === profile.firstDiscovery.breedId ? preparedImage.image : undefined} trainerStyle={category} first firstDog />
          <ThemedText style={styles.body}>{catalog[profile.firstDiscovery.breedId].name} will always be your First Discovery.</ThemedText>
          {button('Build My Collection', 'continue', true)}
        </> : null}
        {stage === 'wild-intro' ? <>
          {!error ? <><ActivityIndicator color="#C37D48" /><ThemedText style={styles.body}>Into the wild…</ThemedText></> : null}
        </> : null}
        {!modern && (picking || revealing) ? <>
          <View style={styles.progress}>{OPENING_ROUNDS.map((_, index) => <View key={index} style={[styles.dot, index <= setup.round && styles.dotActive]} />)}</View>
          <ThemedText style={styles.eyebrow}>{setup.round + 1} / {OPENING_ROUNDS.length}{wild ? ' · WILD · ANY TIER' : ''}</ThemedText>
          <ThemedText accessibilityRole="header" style={styles.title}>{offer.expedition ? 'Off the Beaten Path' : setup.round === 0 ? 'Choose a mystery friend' : 'Build your collection'}</ThemedText>
          {companion && picking ? <ThemedText style={styles.body}>Companion bonus · Keep one more friend.</ThemedText> : offer.expedition ? <ThemedText style={styles.ability}>ADVENTURER EXPEDITION · TIER 7+</ThemedText> : null}
          <DiscoveryCards key={setup.round} flipDuration={pacing.flipDuration} spotlight={revealing && showReward} breeds={offerBreeds} selectedSlots={selectedSlots} revealedSlots={revealAll ? [0, 1, 2] : selectedSlots}
            clueSlot={offer.clueSlot} clueRarity={offer.clueSlot === null ? null : getDiscoveryRarity(offerBreeds[offer.clueSlot].tier)} disabled={busy || !picking} onChoose={slot => act('pick', { slot })} />
          {revealing && showReward ? <>
            <FirstDiscoveryCelebration key={`${setup.round}-${last.breedId}`} breed={catalog[last.breedId]} coatId={last.coatId} rarity={last.rarity} quick expedition={offer.expedition} />
            <ThemedText style={styles.body}>Added to your DoggyDex · Ready for quizzes</ThemedText>
            {button(setup.round === 8 ? 'Meet Your Team' : setup.round === 2 && profile.starterCategory === 'companion' && !setup.bonusUsed ? 'Make a Friend' : 'Continue', 'continue', true)}
          </> : busy ? <ThemedText style={styles.body}>Saving your discovery…</ThemedText> : setup.round === 0 ? <ThemedText style={styles.body}>{revealing ? 'Only your chosen friend joins your DoggyDex.' : 'Choose a mystery card. Keep one friend, then peek at the others.'}</ThemedText> : null}
        </> : null}
        {modern && (picking || revealing) ? <>
          <View style={styles.introduction}>
            <ThemedText style={[styles.eyebrow, styles.roundHeader]}>{setup.phase === 'tier1' ? 'ROUND 1 OF 2 · STARTER DISCOVERY' : 'ROUND 2 OF 2 · BONUS DISCOVERY'}</ThemedText>
            <ThemedText accessibilityRole="header" style={[styles.title, styles.mysteryTitle]}>{setup.phase === 'tier1' ? (picksRemaining === 0 ? 'Your First Friends!' : 'Meet Your First Friends!') : 'Discover Hidden Breeds!'}</ThemedText>
            <ThemedText style={styles.body}>{picksRemaining === 0 ? (setup.phase === 'tier1' ? 'Your starter discoveries are ready to explore!' : 'Your bonus discoveries are ready to explore!') : setup.phase === 'tier1' ? 'Choose 3 mystery breeds from Tier 1!' : 'Choose 3 mystery breeds from future tiers!'}</ThemedText>
            <SelectionEntrance reduced={reduced} selected={picksRemaining} style={styles.picksBadge}><MaterialIcons name="auto-awesome" size={18} color={DoggyDexTheme.colors.primary} /><ThemedText accessibilityLiveRegion="polite" style={styles.picksText}>{picksRemaining === 0 ? (setup.phase === 'tier1' ? '3 of 3 breeds selected!' : 'All 3 picks complete!') : `${picksRemaining} ${picksRemaining === 1 ? 'pick' : 'picks'} remaining`}</ThemedText></SelectionEntrance>
          </View>
          <OnboardingClassCards key={setup.phase} uid={user.uid} profile={profile} catalog={catalog}
            busy={busy} error={error} onSelectionCount={onOpeningSelectionCount} onContinue={revision => act('continue', { revision })} />
        </> : null}
        {stage === 'summary' ? <>
          <CelebrationConfetti reduceMotion={reduced !== false} paws />
          <SelectionEntrance reduced={reduced} style={styles.summaryHeading}><MaterialIcons name="auto-awesome" size={22} color="#D69A45" accessible={false} /><ThemedText accessibilityRole="header" style={[styles.title, styles.summaryTitle]}>Your DoggyDex Journey Begins!</ThemedText></SelectionEntrance>
          <ThemedText style={styles.total}>You&apos;ve discovered your first {setup.discoveredTotal} breeds!</ThemedText>
          <SelectionEntrance reduced={reduced} delay={90} style={styles.summaryFirst}><Image source={getLocalImgAsset((catalog[profile.firstDiscovery.breedId].coats.find(coat => coat.id === profile.firstDiscovery.coatId) || catalog[profile.firstDiscovery.breedId].coats[0]).filename)} style={styles.summaryImage} contentFit="cover" /><View style={styles.summaryText}><ThemedText style={[styles.eyebrow, { textAlign: 'left', alignSelf: 'flex-start' }]}>YOUR CHOSEN STARTER</ThemedText><ThemedText style={styles.heading}>{profile.firstDiscovery.breedName}</ThemedText></View><MaterialIcons name="star" size={18} color="#C58A32" accessible={false} /></SelectionEntrance>
          <ThemedText accessibilityRole="header" style={styles.discoveriesHeading}>Your New Discoveries</ThemedText>
          <View style={styles.highlights}>{setup.selections.filter(item => item.breedId !== profile.firstDiscovery.breedId).map((item, index) => <SelectionEntrance key={item.breedId} reduced={reduced} delay={180 + index * 65} style={styles.highlight}><Image source={getLocalImgAsset((catalog[item.breedId].coats.find(coat => coat.id === item.coatId) || catalog[item.breedId].coats[0]).filename)} style={styles.highlightImage} contentFit="cover" /><ThemedText android_hyphenationFrequency="normal" textBreakStrategy="highQuality" style={[styles.discoveryName, { minHeight: 40 * fontScale }]}>{catalog[item.breedId].name}</ThemedText></SelectionEntrance>)}</View>
          <View style={styles.summaryAction}>{button(modern ? 'Start Your Adventure' : 'Explore DoggyDex', 'finish', true)}</View>
        </> : null}
      </>}
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent' },
  mysteryPage: { justifyContent: 'center' },
  mysteryPanel: { maxWidth: 480, padding: 12, gap: 10 },
  mysteryTitle: { fontSize: 28, lineHeight: 34 },
  roundHeader: { fontSize: 14, letterSpacing: .8, lineHeight: 20, width: '100%' },
  collectionPage: { justifyContent: 'flex-start' },
  panel: { width: '100%', maxWidth: 650, padding: 18, borderRadius: 28, gap: 18, alignItems: 'center', backgroundColor: '#FFF9EF', borderWidth: 1, borderColor: '#E4CFAC' },
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  eyebrow: { fontSize: 11, letterSpacing: 1.5, fontWeight: '800', color: '#9D683C', textAlign: 'center' },
  firstChapter: { color: DoggyDexTheme.colors.primary },
  title: { fontSize: 29, lineHeight: 35, fontWeight: '900', color: '#543B2E', textAlign: 'center' },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '800', color: '#543B2E' },
  body: { fontSize: 16, lineHeight: 22, color: '#846D5C', textAlign: 'center' },
  ability: { fontSize: 14, lineHeight: 20, fontWeight: '800', color: '#A66A3F', textAlign: 'center' },
  picksBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 5, borderRadius: 20, backgroundColor: '#FFE9C4', marginTop: 3 },
  picksText: { flexShrink: 1, textAlign: 'center', fontSize: 18, lineHeight: 24, fontWeight: '800', color: DoggyDexTheme.colors.text },
  fine: { fontSize: 12, lineHeight: 18, color: '#846D5C', textAlign: 'center' },
  choosePanel: { gap: 14, padding: 16 },
  introduction: { gap: 5, alignItems: 'center' },
  category: { width: '100%', gap: 14 },
  confirmation: { gap: 7 },
  categoryTabs: { width: '100%', flexDirection: 'row', gap: 6 },
  categoryTab: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 12, paddingHorizontal: 3, borderWidth: 2, borderColor: '#EADDC9', borderRadius: 14, backgroundColor: '#FFFDFA' },
  categoryLabel: { fontSize: 12, lineHeight: 18, fontWeight: '800', color: '#543B2E', textAlign: 'center' },
  categorySubtitle: { fontSize: 10, lineHeight: 14, color: '#846D5C', textAlign: 'center' },
  starterSlot: { width: '48%' },
  badgeRow: { height: 20, width: '100%', alignItems: 'flex-end' },
  checkBadge: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
  starter: { flex: 1, width: '100%', borderRadius: 17, borderWidth: 2, borderColor: '#EADDC9', backgroundColor: '#FFFDFA', padding: 7, alignItems: 'center', gap: 7 },
  starterImage: { width: '100%', aspectRatio: 1, borderRadius: 11 },
  breedName: { width: '100%', fontSize: 14, lineHeight: 20, fontWeight: '600', textAlign: 'center', color: '#543B2E' },
  button: { width: '100%', minHeight: 54, padding: 14, borderRadius: 16, backgroundColor: '#B87748', alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, lineHeight: 22, fontWeight: '800', color: '#FFFFFF', textAlign: 'center' },
  confirmButton: { flexDirection: 'row', gap: 10, opacity: 1, backgroundColor: DoggyDexTheme.colors.primary },
  confirmPressed: { backgroundColor: '#E65F00', transform: [{ scale: 0.985 }] },
  confirmText: { flexShrink: 1 },
  disabled: { opacity: .6 },
  progress: { flexDirection: 'row', gap: 6 },
  dot: { width: 15, height: 5, borderRadius: 3, backgroundColor: '#E7DAC8' },
  dotActive: { backgroundColor: '#B87748' },
  error: { padding: 12, backgroundColor: '#FFE7DA', borderRadius: 12, gap: 10 },
  retry: { color: '#A05B36', fontWeight: '800', textAlign: 'center' },
  total: { fontSize: 19, lineHeight: 26, fontWeight: '700', color: '#846D5C', textAlign: 'center' },
  summaryHeading: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  summaryTitle: { flexShrink: 1, fontSize: 26, lineHeight: 32 },
  discoveriesHeading: { width: '100%', textAlign: 'center', fontSize: 15, lineHeight: 21, fontWeight: '700', color: '#84603C' },
  discoveryName: { width: '100%', minHeight: 40, fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#543B2E', textAlign: 'center' },
  summaryAction: { width: '100%', paddingTop: 8 },
  summaryFirst: { width: '100%', flexDirection: 'row', gap: 14, alignItems: 'center', padding: 12, borderRadius: 18, borderWidth: 1, borderColor: '#DFBB77', backgroundColor: '#F7E9CD' },
  summaryImage: { width: '27%', maxWidth: 90, aspectRatio: 1, borderRadius: 14 },
  summaryText: { flex: 1, minWidth: 0, gap: 5 },
  highlights: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  highlight: { width: '31%', minWidth: 0, gap: 6, alignItems: 'center' },
  highlightImage: { width: '100%', aspectRatio: 1, borderRadius: 12 },
});
