import { View } from 'react-native';
import phonetics from '@/data/breed-phonetics.json';
import { ThemedText } from './themed-text';
import { BreedPhonetic } from './breed-phonetic';
import { BreedPronunciationButton } from './breed-pronunciation-button';

export function BreedPronunciationHeading({ name, breedId, questionKey, active, showPhonetics,
  centered = false, alignToText = false, style, textStyle, phoneticStyle, textType }) {
  const showPronunciation = Boolean(showPhonetics && name && phonetics[breedId]);
  const rowStyle = { flexDirection: 'row', alignItems: 'center', justifyContent: centered ? 'center' : 'flex-start', maxWidth: '100%', minWidth: 0, gap: 4 };
  const speaker = name ? <BreedPronunciationButton breedId={breedId} name={name}
    questionKey={questionKey} active={active} alignToText={alignToText} /> : null;
  return <View style={[style, { flexDirection: 'column', alignItems: centered ? 'center' : 'stretch', minWidth: 0, maxWidth: '100%' }]}>
    <View style={rowStyle}>
      <ThemedText type={textType} style={[textStyle, { flexShrink: 1, minWidth: 0, marginTop: 0, marginBottom: 0, textAlign: centered ? 'center' : 'left', opacity: name ? 1 : 0 }]}>
        {name || ' '}
      </ThemedText>
      {!showPronunciation ? speaker : null}
    </View>
    {showPronunciation ? <View style={rowStyle}>
      <BreedPhonetic breedId={breedId} style={[phoneticStyle, { minWidth: 0, flexShrink: 1, textAlign: centered ? 'center' : 'left' }]} />
      {speaker}
    </View> : null}
  </View>;
}
