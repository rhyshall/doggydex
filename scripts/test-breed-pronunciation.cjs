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
  assert.equal(calls.at(-1).text, 'Boo-vee-ay day Flahn-druh', 'Bouvier des Flandres uses its centralized pronunciation correction');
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
  console.log('PASS: tap-only playback, stop-before-replay, cancellation during voice lookup, latest-tap wins, English voice selection, central overrides and speech failure fallback.');
})().catch(error => { console.error(error); process.exitCode = 1; });
