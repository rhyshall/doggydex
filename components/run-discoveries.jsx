import { ThemedText } from '@/components/themed-text';
import { DoggyDexTheme } from '@/constants/theme';
import { quizStyles } from '@/styles/quizStyles';
import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Animated as RNAnimated, FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export function RunDiscoveriesModal({ visible, events = [], breedCount = 0, coatCount = 0, reduceMotion, onClose, selectedImage = null, imageBackLabel = 'Back to Game Over' }) {
  const [listPreview, setPreview] = useState(null);
  const preview = selectedImage || listPreview;
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => { setImageFailed(false); }, [preview?.imageSource, visible]);
  useEffect(() => { if (!visible) setPreview(null); }, [visible]);
  const closePreview = () => selectedImage ? onClose() : setPreview(null);
  return (
    <Modal visible={visible} transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={preview ? closePreview : onClose}>
      <SafeAreaView style={styles.backdrop} onTouchEnd={(event) => event.stopPropagation()}>
        <View style={styles.panel} accessibilityViewIsModal>
          <View style={styles.listPanel} accessibilityElementsHidden={Boolean(preview)} importantForAccessibility={preview ? 'no-hide-descendants' : 'auto'} pointerEvents={preview ? 'none' : 'auto'}>
          <View style={styles.header}>
            <ThemedText accessibilityRole="header" style={styles.title}>Run Discoveries</ThemedText>
            <RunDiscoveryTotals breedCount={breedCount} coatCount={coatCount} />
          </View>
          <FlatList
            style={styles.list}
            contentContainerStyle={styles.listContent}
            data={events}
            renderItem={({ item }) => <RunDiscoveryCard event={item} onImagePress={() => setPreview(item)} />}
            keyExtractor={(item, index) => String(item.id || `${item.type}-${index}`)}
            ItemSeparatorComponent={() => <View style={quizStyles.gameOverUnlockSeparator} />}
            initialNumToRender={events.length}
            maxToRenderPerBatch={Math.max(1, events.length)}
            removeClippedSubviews={false}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Done, return to Game Over"
            onPress={onClose}
            style={({ pressed }) => [styles.done, pressed && quizStyles.gameOverMoreButtonPressed]}
          >
            <MaterialIcons name="arrow-back" size={20} color="#FFFFFF" />
            <ThemedText style={styles.doneText}>Done</ThemedText>
          </Pressable>
          </View>
          {preview ? <View style={styles.preview} accessibilityViewIsModal onAccessibilityEscape={closePreview}>
            <View style={styles.previewHeader}>
              <ThemedText accessibilityRole="header" style={styles.previewTitle}>{preview.name}</ThemedText>
              <Pressable accessibilityRole="button" accessibilityLabel="Close image preview" onPress={closePreview} style={styles.closePreview}>
                <MaterialIcons name="close" size={27} color={DoggyDexTheme.colors.text} />
              </Pressable>
            </View>
            {imageFailed ? <View style={[styles.previewImage, { justifyContent: 'center', alignItems: 'center' }]}><MaterialIcons name="pets" size={48} color={DoggyDexTheme.colors.primary} /><ThemedText>Image unavailable</ThemedText></View> : <Image source={preview.imageSource} contentFit="contain" style={styles.previewImage} accessible accessibilityLabel={preview.name} onError={() => setImageFailed(true)} />}
            <Pressable accessibilityRole="button" onPress={closePreview} style={styles.done}>
              <MaterialIcons name="arrow-back" size={20} color="#FFFFFF" />
              <ThemedText style={styles.doneText}>{selectedImage ? imageBackLabel : 'Back to discoveries'}</ThemedText>
            </Pressable>
          </View> : null}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(12,16,24,0.65)', justifyContent: 'center', alignItems: 'center', padding: 16 },
  panel: { width: '100%', maxWidth: 480, height: '90%', minHeight: 0, borderRadius: 24, padding: 16, gap: 14, backgroundColor: '#FFF6E8', borderWidth: 1, borderColor: DoggyDexTheme.colors.gold },
  header: { gap: 12 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '900', textAlign: 'center', color: DoggyDexTheme.colors.text },
  list: { flex: 1, minHeight: 0 },
  listPanel: { flex: 1, minHeight: 0, gap: 14 },
  preview: { ...StyleSheet.absoluteFillObject, borderRadius: 23, padding: 16, gap: 14, backgroundColor: '#FFF6E8' },
  previewHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  previewTitle: { flex: 1, fontSize: 20, lineHeight: 26, fontWeight: '800', color: DoggyDexTheme.colors.text },
  closePreview: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  previewImage: { flex: 1, minHeight: 0, width: '100%', borderRadius: 12 },
  listContent: { padding: 3 },
  done: { minHeight: 48, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: DoggyDexTheme.colors.primary },
  doneText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16 },
});

