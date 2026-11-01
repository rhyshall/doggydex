import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DoggyDexTheme } from '@/constants/theme';
import { getHelpSections } from '@/lib/help-content';

export default function HelpScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [expanded, setExpanded] = useState(null);
  const sections = getHelpSections();
  return <ThemedView style={styles.screen}>
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24, paddingLeft: Math.max(16, insets.left), paddingRight: Math.max(16, insets.right) }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.canGoBack() ? router.back() : router.replace('/settings')} style={({ pressed }) => [styles.back, pressed && styles.pressed]}><MaterialIcons name="arrow-back" size={24} color={DoggyDexTheme.colors.text} /></Pressable>
        <ThemedText accessibilityRole="header" style={styles.title}>Help / How to Play</ThemedText>
      </View>
      {sections.map(section => {
        const isExpanded = expanded === section.id;
        return <View key={section.id} style={styles.card}>
          <Pressable accessibilityRole="button" accessibilityLabel={section.title} accessibilityState={{ expanded: isExpanded }} accessibilityHint={isExpanded ? 'Collapse this section' : 'Expand this section'} onPress={() => setExpanded(current => current === section.id ? null : section.id)} style={({ pressed }) => [styles.sectionHeader, pressed && styles.pressed]}>
            <MaterialIcons name={section.icon} size={23} color={DoggyDexTheme.colors.primary} />
            <ThemedText style={styles.sectionTitle}>{section.title}</ThemedText>
            <MaterialIcons name={isExpanded ? 'expand-less' : 'expand-more'} size={24} color={DoggyDexTheme.colors.primary} />
          </Pressable>
          {isExpanded ? <View style={styles.body}>{section.paragraphs.map(paragraph => <ThemedText key={paragraph} style={styles.paragraph}>{paragraph}</ThemedText>)}</View> : null}
        </View>;
      })}
    </ScrollView>
  </ThemedView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: DoggyDexTheme.colors.card, ...DoggyDexTheme.shadow },
  title: { flex: 1, fontSize: 25, lineHeight: 32, fontWeight: '900', color: '#FFFFFF' },
  card: { borderRadius: DoggyDexTheme.radii.medium, backgroundColor: 'rgba(255,246,232,0.97)', borderWidth: 1, borderColor: DoggyDexTheme.colors.border, ...DoggyDexTheme.shadow },
  sectionHeader: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  sectionTitle: { flex: 1, fontSize: 17, lineHeight: 23, fontWeight: '800', color: DoggyDexTheme.colors.primary },
  body: { marginHorizontal: 16, paddingTop: 14, paddingBottom: 18, borderTopWidth: 1, borderTopColor: '#E6D8C8', gap: 12 },
  paragraph: { fontSize: 14, lineHeight: 22, color: DoggyDexTheme.colors.textSecondary },
  pressed: { opacity: 0.72 },
});
