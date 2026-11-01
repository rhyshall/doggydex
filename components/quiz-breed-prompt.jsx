import { useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { ThemedText } from './themed-text';
import { BreedPronunciationButton } from './breed-pronunciation-button';
import { BreedPhonetic } from './breed-phonetic';
import { useBreedPhonetics } from '@/hooks/use-breed-phonetics';

// Keep the original row footprint; only move the speaker inside its reserved space.
export function QuizBreedPrompt({ name, breedId, questionKey, active, style, textStyle, onboarding = false }) {
  const [showPhonetics] = useBreedPhonetics();
  const width = useRef(0);
  const row = useRef(null);
  const lines = useRef([]);
  const [offset, setOffset] = useState(0);
  const alignSpeaker = () => {
    const last = lines.current.at(-1);
    setOffset(lines.current.length > 1 && width.current && last
      ? Math.min(5, last.x + last.width - width.current + 5) : 0);
  };
  const measureWebLines = () => {
    if (Platform.OS !== 'web') return;
    const text = row.current?.firstElementChild;
    if (!text?.ownerDocument?.createRange) return;
    const range = text.ownerDocument.createRange();
    range.selectNodeContents(text);
    const bounds = text.getBoundingClientRect();
    width.current = bounds.width;
    lines.current = Array.from(range.getClientRects()).map(rect => ({ x: rect.left - bounds.left, width: rect.width }));
    alignSpeaker();
  };
  return <><View ref={row} style={style} onLayout={measureWebLines}>
    <ThemedText type="subtitle" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.7}
      onLayout={event => { width.current = event.nativeEvent.layout.width; if (Platform.OS === 'web') measureWebLines(); else alignSpeaker(); }}
      onTextLayout={event => { lines.current = event.nativeEvent.lines; alignSpeaker(); }}
      style={[textStyle, { opacity: name ? 1 : 0, flexShrink: 1, textAlign: 'center' }]}>
      {name || ' '}
    </ThemedText>
    {name ? <View style={{ transform: [{ translateX: offset }] }}>
      <BreedPronunciationButton alignToText breedId={breedId} name={name} questionKey={questionKey} active={active} />
    </View> : null}
  </View>
    {!onboarding && showPhonetics && name ? <BreedPhonetic breedId={breedId} style={{ alignSelf: 'center', paddingHorizontal: 8, marginTop: 2 }} /> : null}
  </>;
}
