// Central TTS corrections keyed by catalog breed ID, never by displayed name.
// Add corrections here and check them with the device's English voice; voices
// can interpret phonetic spelling differently. Displayed names stay unchanged.
export const BREED_PRONUNCIATION_OVERRIDES = {
  poodle: 'Poo-dul', // Requested pronunciation: POO-dul; device listening check pending.
  dachshund: 'Daks-hund', // DAKS-hund; device listening check pending.
  // Cambridge English: /buː.viː.eɪ deɪ ˈflɑːn.drə/; device listening check pending.
  bouvier_des_flandres: 'Boo-vee-ay day Flahn-druh',
};

// Review candidates, not claimed mispronunciations. Use the displayed name until
// verified on the supported device voices. No guessed phonetic spellings.
export const BREED_PRONUNCIATION_REVIEW = [
  'xoloitzcuintli', 'azawakh', 'kooikerhondje',
  'basset_fauve_de_bretagne', 'dogue_de_bordeaux', 'griffon_nivernais',
];

export function createBreedPronunciation(speech) {
  let generation = 0;
  let stops = Promise.resolve();
  let voices;
  const stopAudio = () => {
    stops = stops.catch(() => {}).then(() => speech.stop());
    return stops;
  };
  return {
    stop() { generation++; return stopAudio().catch(() => {}); },
    async speak(breedId, name, onError, playback = {}) {
      const request = ++generation;
      if (!name?.trim()) return;
      try {
        await stopAudio();
        voices ||= speech.getAvailableVoicesAsync().catch(() => { voices = null; return []; });
        const available = await voices;
        if (request !== generation) return;
        const english = available.filter(voice => /^en(?:[-_]|$)/i.test(voice.language));
        const voice = english.find(voice => voice.quality === 'Enhanced') || english[0];
        speech.speak(BREED_PRONUNCIATION_OVERRIDES[breedId] || name, {
          language: voice?.language || 'en-US', voice: voice?.identifier,
          rate: 0.9, pitch: 1, useApplicationAudioSession: false,
          onStart: () => { if (request === generation) playback.onStart?.(); },
          onDone: () => { if (request === generation) playback.onFinish?.(); },
          onStopped: () => { if (request === generation) playback.onFinish?.(); },
          onError: () => { if (request === generation) { playback.onFinish?.(); onError?.(); } },
        });
      } catch {
        if (request === generation) { playback.onFinish?.(); onError?.(); }
      }
    },
  };
}
