import { PlatformPressable } from '@react-navigation/elements';
import { HAPTIC, playTouchSound, triggerHaptic } from '@/lib/audio-manager';

export function HapticTab(props) {
  return (
    <PlatformPressable
      {...props}
      onPressIn={(ev) => {
        triggerHaptic(HAPTIC.LIGHT);
        playTouchSound();
        props.onPressIn?.(ev);
      }}
    />
  );
}
