// Central TTS corrections keyed by catalog breed ID, never by displayed name.
// Add corrections here and check them with the requested device voice; voices
// can interpret phonetic spelling differently. Displayed names stay unchanged.
export const BREED_PRONUNCIATION_OVERRIDES = {
  // Use the actual French word, not the English display respelling "bree-AR".
  // Request French even if voice enumeration is unavailable; never force English.
  briard: { text: 'Briard', language: 'fr-FR' },
  // French name: preserve the accent for TTS without changing the catalog name.
  // Breed-club guide: https://www.usactc.org/coton/coton-f-a-q/
  coton_de_tulear: { text: 'Coton de Tuléar', language: 'fr-FR' },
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
  'barbet', 'bichon_frise', 'papillon',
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
        const override = BREED_PRONUNCIATION_OVERRIDES[breedId];
        const language = override?.language || 'en-US';
        const languageCode = language.split('-')[0];
        const matching = available.filter(voice => voice.language?.split(/[-_]/)[0].toLowerCase() === languageCode);
        const preferred = override?.language
          ? matching.filter(voice => voice.language.replace('_', '-').toLowerCase() === language.toLowerCase()) : matching;
        const candidates = preferred.length ? preferred : matching;
        const voice = candidates.find(voice => voice.quality === 'Enhanced') || candidates[0];
        const text = typeof override === 'string' ? override : override?.text || name;
        speech.speak(text, {
          language: voice?.language || language, voice: voice?.identifier,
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
