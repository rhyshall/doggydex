import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { SplashTransition } from '@/components/splash-transition';
import { BreedSilhouette } from '@/components/breed-silhouette';
import { FirstDiscoveryCelebration } from '@/components/first-discovery-celebration';
import { DoggyDexTheme } from '@/constants/theme';
import { useTrainerProfile } from '@/hooks/use-trainer-profile';
import { needsFirstDiscovery, TRAINER_STYLES } from '@/lib/first-discovery-rules';
import { advanceFirstDiscovery, loadFirstDiscoveryCatalog } from '@/lib/first-discovery-store';
import { getLocalImgAsset } from '@/lib/local-image-assets';
import { playTouchSound } from '@/lib/audio-manager';
import { OpeningDiscoveryScreen } from '@/components/opening-discovery-screen';

export default function FirstDiscoveryScreen() {
  const account = useTrainerProfile();
  if (account.loading) return <SplashTransition />;
  if (account.error) return <View style={styles.page}><ThemedText style={styles.body}>Could not load your profile.</ThemedText><Pressable accessibilityRole="button" onPress={account.retry}><ThemedText style={styles.link}>Retry</ThemedText></Pressable></View>;
  if (account.profile?.onboarding?.firstDiscoveryVersion >= 2 && !account.error) {
    if (!needsFirstDiscovery(account.profile)) return <Redirect href="/doggydex" />;
    return <OpeningDiscoveryScreen key={account.user.uid} user={account.user} profile={account.profile} />;
  }
  return <LegacyFirstDiscoveryScreen />;
}

function LegacyFirstDiscoveryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile, loading, error: profileError, retry } = useTrainerProfile();
  const [catalog, setCatalog] = useState(null);
  const selected = profile?.firstDiscoverySetup?.selectedBreedId || null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const actionInFlight = useRef(false);
  const uid = user?.uid;
  const needed = needsFirstDiscovery(profile);
  useEffect(() => {
    let active = true;
    setCatalog(null);
    if (!uid || !needed) return undefined;
    setError(null);
    loadFirstDiscoveryCatalog().then(async next => {
      await advanceFirstDiscovery(uid, next);
      if (active) setCatalog(next);
    }).catch(cause => { if (active) setError(cause.message || 'Could not load your discoveries.'); });
    return () => { active = false; };
  }, [uid, needed, attempt]);

  async function act(action) {
    if (actionInFlight.current) return;
    actionInFlight.current = true;
    setBusy(true); setError(null); playTouchSound();
    try {
      const next = await advanceFirstDiscovery(uid, catalog, action);
      if (next.firstDiscoverySetup?.stage === 'complete') router.replace('/quiz');
    } catch (cause) { setError(cause.message || 'Could not save your choice. Please try again.'); }
    finally { actionInFlight.current = false; setBusy(false); }
  }
  if (loading) return <SplashTransition />;
  if (!user && !profileError) return <Redirect href="/doggydex" />;
  if (!profileError && !needed) return <Redirect href="/quiz" />;
  const setup = profile?.firstDiscoverySetup;
  const starter = catalog?.[profile?.firstDiscovery?.breedId];
  const style = TRAINER_STYLES[profile?.trainerStyle];
  const stage = setup?.stage;
  const requiredBreeds = stage === 'choose' ? (setup?.choices || []).map(choice => choice.breedId)
    : [profile?.firstDiscovery?.breedId, ...(setup?.companionSelected || [])];
  const catalogUnavailable = catalog && setup && (requiredBreeds.some(id => !catalog[id])
    || (setup.bonusCoatIds || []).some(id => !starter?.coats.some(coat => coat.id === id)));
  const button = (label, action) => <Pressable accessibilityRole="button" disabled={busy} onPress={() => act(action)} style={[styles.button, busy && styles.disabled]}><ThemedText style={styles.buttonText}>{busy ? 'Saving…' : label}</ThemedText></Pressable>;
  return <ScrollView contentContainerStyle={[styles.page, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
    <View style={styles.panel}>
      {profileError || error || catalogUnavailable ? <View accessibilityLiveRegion="polite" style={styles.error}>
        <ThemedText style={styles.body}>{profileError ? 'Could not load your profile. Check your connection.' : error || 'A saved discovery is currently unavailable in the catalog. Please retry later.'}</ThemedText>
        <Pressable accessibilityRole="button" onPress={() => { retry(); setAttempt(value => value + 1); }}><ThemedText style={styles.link}>Retry</ThemedText></Pressable>
      </View> : null}
      {!catalog || !setup || catalogUnavailable ? (!error && !profileError && !catalogUnavailable ? <ActivityIndicator color={DoggyDexTheme.colors.primary} /> : null) : <>
        {stage === 'choose' ? <>
          <ThemedText accessibilityRole="header" style={styles.title}>Choose Your First Discovery</ThemedText>
          <ThemedText style={styles.body}>Every DoggyDex journey starts with one. Which dog will start yours?</ThemedText>
          <View style={styles.choices}>
            {setup.choices.map(choice => {
              const breed = catalog[choice.breedId];
              const trainer = TRAINER_STYLES[choice.style];
              return <Pressable key={choice.style} accessibilityRole="button" accessibilityLabel={`${breed.name}, ${trainer.name}`} accessibilityState={{ selected: selected === breed.id, disabled: busy }} disabled={busy} onPress={() => act({ type: 'select', breedId: breed.id })} style={[styles.choice, selected === breed.id && styles.selected]}>
                <Image source={getLocalImgAsset(breed.coats[0].filename)} contentFit="cover" style={styles.dog} />
                <ThemedText numberOfLines={2} style={[styles.breedName, styles.starterBreedName]}>{breed.name}</ThemedText>
                <MaterialIcons name={trainer.icon} size={22} color={DoggyDexTheme.colors.primary} />
                <ThemedText style={styles.styleLabel}>{trainer.name}</ThemedText>
                {selected === breed.id ? <MaterialIcons name="check-circle" size={22} color={DoggyDexTheme.colors.primary} /> : null}
              </Pressable>;
            })}
          </View>
          {selected ? <View style={styles.confirm}>
            <ThemedText style={styles.body}>{catalog[selected].name} will always be remembered as your First Discovery.</ThemedText>
            {button('Confirm First Discovery', { type: 'confirm', breedId: selected })}
          </View> : <ThemedText style={styles.body}>Tap a dog to choose, then confirm.</ThemedText>}
        </> : null}
        {stage === 'first-reveal' && starter ? <>
          <FirstDiscoveryCelebration key="first" breed={starter} coatId={profile.firstDiscovery.coatId} trainerStyle={style} first />
          {button('Meet Your Trainer Style', { type: 'reveal-bonus' })}
        </> : null}
        {stage === 'companion-pick' ? <>
          <ThemedText accessibilityRole="header" style={styles.title}>{style.bonusTitle}</ThemedText>
          <ThemedText style={styles.body}>{style.bonusCopy}</ThemedText>
          <ThemedText style={styles.subheading}>Choose friend {setup.companionSelected.length + 1} of {setup.companionOffers.length}</ThemedText>
          <ThemedText style={styles.body}>Three mystery dogs. Who will join your journey?</ThemedText>
          <View style={styles.choices}>
            {[0, 1, 2].map(slot => <Pressable key={`${setup.companionSelected.length}-${slot}`} accessibilityRole="button" accessibilityLabel={`Choose mystery dog ${slot + 1}`} disabled={busy} onPress={() => act({ type: 'pick-companion', round: setup.companionSelected.length, slot })} style={[styles.choice, styles.mystery, busy && styles.disabled]}>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><BreedSilhouette name="mystery" color="#8A6A54" /></View>
              <ThemedText style={styles.subheading}>?</ThemedText>
            </Pressable>)}
          </View>
        </> : null}
        {stage === 'companion-reveal' ? <>
          <FirstDiscoveryCelebration key={setup.companionSelected.length} breed={catalog[setup.companionSelected[setup.companionSelected.length - 1]]} coatId={setup.companionCoatIds?.[setup.companionSelected[setup.companionSelected.length - 1]]} />
          {button(setup.companionSelected.length < setup.companionOffers.length ? 'Choose Your Next Friend' : 'Meet Your New Team', { type: 'next-companion', round: setup.companionSelected.length })}
        </> : null}
        {stage === 'bonus' ? <>
          <MaterialIcons name={style.icon} size={40} color={DoggyDexTheme.colors.primary} />
          <ThemedText accessibilityRole="header" style={styles.title}>{style.bonusTitle}</ThemedText>
          <ThemedText style={styles.body}>{style.bonusCopy}</ThemedText>
          {profile.trainerStyle === 'clever' ? <>
            <ThemedText style={styles.subheading}>Two more coats discovered!</ThemedText>
            <View style={styles.choices}>{setup.bonusCoatIds.map(id => {
              const coat = starter.coats.find(item => item.id === id);
              return <View key={id} style={styles.choice}><Image source={getLocalImgAsset(coat.filename)} style={styles.dog} contentFit="cover" /><ThemedText style={styles.breedName}>{coat.name}</ThemedText></View>;
            })}</View>
          </> : profile.trainerStyle === 'adventurer' ? <ThemedText style={styles.body}>Three mystery breeds from future tiers can now appear in your quizzes. Identify them to add them to your DoggyDex!</ThemedText> : <ThemedText style={styles.body}>Your First Discovery and two new friends are waiting in your DoggyDex.</ThemedText>}
          {button('Start Playing', { type: 'finish' })}
        </> : null}
      </>}
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16 },
  panel: { width: '100%', maxWidth: 650, padding: 18, gap: 18, alignItems: 'center', borderRadius: 24, backgroundColor: '#FFF6E8', borderWidth: 1, borderColor: DoggyDexTheme.colors.gold, ...DoggyDexTheme.shadow },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '900', textAlign: 'center', color: DoggyDexTheme.colors.text },
  body: { fontSize: 15, lineHeight: 22, textAlign: 'center', color: DoggyDexTheme.colors.textSecondary },
  subheading: { fontSize: 18, lineHeight: 24, fontWeight: '800', textAlign: 'center', color: DoggyDexTheme.colors.text },
  choices: { flexDirection: 'row', width: '100%', gap: 8 },
  choice: { flex: 1, minWidth: 0, gap: 8, padding: 7, alignItems: 'center', borderRadius: 16, backgroundColor: '#FFFDF7', borderWidth: 2, borderColor: '#E8DDCF' },
  selected: { borderColor: DoggyDexTheme.colors.primary, backgroundColor: '#FFE8BD' },
  dog: { width: '100%', aspectRatio: 1, borderRadius: 10 },
  breedName: { fontSize: 14, lineHeight: 19, fontWeight: '800', textAlign: 'center', color: DoggyDexTheme.colors.text },
  starterBreedName: { height: 38, width: '100%', textAlignVertical: 'top', includeFontPadding: false },
  styleLabel: { fontSize: 11, lineHeight: 16, fontWeight: '800', color: '#8A5A00' },
  confirm: { width: '100%', gap: 14 },
  button: { width: '100%', minHeight: 50, borderRadius: 14, padding: 12, backgroundColor: DoggyDexTheme.colors.primary, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 16, lineHeight: 22, fontWeight: '900', textAlign: 'center' },
  disabled: { opacity: 0.55 },
  mystery: { minHeight: 180, justifyContent: 'center', backgroundColor: '#F4E5CE' },
  error: { gap: 12, padding: 12, backgroundColor: '#FFE6DD', borderRadius: 12 },
  link: { color: DoggyDexTheme.colors.primary, fontWeight: '800', textAlign: 'center' },
});
