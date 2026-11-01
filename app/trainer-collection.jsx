import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DoggyDexTheme } from '@/constants/theme';
import { useProfileCollection } from '@/hooks/use-profile-collection';
import { getLocalImgAsset } from '@/lib/local-image-assets';
import catalog from '@/data/dog-breeds.json';

// Deliberately separate from the owner's Dex: no grants, tier-read receipts,
// onboarding, account writes or device-collection cache are invoked here.
export default function TrainerCollectionScreen() {
  const { userId } = useLocalSearchParams();
  const target = Array.isArray(userId) ? userId[0] : userId;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const collection = useProfileCollection(target);
  const [expanded, setExpanded] = useState(null);
  return <ThemedView style={styles.screen}><ScrollView contentContainerStyle={[styles.page, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }]}>
    <View style={styles.header}><Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} style={styles.back}><MaterialIcons name="arrow-back" size={25} color={DoggyDexTheme.colors.text} /></Pressable><View style={styles.copy}><ThemedText style={styles.title}>Trainer’s DoggyDex</ThemedText><ThemedText style={styles.subtitle}>Read-only collection</ThemedText></View></View>
    {collection.loading ? <ActivityIndicator accessibilityLabel="Loading collection" color={DoggyDexTheme.colors.primary} /> : null}
    {collection.error || collection.unavailable ? <View style={styles.card}><ThemedText style={styles.name}>{collection.unavailable ? 'This collection is not shared yet' : 'Collection unavailable'}</ThemedText><ThemedText style={styles.body}>{collection.unavailable ? 'Other trainers’ collection details are not available to view yet.' : 'Please check your connection and reopen this collection.'}</ThemedText></View> : null}
    {collection.records ? <>
      <View style={styles.card}><ThemedText style={styles.heading}>DOGGYDEX COLLECTION</ThemedText><ThemedText style={styles.name}>{collection.complete} / {collection.total} Breeds Complete · {Math.floor(collection.percentage)}%</ThemedText></View>
      {[...catalog.breeds].sort((a, b) => a.breed.localeCompare(b.breed)).map(breed => {
        const record = collection.records[breed.breed_id];
        const unlocked = new Set((record?.unlockedCoats || []).map(String));
        const discovered = record?.discovered === true || unlocked.size > 0;
        const complete = record?.completed === true;
        const open = expanded === breed.breed_id;
        return <View key={breed.breed_id} style={styles.card}>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !discovered, expanded: open }} disabled={!discovered} onPress={() => setExpanded(open ? null : breed.breed_id)} style={styles.header}>
            <MaterialIcons name={complete ? 'verified' : discovered ? 'pets' : 'lock-outline'} size={25} color={discovered ? DoggyDexTheme.colors.primary : DoggyDexTheme.colors.textMuted} />
            <View style={styles.copy}><ThemedText style={styles.name}>{discovered ? breed.breed : '???'}</ThemedText><ThemedText style={styles.body}>{complete ? 'Complete' : discovered ? `${unlocked.size} coats discovered` : 'Undiscovered'}</ThemedText></View>
            {discovered ? <MaterialIcons name={open ? 'expand-less' : 'expand-more'} size={23} color={DoggyDexTheme.colors.textSecondary} /> : null}
          </Pressable>
          {open && discovered ? <View style={styles.coats}>{breed.coats.map(coat => {
            const known = unlocked.has(coat.coat_name) || unlocked.has(String(coat.coat_id));
            return <View key={coat.coat_name} style={styles.coat}>{known ? <Image source={getLocalImgAsset(coat.img_filename)} style={styles.image} contentFit="cover" /> : <View style={[styles.image, styles.locked]}><MaterialIcons name="lock-outline" size={26} color={DoggyDexTheme.colors.textMuted} /></View>}<ThemedText style={styles.coatName}>{known ? coat.color_name : '???'}</ThemedText></View>;
          })}</View> : null}
        </View>;
      })}
    </> : null}
  </ScrollView></ThemedView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  page: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF6E8' },
  title: { fontSize: 25, lineHeight: 32, fontWeight: '900', color: '#FFFFFF' },
  subtitle: { fontSize: 12, color: '#FFFFFF' },
  card: { backgroundColor: '#FFF6E8', borderRadius: 20, borderWidth: 1, borderColor: '#E8DDCF', padding: 14, gap: 8 },
  heading: { fontSize: 12, fontWeight: '900', color: DoggyDexTheme.colors.primary, letterSpacing: 1 },
  name: { fontSize: 16, lineHeight: 22, fontWeight: '800', color: DoggyDexTheme.colors.text },
  body: { fontSize: 13, lineHeight: 19, color: DoggyDexTheme.colors.textSecondary },
  coats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  coat: { width: 92, gap: 4 },
  image: { width: 92, height: 82, borderRadius: 12 },
  locked: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8DDCF' },
  coatName: { fontSize: 12, lineHeight: 16, textAlign: 'center', color: DoggyDexTheme.colors.textSecondary },
});
