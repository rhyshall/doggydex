import { ThemedText } from '@/components/themed-text';
import { DoggyDexTheme } from '@/constants/theme';
import { useThemeColor } from '@/hooks/use-theme-color';
import { MaterialIcons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function ProfilePhotoSheet({ visible, canRemove, onClose, onChoose, onRemove }) {
  const insets = useSafeAreaInsets();
  const backgroundColor = useThemeColor({}, 'background');
  const textColor = useThemeColor({}, 'text');
  const mutedColor = useThemeColor({}, 'icon');
  const accentColor = useThemeColor({}, 'tint');
  const pendingAction = useRef(null);
  const closing = useRef(false);

  useEffect(() => {
    if (visible) closing.current = false;
  }, [visible]);

  function dismiss(action) {
    if (closing.current) return;
    closing.current = true;
    // iOS must dismiss this modal before presenting the native picker/alert.
    if (Platform.OS === 'ios') pendingAction.current = action;
    onClose();
    if (Platform.OS !== 'ios') action?.();
  }

  function afterDismiss() {
    const action = pendingAction.current;
    pendingAction.current = null;
    action?.();
  }

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={() => dismiss()} onDismiss={afterDismiss}>
      <View style={[styles.overlay, { paddingTop: insets.top + 16 }]}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Dismiss profile photo options" onPress={() => dismiss()} />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View accessible={false} style={[styles.handle, { backgroundColor: mutedColor }]} />
          <ScrollView bounces={false} contentContainerStyle={styles.content}>
            <ThemedText accessibilityRole="header" style={styles.title}>Profile photo</ThemedText>
            <ThemedText style={[styles.subtitle, { color: mutedColor }]}>A familiar face for your DoggyDex.</ThemedText>
            <Pressable accessibilityRole="button" onPress={() => dismiss(onChoose)} style={({ pressed }) => [styles.action, { backgroundColor: `${accentColor}18`, borderColor: accentColor }, pressed && styles.pressed]}>
              <View style={[styles.icon, { backgroundColor: accentColor }]}><MaterialIcons name="add-photo-alternate" size={25} color={textColor} /></View>
              <ThemedText style={styles.label}>Choose New Photo</ThemedText>
              <MaterialIcons name="chevron-right" size={23} color={mutedColor} />
            </Pressable>
            {canRemove ? (
              <Pressable accessibilityRole="button" onPress={() => dismiss(onRemove)} style={({ pressed }) => [styles.action, styles.removeAction, pressed && styles.pressed]}>
                <View style={styles.icon}><MaterialIcons name="delete-outline" size={25} color={DoggyDexTheme.colors.error} /></View>
                <ThemedText style={[styles.label, styles.removeLabel]}>Remove Profile Photo</ThemedText>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" onPress={() => dismiss()} style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}>
              <ThemedText style={[styles.cancelLabel, { color: mutedColor }]}>Cancel</ThemedText>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(32,22,16,0.58)' },
  sheet: { width: '100%', maxWidth: 620, maxHeight: '100%', alignSelf: 'center', borderTopLeftRadius: DoggyDexTheme.radii.large, borderTopRightRadius: DoggyDexTheme.radii.large, ...DoggyDexTheme.shadow },
  handle: { width: 38, height: 4, borderRadius: 2, opacity: 0.35, alignSelf: 'center', marginTop: 12, marginBottom: 20 },
  content: { paddingHorizontal: 20, gap: 12 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '900' },
  subtitle: { fontSize: 14, lineHeight: 21, marginTop: -6, marginBottom: 8 },
  action: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1, borderRadius: DoggyDexTheme.radii.medium },
  icon: { width: 42, height: 42, borderRadius: DoggyDexTheme.radii.small, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1, fontSize: 15, lineHeight: 22, fontWeight: '800' },
  removeAction: { borderColor: `${DoggyDexTheme.colors.error}30`, backgroundColor: `${DoggyDexTheme.colors.error}08` },
  removeLabel: { color: DoggyDexTheme.colors.error },
  cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: DoggyDexTheme.radii.small },
  cancelLabel: { fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.65 },
});
