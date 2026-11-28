/* global __dirname, Buffer */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const lameBundle = fs.readFileSync(require.resolve('lamejs/lame.all.js'), 'utf8');
const lameContext = {};
vm.createContext(lameContext);
vm.runInContext(`${lameBundle}\nthis.encoderApi = lamejs;`, lameContext);
const lamejs = lameContext.encoderApi;

const audioRoot = path.resolve(__dirname, '..', 'assets', 'audio');

function convertWav(wavPath) {
  const wav = fs.readFileSync(wavPath);
  const channels = wav.readUInt16LE(22);
  const sampleRate = wav.readUInt32LE(24);
  const bitsPerSample = wav.readUInt16LE(34);

  if (channels !== 1 || bitsPerSample !== 16) {
    throw new Error(`${path.basename(wavPath)} must be mono 16-bit PCM.`);
  }

  const dataOffset = wav.indexOf(Buffer.from('data')) + 8;
  if (dataOffset < 8) throw new Error(`${path.basename(wavPath)} has no data chunk.`);

  const sampleCount = Math.floor((wav.length - dataOffset) / 2);
  // SDK 54's Android player can silently consume a sub-second clip on its
  // first play, even when loaded. Trailing silence keeps the sink alive;
  // never prepend silence or delay the audible cue.
  // https://github.com/expo/expo/issues/42814
  const paddedCount = path.dirname(wavPath) === path.join(audioRoot, 'sfx')
    ? Math.max(sampleCount, Math.ceil(sampleRate * 1.25)) : sampleCount;
  const samples = new Int16Array(paddedCount);
  for (let index = 0; index < sampleCount; index += 1) {
    samples[index] = wav.readInt16LE(dataOffset + index * 2);
  }

  const encoder = new lamejs.Mp3Encoder(1, sampleRate, 128);
  const chunks = [];
  const blockSize = 1152;
  for (let index = 0; index < samples.length; index += blockSize) {
    const encoded = encoder.encodeBuffer(samples.subarray(index, index + blockSize));
    if (encoded.length) chunks.push(Buffer.from(encoded));
  }
  const flushed = encoder.flush();
  if (flushed.length) chunks.push(Buffer.from(flushed));

  const mp3Path = wavPath.replace(/\.wav$/i, '.mp3');
  fs.writeFileSync(mp3Path, Buffer.concat(chunks));
  console.log(`Converted ${path.relative(audioRoot, wavPath)} -> ${path.relative(audioRoot, mp3Path)}`);
}

function visit(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) visit(entryPath);
    else if (/\.wav$/i.test(entry.name)) convertWav(entryPath);
  }
}

if (process.argv.includes('--timer-warning-only')) {
  convertWav(path.join(audioRoot, 'sfx', 'timer_warning.wav'));
  convertWav(path.join(audioRoot, 'sfx', 'countdown_tick.wav'));
}
else if (process.argv.includes('--high-score-voice-only')) convertWav(path.join(audioRoot, 'sfx', 'high_score_voice.wav'));
else if (process.argv.includes('--streak-only')) convertWav(path.join(audioRoot, 'sfx', 'streak.wav'));
else if (process.argv.includes('--touch-only')) convertWav(path.join(audioRoot, 'sfx', 'touch.wav'));
else if (process.argv.includes('--music-only')) convertWav(path.join(audioRoot, 'music', 'quiz_adventure.wav'));
else if (process.argv.includes('--page-turn-only')) convertWav(path.join(audioRoot, 'sfx', 'page_turn.wav'));
else if (process.argv.includes('--breed-complete-only')) convertWav(path.join(audioRoot, 'sfx', 'breed_complete.wav'));
else if (process.argv.includes('--correct-only')) convertWav(path.join(audioRoot, 'sfx', 'correct.wav'));
else if (process.argv.includes('--discovery-only')) convertWav(path.join(audioRoot, 'sfx', 'discovery.wav'));
else if (process.argv.includes('--game-over-only')) convertWav(path.join(audioRoot, 'sfx', 'game_over.wav'));
else if (process.argv.includes('--level-up-only')) convertWav(path.join(audioRoot, 'sfx', 'level_up.wav'));
else if (process.argv.includes('--tier-unlock-only')) convertWav(path.join(audioRoot, 'sfx', 'tier_unlock.wav'));
else visit(audioRoot);
