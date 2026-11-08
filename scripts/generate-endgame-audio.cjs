/* global __dirname, Buffer */
// Original, deterministic endgame cues. Regenerates only these three assets.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const rate = 22050;
const masteryStampOnly = process.argv.includes('--mastery-stamp-only');
const encoderContext = vm.createContext({});
vm.runInContext(fs.readFileSync(require.resolve('lamejs/lame.all.js'), 'utf8') + '\nthis.encoder = lamejs;', encoderContext);
const directory = path.resolve(__dirname, '../assets/audio/sfx');
const frequency = midi => 440 * 2 ** ((midi - 69) / 12);

function cue(name, seconds, notes) {
  if (masteryStampOnly && name !== 'mastery_stamp') return;
  const samples = new Float64Array(Math.ceil(seconds * rate));
  for (const { at, length, midi, gain = 0.18, voice = 'bell' } of notes) {
    for (let index = Math.floor(at * rate); index < Math.min(samples.length, (at + length) * rate); index++) {
      const t = index / rate - at;
      const phase = 2 * Math.PI * frequency(midi) * t;
      const envelope = Math.min(1, t / (voice === 'brass' ? 0.07 : 0.008)) * Math.min(1, (length - t) / 0.25);
      const tone = voice === 'impact'
        ? Math.sin(phase + 3 * (1 - Math.exp(-t * 18))) * Math.exp(-t * 9)
        : voice === 'brass'
          ? (Math.sin(phase) + 0.24 * Math.sin(phase * 2) + 0.12 * Math.sin(phase * 3))
          : (Math.sin(phase) + 0.24 * Math.sin(phase * 2.01)) * Math.exp(-t * 2.3);
      samples[index] += tone * envelope * gain;
    }
  }
  // A small room tail makes the award cues fuller without harsh peaks.
  for (let i = samples.length - 1; i >= 0; i--) {
    for (const [delay, gain] of [[0.09, 0.18], [0.19, 0.1], [0.31, 0.06]]) {
      const previous = i - Math.floor(delay * rate);
      if (previous >= 0) samples[i] += samples[previous] * gain;
    }
  }
  const peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
  const pcm = Int16Array.from(samples, sample => Math.round(sample / (peak || 1) * 0.78 * 32767));
  const wav = Buffer.alloc(44 + pcm.length * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVE', 8);
  wav.write('fmt ', 12); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(pcm.length * 2, 40);
  pcm.forEach((sample, index) => wav.writeInt16LE(sample, 44 + index * 2));
  fs.writeFileSync(path.join(directory, `${name}.wav`), wav);
  const encoder = new encoderContext.encoder.Mp3Encoder(1, rate, 128);
  const chunks = [];
  for (let i = 0; i < pcm.length; i += 1152) chunks.push(Buffer.from(encoder.encodeBuffer(pcm.subarray(i, i + 1152))));
  chunks.push(Buffer.from(encoder.flush()));
  fs.writeFileSync(path.join(directory, `${name}.mp3`), Buffer.concat(chunks));
  console.log(`${name}: ${seconds}s, original mono PCM and MP3`);
}

const complete = [60, 64, 67, 72, 76, 79, 84].map((midi, index) => ({ at: index * 0.16, length: 1.5, midi }));
for (const midi of [48, 60, 64, 67, 72]) complete.push({ at: 1.22, length: 2.5, midi, gain: 0.1, voice: 'brass' });
for (const [index, midi] of [84, 79, 88, 84].entries()) complete.push({ at: 1.4 + index * 0.32, length: 1.6, midi, gain: 0.09 });
cue('doggydex_complete', 4.5, complete);

// Retain the low impact, with an audible body and short contact sound for
// phone speakers that cannot reproduce the original 55–110 Hz bass alone.
cue('mastery_stamp', 0.75, [
  { at: 0, length: 0.5, midi: 45, gain: 0.18, voice: 'impact' },
  { at: 0, length: 0.4, midi: 57, gain: 0.4, voice: 'impact' },
  { at: 0, length: 0.16, midi: 69, gain: 0.22, voice: 'impact' },
]);
const victory = [];
const chords = [[48, 60, 64, 67], [53, 60, 65, 69], [55, 62, 67, 71], [48, 60, 64, 67, 72]];
chords.forEach((chord, index) => chord.forEach(midi => victory.push({ at: index * 1.1, length: index === 3 ? 2.8 : 1.05, midi, gain: 0.13, voice: 'brass' })));
[72, 72, 79, 76, 77, 81, 79, 83, 84].forEach((midi, index) => victory.push({ at: index * 0.4, length: 0.65, midi, gain: 0.24, voice: 'brass' }));
[0, 1.1, 2.2, 3.3].forEach(at => victory.push({ at, length: 0.55, midi: 36, gain: 0.32, voice: 'impact' }));
[84, 88, 91, 96].forEach((midi, index) => victory.push({ at: 3.5 + index * 0.24, length: 2, midi, gain: 0.09 }));
cue('ultimate_dog_master', 6.6, victory);
