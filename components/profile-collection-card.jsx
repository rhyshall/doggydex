import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ThemedText } from './themed-text';
import { DoggyDexTheme } from '@/constants/theme';
import { useProfileCollection } from '@/hooks/use-profile-collection';

export function ProfileCollectionCard({ userId, trainerName, readOnly = false }) {
  const router = useRouter();
  const collection = useProfileCollection(userId);
  const ready = collection.records != null;
  const isCollectionComplete = ready && collection.total > 0 && collection.discovered >= collection.total;
  const isCollectionMastered = isCollectionComplete && collection.totalCoats > 0 && collection.coats === collection.totalCoats;
  const discoveredPercentage = collection.total ? collection.discovered / collection.total * 100 : 0;
  return <Pressable accessibilityRole="button" accessibilityLabel={readOnly ? "View this trainer's DoggyDex, read only" : 'View your DoggyDex'}
    onPress={() => router.push(readOnly ? { pathname: '/trainer-collection', params: { userId, trainerName } } : '/doggydex')}
    style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
    <View style={styles.row}><ThemedText accessibilityRole="header" style={styles.heading}>
      {isCollectionMastered ? 'DOGGYDEX MASTERED' : isCollectionComplete ? 'ALL BREEDS DISCOVERED' : 'DOGGYDEX COLLECTION'}
      {isCollectionComplete ? <> <MaterialIcons name="check" size={13} color={DoggyDexTheme.colors.primary} /></> : null}
    </ThemedText><MaterialIcons name="chevron-right" size={22} color={DoggyDexTheme.colors.textSecondary} /></View>
    {ready ? <>
      <View style={styles.row}><View style={styles.summary}><ThemedText style={styles.percent}>{Math.floor(discoveredPercentage)}%</ThemedText><ThemedText style={styles.count}>of breeds discovered</ThemedText></View><View style={styles.collectionIcon}><MaterialIcons name="auto-stories" size={28} color={DoggyDexTheme.colors.primary} /></View></View>
      <View accessibilityRole="progressbar" accessibilityLabel="Breeds discovered" accessibilityValue={{ min: 0, max: collection.total, now: collection.discovered }} style={styles.track}><View style={[styles.fill, { width: `${discoveredPercentage}%` }]} /></View>
      <View style={styles.metrics}>
        <CollectionMetric value={`${collection.discovered} / ${collection.total}`} label="Breeds Discovered" />
        <CollectionMetric value={collection.complete} label="Breeds completed" />
        <CollectionMetric value={collection.coats} label="Coats Collected" />
      </View>
    </> : <ThemedText style={styles.count}>{collection.loading ? 'Loading collection...' : 'Collection unavailable. Tap to retry.'}</ThemedText>}
  </Pressable>;
}
function CollectionMetric({ value, label }) {
  return <View style={styles.metric}><ThemedText style={styles.metricValue}>{value.toLocaleString()}</ThemedText><ThemedText style={styles.metricLabel}>{label}</ThemedText></View>;
}
const styles = StyleSheet.create({
  summary: { flex: 1, gap: 2 },
  collectionIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: '#FFE9C4', alignItems: 'center', justifyContent: 'center' },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: { flex: 1, minWidth: 75, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, backgroundColor: DoggyDexTheme.colors.surface },
  metricValue: { fontSize: 22, lineHeight: 28, fontWeight: '900', color: DoggyDexTheme.colors.text },
  metricLabel: { fontSize: 11, lineHeight: 16, color: DoggyDexTheme.colors.textSecondary },
  card: { paddingHorizontal: 16, paddingVertical: 14, gap: 10, borderRadius: 22, backgroundColor: '#FFF6E8', borderWidth: 1, borderColor: '#E8DDCF', ...DoggyDexTheme.shadow },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  heading: { flexShrink: 1, fontSize: 12, lineHeight: 18, letterSpacing: 1, fontWeight: '900', color: DoggyDexTheme.colors.primary },
  count: { flexShrink: 1, fontSize: 13, lineHeight: 19, color: DoggyDexTheme.colors.textSecondary },
  percent: { fontSize: 32, lineHeight: 38, fontWeight: '900', color: DoggyDexTheme.colors.text },
  track: { height: 7, borderRadius: 4, backgroundColor: '#E8DDCF', overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: DoggyDexTheme.colors.primary, borderRadius: 4 },
});
