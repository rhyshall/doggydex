import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { getLocalImgAsset } from '@/lib/local-image-assets';
import { playTouchSound } from '@/lib/audio-manager';
import { useFutureDiscovery } from '@/hooks/use-future-discovery';
import { breedTier } from '@/lib/trainer-path-rules';
import { TrainerCardGrid } from './trainer-card-grid';
import { ThemedText } from './themed-text';
import { DiscoveryCompletion } from './discovery-completion';
import { CompletedDiscoveryCards, DiscoveryPopup } from './mystery-friends';

export function OnboardingClassCards({ uid, profile, catalog, busy, error, onContinue, onSelectionCount }) {
  const flow = useFutureDiscovery(uid, profile);
  const [flipped, setFlipped] = useState(() => new Set());
  const [dismissed, setDismissed] = useState(() => new Set());
  const preloaded = useRef(new Map());
  const target = profile.trainerPathState.choiceTarget;
  const bonusRound = profile.trainerPathState.phase === 'future';
  const completed = flow.selectedIds.length >= target;
  const revealed = completed && flow.selectedIds.every(id => flipped.has(id));
  const pendingPopup = flow.selectedIds.find(id => !dismissed.has(id));
  const popupId = flipped.has(pendingPopup) ? pendingPopup : null;
  const celebrationsComplete = revealed && !pendingPopup;
  const finishLock = useRef(false);
  useEffect(() => { onSelectionCount?.(flow.selectedIds.length); }, [flow.selectedIds.length, onSelectionCount]);
  useEffect(() => {
    // Decode only visible cards, without gating interaction or persistence.
    for (const id of flow.ids) {
      if (preloaded.current.has(id)) continue;
      preloaded.current.set(id, null);
      const file = catalog[id]?.coats[0]?.filename;
      if (file) void Image.loadAsync(getLocalImgAsset(file)).then(image => { preloaded.current.set(id, image); }).catch(() => {});
    }
  }, [flow.ids, catalog]);
  const onRevealComplete = useCallback(id => {
    setFlipped(previous => previous.has(id) ? previous : new Set([...previous, id]));
  }, []);
  const choose = slot => { if (!popupId && flow.choose(slot)) playTouchSound(); };
  async function finish() {
    if (finishLock.current || !celebrationsComplete || !flow.confirmed || busy) return;
    finishLock.current = true;
    try { await onContinue(flow.savedProfile.trainerPathState.revision); }
    finally { finishLock.current = false; }
  }
  return <View style={styles.container}>
    {!bonusRound && celebrationsComplete ? <CompletedDiscoveryCards ids={flow.selectedIds} catalog={catalog} imageSources={preloaded.current} /> : <TrainerCardGrid onboardingGrid={bonusRound} ids={flow.ids} catalog={catalog} selectedIds={flow.selectedIds}
      accent="#D69A45" imageSources={preloaded.current} disabled={!flow.ready || completed || busy || Boolean(popupId)}
      onChoose={choose} onRevealComplete={onRevealComplete} />}
    <DiscoveryPopup breed={popupId ? catalog[popupId] : null} visible={Boolean(popupId)} wildcard={bonusRound}
      originalTier={bonusRound && popupId ? breedTier(profile.selectedTrainerPath, popupId) : null}
      imageSource={preloaded.current.get(popupId)}
      onContinue={() => { if (popupId) setDismissed(previous => new Set([...previous, popupId])); }} />
    {celebrationsComplete ? <DiscoveryCompletion busy={busy || !flow.confirmed} onContinue={finish} showLabel={!bonusRound} /> : null}
    {flow.error || error ? <View style={styles.status}>
      <ThemedText accessibilityLiveRegion="polite" style={styles.statusText}>{flow.error || error}</ThemedText>
      <Pressable accessibilityRole="button" onPress={flow.retry} style={styles.retry}><ThemedText style={styles.retryText}>Retry Save</ThemedText></Pressable>
    </View> : !bonusRound && completed && !flow.confirmed ? <ThemedText accessibilityLiveRegion="polite" style={styles.statusText}>Saving your discoveries...</ThemedText> : null}
  </View>;
}
const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  status: { gap: 8, paddingTop: 8 },
  statusText: { color: '#925B17', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  retry: { backgroundColor: '#FF6A00', padding: 12, borderRadius: 14, alignItems: 'center' },
  retryText: { color: '#FFFFFF', fontWeight: '700' },
});
