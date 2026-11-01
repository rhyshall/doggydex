import { StyleSheet } from 'react-native';
import phonetics from '@/data/breed-phonetics.json';
import { ThemedText } from './themed-text';

// Deliberately no generated fallback: only reviewed catalog pronunciations.
export function BreedPhonetic({ breedId, style }) {
  const pronunciation = phonetics[breedId];
  if (!pronunciation) return null;
  return <ThemedText accessibilityLabel={`Pronunciation: ${pronunciation}`} style={[styles.text, style]}>{pronunciation}</ThemedText>;
}
const styles = StyleSheet.create({
  text: { maxWidth: '100%', flexShrink: 1, fontSize: 12, lineHeight: 17, fontWeight: '400', color: '#796653', textAlign: 'center' },
});
