import { memo, useCallback, useId, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, FeColorMatrix, Filter, Image as SvgImage } from 'react-native-svg';
import { Image } from 'expo-image';
import { ThemedText } from '@/components/themed-text';
import { RANK_DETAILS } from '@/components/rank-details';
import { RANK_THUMBNAILS } from '@/components/rank-thumbnails';
import { TRAINER_RANKS, getTrainerRank } from '@/lib/progression-store';
import { DoggyDexTheme } from '@/constants/theme';

// Desaturate and reduce luminance to 85%, preserving the original alpha.
const LOCKED_MATRIX = '0.18071 0.60792 0.06137 0 0 0.18071 0.60792 0.06137 0 0 0.18071 0.60792 0.06137 0 0 0 0 0 1 0';

function BadgeArtwork({ rank, locked, detail = false }) {
  const filterId = `rankGray${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (detail) return <Image source={locked ? RANK_DETAILS[rank].locked : RANK_DETAILS[rank].color}
    accessibilityLabel={`${rank} rank badge`} style={styles.detailArt} contentFit="contain"
    cachePolicy="memory-disk" recyclingKey={`${rank}:${locked}`} transition={0} />;
  const source = RANK_THUMBNAILS[rank];
  if (!locked) return <Image source={source} style={styles.art} contentFit="contain" transition={0} />;
  return <Svg width={detail ? 176 : '100%'} height={detail ? 176 : '100%'} viewBox="0 0 176 176">
    <Defs><Filter id={filterId} x="0" y="0" width="100%" height="100%"><FeColorMatrix type="matrix" values={LOCKED_MATRIX} /></Filter></Defs>
    <SvgImage href={source} width={176} height={176} preserveAspectRatio="xMidYMid meet" filter={`url(#${filterId})`} />
  </Svg>;
}

const RankTile = memo(function RankTile({ rank, status, onSelect }) {
  const locked = status === 'Locked';
  return <View style={styles.cell}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${rank.name}, Level ${rank.minLevel}, ${status}`} onPress={() => onSelect(rank)} style={({ pressed }) => [styles.tile, locked ? styles.locked : styles.unlocked, status === 'Current Rank' && styles.current, pressed && styles.pressed]}>
      <View style={styles.artBox} pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <BadgeArtwork rank={rank.name} locked={locked} />
        {locked ? <View style={styles.lock}><MaterialIcons name="lock" size={12} color="#6E6860" /></View> : null}
      </View>
      <ThemedText style={styles.rankName}>{rank.name}</ThemedText>
    </Pressable>
  </View>;
});

export const RankArmoury = memo(function RankArmoury({ level }) {
  const [selected, setSelected] = useState(null);
  const insets = useSafeAreaInsets();
  const current = getTrainerRank(level);
  const unlocked = TRAINER_RANKS.filter(rank => level >= rank.minLevel).length;
  const statusOf = rank => rank.name === current ? 'Current Rank' : level >= rank.minLevel ? 'Unlocked' : 'Locked';
  const close = useCallback(() => setSelected(null), []);
  return <View style={styles.card}>
    <View style={styles.headingRow}>
      <ThemedText accessibilityRole="header" style={styles.heading}>RANK ARMOURY</ThemedText>
      <ThemedText style={styles.counter}>{unlocked} / {TRAINER_RANKS.length} Unlocked</ThemedText>
    </View>
    <View style={styles.grid}>{TRAINER_RANKS.map(rank => <RankTile key={rank.name} rank={rank} status={statusOf(rank)} onSelect={setSelected} />)}</View>
    {selected ? <Modal transparent animationType="none" onRequestClose={close}>
      <View style={[styles.overlay, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20, paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }]} accessibilityViewIsModal onAccessibilityEscape={close}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Close rank details" onPress={close} />
        <View style={styles.dialog}>
          <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel="Close rank details" onPress={close}><MaterialIcons name="close" size={24} color={DoggyDexTheme.colors.text} /></Pressable>
          <ScrollView style={styles.detailScroll} contentContainerStyle={styles.details}>
            <BadgeArtwork rank={selected.name} locked={statusOf(selected) === 'Locked'} detail />
            <ThemedText accessibilityRole="header" style={styles.detailName}>{selected.name}</ThemedText>
            <ThemedText style={styles.level}>Unlocks at Level {selected.minLevel}</ThemedText>
            <ThemedText style={[styles.status, statusOf(selected) === 'Locked' && styles.lockedStatus]}>{statusOf(selected)}</ThemedText>
          </ScrollView>
        </View>
      </View>
    </Modal> : null}
  </View>;
});

const styles = StyleSheet.create({
  card: { paddingHorizontal: 16, paddingVertical: 14, gap: 8, borderRadius: 22, backgroundColor: '#FFF6E8', borderWidth: 1, borderColor: '#E8DDCF', ...DoggyDexTheme.shadow },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  heading: { fontSize: 12, lineHeight: 18, letterSpacing: 1, fontWeight: '900', color: DoggyDexTheme.colors.primary },
  counter: { fontSize: 11, lineHeight: 18, color: DoggyDexTheme.colors.textSecondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3 },
  cell: { width: '25%', padding: 3 },
  tile: { flex: 1, borderWidth: 1, borderRadius: 12, padding: 4, alignItems: 'center', gap: 4 },
  unlocked: { borderColor: '#E2C78E', backgroundColor: '#FFF9ED' },
  locked: { borderColor: '#D8D3CB', backgroundColor: '#F1EDE6' },
  current: { borderWidth: 2, padding: 3, borderColor: '#C58F28', backgroundColor: '#FFF0CC' },
  artBox: { width: '100%', aspectRatio: 1 },
  art: { width: '100%', height: '100%' },
  detailArt: { width: 176, height: 176, flexShrink: 0 },
  lock: { position: 'absolute', right: 0, bottom: 0, backgroundColor: '#E8E3DB', borderRadius: 9, padding: 3 },
  rankName: { fontSize: 10, lineHeight: 13, textAlign: 'center', color: DoggyDexTheme.colors.text, width: '100%' },
  pressed: { opacity: 0.75 },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: DoggyDexTheme.colors.overlay },
  dialog: { width: '100%', maxWidth: 330, maxHeight: '100%', borderRadius: 22, backgroundColor: '#FFF6E8', borderWidth: 1, borderColor: '#E7CDA8', padding: 12, ...DoggyDexTheme.shadow },
  close: { alignSelf: 'flex-end', width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  detailScroll: { width: '100%', flexShrink: 1 },
  details: { alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingBottom: 16 },
  detailName: { width: '100%', flexShrink: 0, fontSize: 19, lineHeight: 25, fontWeight: '800', textAlign: 'center', color: DoggyDexTheme.colors.text },
  level: { width: '100%', textAlign: 'center', fontSize: 14, lineHeight: 20, color: DoggyDexTheme.colors.textSecondary },
  status: { maxWidth: '100%', textAlign: 'center', fontSize: 13, lineHeight: 20, fontWeight: '700', color: '#91661D', backgroundColor: '#FFE8B8', paddingHorizontal: 12, paddingVertical: 3, borderRadius: 12 },
  lockedStatus: { color: '#6E6860', backgroundColor: '#E8E3DB' },
});
