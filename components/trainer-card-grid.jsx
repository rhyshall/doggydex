import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ThemedText } from './themed-text';
import { DiscoveryCards } from './discovery-cards';

// Pages expose the entire persisted pool without mounting dozens of images.
// Card positions and identities never change while choosing from an offer.
export function TrainerCardGrid({ ids, catalog, selectedIds = [], disabled, onChoose, accent, onRevealComplete, revealId, allChoices = false, onboardingGrid = false, imageSources }) {
  const [page, setPage] = useState(() => Math.max(0, Math.floor(ids.indexOf(revealId) / 9)));
  const pages = allChoices || onboardingGrid ? 1 : Math.max(1, Math.ceil(ids.length / 9));
  const activePage = Math.min(page, pages - 1), start = activePage * 9;
  const visible = allChoices ? ids : ids.slice(start, start + 9);
  const columns = 3;
  return <View style={{ width: '100%', gap: 10 }}>
    {Array.from({ length: Math.ceil(visible.length / columns) }, (_, i) => i * columns).map(offset => {
      const row = visible.slice(offset, offset + columns); if (!row.length) return null;
      const selected = row.map((id, i) => selectedIds.includes(id) ? i : -1).filter(i => i >= 0);
      return <View key={`${activePage}-${offset}`} style={{ width: `${row.length / columns * 100}%`, alignSelf: 'center', paddingHorizontal: 3 * (columns - row.length) / columns }}><DiscoveryCards squarePhoto compact imageSources={imageSources} flipDuration={320} accent={accent} onRevealComplete={slot => onRevealComplete?.(row[slot])} breeds={row.map(id => catalog[id])} selectedSlots={selected} revealedSlots={selected} disabled={disabled} onChoose={slot => onChoose(start + offset + slot)} /></View>;
    })}
    {pages > 1 ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Pressable accessibilityRole="button" disabled={disabled || !activePage} onPress={() => setPage(activePage - 1)} style={{ padding: 12 }}><ThemedText>Previous</ThemedText></Pressable>
      <ThemedText>Page {activePage + 1} of {pages}</ThemedText>
      <Pressable accessibilityRole="button" disabled={disabled || activePage + 1 === pages} onPress={() => setPage(activePage + 1)} style={{ padding: 12 }}><ThemedText>Next</ThemedText></Pressable>
    </View> : null}
  </View>;
}
