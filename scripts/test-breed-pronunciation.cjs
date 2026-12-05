const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync('lib/breed-pronunciation.js', 'utf8').replace(/export /g, ''), context);
const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
(async () => {
  const calls = [];
  let resolveVoices;
  const player = context.createBreedPronunciation({
    stop: async () => { calls.push('stop'); },
    getAvailableVoicesAsync: () => new Promise(resolve => { resolveVoices = resolve; }),
    speak: (text, options) => calls.push({ text, options }),
  });
  assert.equal(calls.length, 0, 'Never pronounce automatically');
  const old = player.speak('pug', 'Pug');
  await settle();
  await player.stop();
  resolveVoices([{ language: 'en-US', identifier: 'natural', quality: 'Enhanced' }]);
  await old;
  assert.ok(calls.every(call => call === 'stop'), 'Question change cancels a pending voice lookup');
  await player.speak('beagle', 'Beagle');
  assert.equal(calls.at(-1).text, 'Beagle');
  assert.equal(calls.at(-1).options.voice, 'natural');
  assert.equal(calls.at(-2), 'stop');
  await player.speak('beagle', 'Beagle');
  assert.equal(calls.filter(call => call.text === 'Beagle').length, 2, 'Repeat taps replay');
  const first = player.speak('pug', 'Pug');
  const latest = player.speak('beagle', 'Beagle');
  await Promise.all([first, latest]);
  assert.equal(calls.filter(call => call.text === 'Pug').length, 0, 'Rapid taps cannot queue stale speech');
  vm.runInContext('BREED_PRONUNCIATION_OVERRIDES.test = "Verified test override"', context);
  await player.speak('test', 'Displayed name');
  assert.equal(calls.at(-1).text, 'Verified test override');
  await player.speak('poodle', 'Poodle');
  assert.equal(calls.at(-1).text, 'Poo-dul', 'Poodle uses its central pronunciation correction');
  assert.equal(calls.at(-2), 'stop', 'Overrides preserve stop-before-playback');
  assert.equal(calls.at(-1).options.voice, 'natural');
  assert.equal(calls.at(-1).options.rate, 0.9);
  assert.equal(calls.at(-1).options.pitch, 1);
  assert.equal(calls.at(-1).options.useApplicationAudioSession, false);
  await player.speak('beagle', 'Beagle');
  assert.equal(calls.at(-1).text, 'Beagle', 'Other breeds keep their original TTS input');
  const playbackEvents = [];
  await player.speak('bouvier_des_flandres', 'Bouvier des Flandres');
  assert.equal(calls.at(-1).text, 'Bouvier des Flandres', 'Use French orthography rather than an English respelling');
  assert.equal(calls.at(-1).options.language, 'fr-FR');
  await player.speak('dachshund', 'Dachshund');
  assert.equal(calls.at(-1).text, 'Daks-hund', 'Dachshund uses its central correction without changing its display name');
  await player.speak('poodle', 'Poodle', undefined, { onStart: () => playbackEvents.push('start'), onFinish: () => playbackEvents.push('finish') });
  const oldCallbacks = calls.at(-1).options;
  oldCallbacks.onStart(); oldCallbacks.onDone();
  assert.deepEqual(playbackEvents, ['start', 'finish']);
  await player.stop();
  oldCallbacks.onStart(); oldCallbacks.onStopped();
  assert.deepEqual(playbackEvents, ['start', 'finish'], 'Cancelled speech cannot restart or stop a newer playback animation');
  let failures = 0;
  const fallback = context.createBreedPronunciation({ stop: async () => {}, getAvailableVoicesAsync: async () => { throw Error('no voices'); }, speak: (text, options) => {
    assert.equal(text, 'Pug'); assert.equal(options.language, 'en-US'); options.onError();
  } });
  await fallback.speak('pug', 'Pug', () => failures++);
  assert.equal(failures, 1);
  assert.equal(require('../data/breed-phonetics.json').briard, 'bree-AR');
  assert.equal(require('../data/breed-phonetics.json').barbet, 'bar-BEH');
  const voiceCases = [
    { voices: [{ language: 'en-US', identifier: 'english', quality: 'Enhanced' },
      { language: 'fr-CA', identifier: 'canadian', quality: 'Enhanced' },
      { language: 'fr-FR', identifier: 'french', quality: 'Default' }], voice: 'french', language: 'fr-FR' },
    { voices: [{ language: 'fr-FR', identifier: 'basic', quality: 'Default' },
      { language: 'fr-FR', identifier: 'enhanced', quality: 'Enhanced' }], voice: 'enhanced', language: 'fr-FR' },
    { voices: [{ language: 'fr_CA', identifier: 'canadian', quality: 'Default' }], voice: 'canadian', language: 'fr_CA' },
    { voices: [{ language: 'en-US', identifier: 'english', quality: 'Enhanced' }], voice: undefined, language: 'fr-FR' },
    { voices: [], voice: undefined, language: 'fr-FR' },
    { voices: null, voice: undefined, language: 'fr-FR' },
  ];
  for (const entry of voiceCases) {
    const frenchCalls = [];
    const frenchPlayer = context.createBreedPronunciation({ stop: async () => frenchCalls.push('stop'),
      getAvailableVoicesAsync: async () => { if (!entry.voices) throw Error('unavailable'); return entry.voices; },
      speak: (text, options) => frenchCalls.push({ text, options }),
    });
    await frenchPlayer.speak('briard', 'Briard');
    assert.equal(frenchCalls.at(-2), 'stop');
    assert.equal(frenchCalls.at(-1).text, 'Briard', 'Send the French word, never display phonetics');
    assert.equal(frenchCalls.at(-1).options.language, entry.language);
    assert.equal(frenchCalls.at(-1).options.voice, entry.voice, 'Never force an English voice for Briard');
    for (const [id, text] of Object.entries({ barbet: 'Barbet', bichon_frise: 'Bichon frisé', papillon: 'Papillon',
      basset_fauve_de_bretagne: 'Basset fauve de Bretagne', dogue_de_bordeaux: 'Dogue de Bordeaux',
      griffon_nivernais: 'Griffon nivernais', bouvier_des_flandres: 'Bouvier des Flandres' })) {
      await frenchPlayer.speak(id, 'Catalog display name');
      assert.equal(frenchCalls.at(-1).text, text);
      assert.equal(frenchCalls.at(-1).options.language, entry.language, id);
      assert.equal(frenchCalls.at(-1).options.voice, entry.voice, id);
    }
    await frenchPlayer.speak('coton_de_tulear', 'Coton de Tulear');
    assert.equal(frenchCalls.at(-2), 'stop');
    assert.equal(frenchCalls.at(-1).text, 'Coton de Tuléar', 'Coton uses accented French speech input');
    assert.equal(frenchCalls.at(-1).options.language, entry.language);
    assert.equal(frenchCalls.at(-1).options.voice, entry.voice, 'Coton uses the French voice path, including enumeration fallback');
    for (const name of ['French Bulldog', 'Blue Picardy Spaniel', 'Brittany', 'Basset Hound', 'Bloodhound', 'Great Pyrenees']) {
      await frenchPlayer.speak(name.toLowerCase().replaceAll(' ', '_'), name);
      assert.equal(frenchCalls.at(-1).text, name, 'English catalog names remain unchanged');
      assert.equal(frenchCalls.at(-1).options.language, 'en-US');
    }
    await frenchPlayer.speak('beagle', 'Beagle');
    assert.equal(frenchCalls.at(-1).text, 'Beagle');
    assert.equal(frenchCalls.at(-1).options.language, 'en-US', 'French selection is scoped to Briard');
  }
  console.log('PASS: Briard/Coton French voice selection, missing-voice/enumeration fallback and unchanged English breeds.');
  console.log('PASS: tap-only playback, stop-before-replay, cancellation during voice lookup, latest-tap wins, English voice selection, central overrides and speech failure fallback.');
})().catch(error => { console.error(error); process.exitCode = 1; });
