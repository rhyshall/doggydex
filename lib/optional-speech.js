import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

// expo-speech requires ExpoSpeech while its module is evaluated. Check the
// installed native binary BEFORE loading it: older dev clients lack this module.
export function getSpeechModule() {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  } else if (!requireOptionalNativeModule('ExpoSpeech')) {
    return null;
  }
  try {
    return require('expo-speech');
  } catch {
    // Speech is optional; a failed speech service must not prevent quiz startup.
    return null;
  }
}
