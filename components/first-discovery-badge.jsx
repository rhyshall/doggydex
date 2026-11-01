import { MaterialIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from './themed-text';
import { DoggyDexTheme } from '@/constants/theme';

export function FirstDiscoveryBadge({ detail = false, firstDog = false, starterBonus = false }) {
  return <View accessible accessibilityLabel={starterBonus ? 'Original starter: +10 XP for every correct identification' : firstDog ? 'First dog' : 'First discovery'} style={[styles.wrap, detail && styles.detail, starterBonus && styles.loyalty]}>
    <View style={styles.stamp}>
      <MaterialIcons name="pets" size={14} color={starterBonus ? '#B88624' : DoggyDexTheme.colors.primary} />
      <ThemedText style={styles.label}>{starterBonus ? 'STARTER' : firstDog ? 'FIRST DOG' : 'FIRST DISCOVERY'}</ThemedText>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  wrap: { alignSelf: 'flex-start', marginTop: 5 },
  loyalty: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, borderWidth: 1, borderColor: '#E7C775', backgroundColor: '#FFF2CF' },
  detail: { marginTop: 0, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: '#FFF1D6', borderWidth: 1.5, borderColor: DoggyDexTheme.colors.primary, transform: [{ rotate: '-3deg' }] },
  stamp: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  label: { fontSize: 10, lineHeight: 15, fontWeight: '800', color: '#8A5A00', letterSpacing: 0.4 },
});
