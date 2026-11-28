import { Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { DoggyDexTheme } from '@/constants/theme';
import policy from '@/data/privacy-policy.json';

const blocks = policy.text.trim().split(/\r?\n\s*\r?\n/);
function PolicyText({ text }) {
  return text.split(/(\*\*[^*]+\*\*|https:\/\/[^\s]+|doggydex\.support@gmail\.com)/g).map((part, index) => {
    if (part.startsWith('**')) return <ThemedText key={index} style={styles.bold}><PolicyText text={part.slice(2, -2)} /></ThemedText>;
    const url = part.startsWith('https://') ? part : part === 'doggydex.support@gmail.com' ? `mailto:${part}` : null;
    return url ? <ThemedText key={index} accessibilityRole="link" style={styles.link} onPress={() => Linking.openURL(url).catch(() => Alert.alert('Unable to open link', 'Please try again or copy the address.'))}>{part}</ThemedText> : part;
  });
}

export default function PrivacyPolicyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return <ThemedView style={styles.screen}>
    <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24, paddingLeft: Math.max(16, insets.left), paddingRight: Math.max(16, insets.right) }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to About" onPress={() => router.canGoBack() ? router.back() : router.replace('/about')} style={styles.back}><MaterialIcons name="arrow-back" size={24} color={DoggyDexTheme.colors.text} /></Pressable>
        <ThemedText style={styles.title}>Privacy Policy</ThemedText>
      </View>
      <View style={styles.card}>
        {blocks.map((block, index) => {
          if (block === '---') return <View key={`policy-${index}`} style={styles.divider} />;
          const heading = /^#{1,2} /.test(block);
          if (/^- /m.test(block)) return <View key={`policy-${index}`} style={styles.list}>
            {block.split(/\r?\n/).map((line, lineIndex) => <ThemedText key={lineIndex} selectable style={[styles.body, /^- /.test(line) && styles.bullet]}><PolicyText text={line.replace(/^- /, '\u2022 ')} /></ThemedText>)}
          </View>;
          const text = block.replace(/^#{1,2} /, '').replace(/^- /gm, '\u2022 ');
          return <ThemedText key={`policy-${index}`} selectable accessibilityRole={heading ? 'header' : undefined} style={heading ? styles.heading : styles.body}><PolicyText text={text} /></ThemedText>;
        })}
      </View>
      </ScrollView>
  </ThemedView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: DoggyDexTheme.colors.card, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: '#FFFFFF', fontSize: 25, lineHeight: 32, fontWeight: '900' },
  card: { padding: 20, gap: 14, borderRadius: 20, backgroundColor: '#FFF6E8', ...DoggyDexTheme.shadow },
  heading: { marginTop: 6, fontSize: 19, lineHeight: 27, fontWeight: '800', color: DoggyDexTheme.colors.primary },
  body: { fontSize: 15, lineHeight: 25, color: DoggyDexTheme.colors.text },
  list: { gap: 8 },
  bullet: { paddingLeft: 8 },
  bold: { fontWeight: '700', fontSize: 15, lineHeight: 25 },
  link: { color: '#9A4C10', textDecorationLine: 'underline', fontSize: 15, lineHeight: 25 },
  divider: { height: 1, backgroundColor: DoggyDexTheme.colors.border },
});