export function RunDiscoveryCard({ event, entryAnim, onImagePress }) {
    const isBreed = event.type === 'breed' || event.type === 'combined' || event.type === 'complete';
    const canPreview = Boolean(event.imageSource && onImagePress);
    const ImageContainer = canPreview ? Pressable : View;
    const rewardAccent = DoggyDexTheme.colors.gold;
    return (
    <RNAnimated.View
      style={[
        quizStyles.gameOverUnlockTile,
        isBreed ? quizStyles.gameOverBreedUnlockTile : quizStyles.gameOverCoatUnlockTile,
        { borderLeftWidth: 3, borderLeftColor: rewardAccent },
        entryAnim && {
          opacity: entryAnim,
          transform: [
            { translateY: entryAnim.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) },
            { scale: entryAnim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1], extrapolate: 'extend' }) },
          ],
        },
      ]}
    >
      <ImageContainer onPress={canPreview ? onImagePress : undefined} accessibilityRole={canPreview ? 'button' : undefined} accessibilityLabel={canPreview ? `Enlarge ${event.name}` : undefined} style={[quizStyles.gameOverUnlockImageWrap, isBreed && quizStyles.gameOverBreedImageWrap]}>
        {event.imageSource ? (
          <Image source={event.imageSource} style={quizStyles.gameOverUnlockImage} contentFit="cover" />
        ) : (
          <MaterialIcons name={event.type === 'level' ? 'military-tech' : 'pets'} size={24} color="#FFFFFF" />
        )}
      </ImageContainer>
      <View style={quizStyles.gameOverUnlockCopy}>
        <ThemedText style={[quizStyles.gameOverUnlockTitle, isBreed && quizStyles.gameOverBreedUnlockTitle]}>
          {event.type === 'complete'
            ? 'Breed Complete!'
            : event.type === 'combined'
              ? 'New Breed + Coat!'
              : isBreed ? 'New Breed Discovered!' : 'New Coat Unlocked!'}
        </ThemedText>
        <ThemedText numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.72} style={quizStyles.gameOverUnlockName}>
          {event.name}
        </ThemedText>
        {isBreed && event.coatName ? (
          <ThemedText style={quizStyles.gameOverUnlockCoat}>{event.coatName}</ThemedText>
        ) : null}
      </View>
      {isBreed ? (
        <View pointerEvents="none" style={quizStyles.gameOverBreedSparkles}>
          <MaterialIcons name="auto-awesome" size={14} color={DoggyDexTheme.colors.gold} />
        </View>
      ) : null}
    </RNAnimated.View>
    );
  }

export function RunDiscoveryTotals({ breedCount, coatCount, chipAnims }) {
    const chips = [
      ...(breedCount > 0 ? [{ icon: 'pets', text: `${breedCount} ${breedCount === 1 ? 'Breed' : 'Breeds'} Discovered` }] : []),
      { icon: 'palette', text: `${coatCount} ${coatCount === 1 ? 'Coat' : 'Coats'} Unlocked` },
    ];
    return (
    <View style={quizStyles.gameOverRewardChips}>
      {chips.map((chip, index) => (
        <RNAnimated.View
          key={chip.text}
          style={[
            quizStyles.gameOverRewardChip,
            chipAnims && {
              opacity: chipAnims[index],
              transform: [{ scale: chipAnims[index].interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
            },
          ]}
        >
          <MaterialIcons name={chip.icon} size={14} color={DoggyDexTheme.colors.primary} />
          <ThemedText style={quizStyles.gameOverRewardChipText}>{chip.text}</ThemedText>
        </RNAnimated.View>
      ))}
    </View>
    );
  }

