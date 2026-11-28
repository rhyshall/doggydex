import { Pressable, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DoggyDexHeader } from './doggydex-header';
import { ThemedText } from './themed-text';
import { DoggyDexTheme } from '@/constants/theme';

export function DoggyDexNavigation({ title, onBack, backLabel = 'Back to home', rightAction }) {
  const insets = useSafeAreaInsets();
  return <View style={[styles.header, { paddingTop: insets.top }]}>
    <BlurView pointerEvents="none" tint="light" intensity={35} style={StyleSheet.absoluteFillObject} />
    <View style={[styles.row, { paddingLeft: Math.max(14, insets.left + 14), paddingRight: Math.max(14, insets.right + 14) }]}>
      <Pressable accessibilityLabel={backLabel} accessibilityRole="button" onPress={onBack} style={({ pressed }) => [styles.back, pressed && { opacity: 0.85 }]}>
        <MaterialIcons name="chevron-left" size={26} color={DoggyDexTheme.colors.text} />
      </Pressable>
      <View pointerEvents="none" style={[styles.center, { paddingHorizontal: Math.max(72, insets.left + 72, insets.right + 72) }]}>
        {title ? <ThemedText accessibilityRole="header" numberOfLines={2} style={styles.title}>{title}</ThemedText> : <DoggyDexHeader style={styles.logo} imageStyle={styles.logoImage} />}
      </View>
      {rightAction || <View style={{ width: 44 }} />}
    </View>
  </View>;
}
const styles = StyleSheet.create({
  header: { flexShrink: 0, zIndex: 10, overflow: 'hidden', backgroundColor: 'rgba(255,246,232,0.88)', borderBottomWidth: 1, borderBottomColor: 'rgba(221,193,150,0.45)' },
  row: { height: 84, width: '100%', maxWidth: 760, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  logo: { width: '100%', maxWidth: 260, marginBottom: 0, marginTop: 0 },
  logoImage: { width: '100%', height: 76, borderRadius: 0 },
  title: { fontSize: 21, lineHeight: 26, fontWeight: '900', textAlign: 'center', color: DoggyDexTheme.colors.text },
  back: { width: 44, height: 44, borderRadius: 22, flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderWidth: 1, backgroundColor: 'rgba(255,253,247,0.96)', borderColor: DoggyDexTheme.colors.border, ...DoggyDexTheme.shadow },
});
