import { BreedPronunciationHeading } from './breed-pronunciation-heading';
import { useBreedPhonetics } from '@/hooks/use-breed-phonetics';

export function QuizBreedPrompt({ name, breedId, questionKey, active, style, textStyle, onboarding = false }) {
  const [showPhonetics] = useBreedPhonetics();
  return <BreedPronunciationHeading name={name} breedId={breedId} questionKey={questionKey}
    active={active} showPhonetics={!onboarding && showPhonetics} centered alignToText
    style={style} textStyle={textStyle} textType="subtitle" />;
}
