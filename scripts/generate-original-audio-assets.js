/* global __dirname, Buffer */
const fs = require('fs');
const path = require('path');

const SAMPLE_RATE = 22050;
const musicDir = path.resolve(__dirname, '..', 'assets', 'audio', 'music');
const sfxDir = path.resolve(__dirname, '..', 'assets', 'audio', 'sfx');

function note(name) {
  const match = /^([A-G])(#?)(-?\d)$/.exec(name);
  const semitones = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const midi = (Number(match[3]) + 1) * 12 + semitones[match[1]] + (match[2] ? 1 : 0);
  return 440 * (2 ** ((midi - 69) / 12));
}

function envelope(t, duration, attack = 0.02, release = 0.12) {
  return Math.min(1, t / attack, Math.max(0, (duration - t) / release));
}

function oscillator(frequency, t, voice = 'warm') {
  const phase = 2 * Math.PI * frequency * t;
  if (voice === 'bell') return Math.sin(phase) + 0.32 * Math.sin(phase * 2.01) + 0.16 * Math.sin(phase * 3.98);
  if (voice === 'pluck') return Math.sin(phase) + 0.22 * Math.sin(phase * 2) + 0.08 * Math.sin(phase * 3);
  if (voice === 'bass') return Math.sin(phase) + 0.2 * Math.sin(phase * 2) + 0.035 * Math.sin(phase * 3);
  if (voice === 'guitar') return Math.sin(phase) + 0.18 * Math.sin(phase * 2) + 0.045 * Math.sin(phase * 3);
  if (voice === 'drum') return Math.sin(phase) + 0.28 * Math.sin(phase * 0.5) + 0.06 * Math.sin(phase * 1.51);
  if (voice === 'marimba') return Math.sin(phase) + 0.42 * Math.sin(phase * 3.01) + 0.12 * Math.sin(phase * 5.02);
  if (voice === 'woodwind') return Math.sin(phase) + 0.1 * Math.sin(phase * 2) + 0.04 * Math.sin(phase * 3);
  return Math.sin(phase) + 0.18 * Math.sin(phase * 2) + 0.08 * Math.sin(phase * 0.5);
}

function render(duration, events, gain = 0.72) {
  const samples = new Float64Array(Math.ceil(duration * SAMPLE_RATE));
  events.forEach(({ start, duration: noteDuration, frequency, volume = 0.2, voice = 'warm', attack, release }) => {
    const begin = Math.max(0, Math.floor(start * SAMPLE_RATE));
    const end = Math.min(samples.length, Math.ceil((start + noteDuration) * SAMPLE_RATE));
    for (let index = begin; index < end; index += 1) {
      const t = index / SAMPLE_RATE - start;
      samples[index] += oscillator(frequency, t, voice)
        * envelope(t, noteDuration, attack, release)
        * volume;
    }
  });
  let peak = 0;
  samples.forEach((sample) => { peak = Math.max(peak, Math.abs(sample)); });
  const scale = peak ? gain / peak : 1;
  return Int16Array.from(samples, (sample) => Math.max(-32767, Math.min(32767, sample * scale * 32767)));
}

function writeWav(filename, samples) {
  const buffer = Buffer.alloc(44 + samples.length * 2);
  buffer.write('RIFF', 0); buffer.writeUInt32LE(buffer.length - 8, 4); buffer.write('WAVE', 8);
  buffer.write('fmt ', 12); buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22); buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36); buffer.writeUInt32LE(samples.length * 2, 40);
  for (let index = 0; index < samples.length; index += 1) buffer.writeInt16LE(samples[index], 44 + index * 2);
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  fs.writeFileSync(filename, buffer);
}

function addNotes(events, names, start, step, duration, options = {}) {
  names.forEach((name, index) => {
    if (name) events.push({ start: start + index * step, duration, frequency: note(name), ...options });
  });
}

// 72-second, 120 BPM quiz-adventure loop in C major. The 36-bar form moves
// through several related progressions so the melody does not repeat every few seconds.
const music = [];
const adventureChords = [
  ['C3', 'E4', 'G4'], ['G2', 'B3', 'D4'], ['A2', 'C4', 'E4'], ['F2', 'A3', 'C4'],
  ['D3', 'F4', 'A4'], ['G2', 'B3', 'D4'], ['C3', 'E4', 'G4'], ['E3', 'G3', 'B3'],
  ['F2', 'A3', 'C4'], ['C3', 'E4', 'G4'], ['D3', 'F4', 'A4'], ['G2', 'B3', 'D4'],
  ['A2', 'C4', 'E4'], ['E3', 'G3', 'B3'], ['F2', 'A3', 'C4'], ['C3', 'E4', 'G4'],
  ['F2', 'A3', 'C4'], ['G2', 'B3', 'D4'], ['E3', 'G3', 'B3'], ['A2', 'C4', 'E4'],
  ['D3', 'F4', 'A4'], ['G2', 'B3', 'D4'], ['C3', 'E4', 'G4'], ['C3', 'E4', 'G4'],
  ['A2', 'C4', 'E4'], ['F2', 'A3', 'C4'], ['C3', 'E4', 'G4'], ['G2', 'B3', 'D4'],
  ['F2', 'A3', 'C4'], ['D3', 'F4', 'A4'], ['G2', 'B3', 'D4'], ['E3', 'G3', 'B3'],
  ['A2', 'C4', 'E4'], ['F2', 'A3', 'C4'], ['G2', 'B3', 'D4'], ['C3', 'E4', 'G4'],
];

adventureChords.forEach((chord, bar) => {
  const start = bar * 2;
  const root = note(chord[0]);

  // Syncopated, rounded bass groove carries the track's momentum.
  const bassPattern = bar % 4 === 3
    ? [[0, 1], [0.38, 1], [0.75, 1.5], [1.12, 2], [1.5, 1.5], [1.76, 1]]
    : [[0, 1], [0.38, 1.5], [0.75, 1], [1.12, 2], [1.5, 1.5]];
  bassPattern.forEach(([offset, ratio], index) => music.push({
    start: start + offset,
    duration: index === bassPattern.length - 1 ? 0.2 : 0.27,
    frequency: root * ratio,
    volume: index === 0 || offset === 1.12 ? 0.19 : 0.145,
    voice: 'bass',
    attack: 0.012,
    release: 0.1,
  }));

  // Low, soft harmonic bed and occasional muted-guitar offbeats.
  chord.slice(1).forEach((name) => music.push({ start, duration: 1.94, frequency: note(name) / 2, volume: 0.032, voice: 'warm', attack: 0.2, release: 0.34 }));
  [0.5, 1.5].forEach((offset, index) => music.push({
    start: start + offset,
    duration: 0.2,
    frequency: note(index ? chord[1] : chord[2]),
    volume: 0.058,
    voice: 'guitar',
    release: 0.1,
  }));

  // Punchy but restrained low percussion—no bright hats, bells, or chimes.
  [0, 1].forEach((offset) => music.push({ start: start + offset, duration: 0.13, frequency: note('C2'), volume: 0.13, voice: 'drum', release: 0.1 }));
  [0.5, 1.5].forEach((offset) => music.push({ start: start + offset, duration: 0.09, frequency: note('G2'), volume: 0.08, voice: 'drum', release: 0.065 }));
});

const adventurePhrases = [
  [4, ['E4', null, 'G4', 'A4', null, 'G4', 'E4', null]],
  [12, ['D4', 'G4', null, 'A4', 'G4', null, 'E4', 'D4']],
  [20, ['A3', null, 'C4', 'E4', null, 'G4', 'E4', null]],
  [28, ['C4', 'E4', null, 'F4', 'E4', 'D4', null, 'C4']],
  [36, ['G3', null, 'C4', 'D4', 'E4', null, 'D4', null]],
  [44, ['C4', 'E4', 'G4', null, 'E4', 'D4', null, 'C4']],
  [52, ['A3', 'C4', null, 'D4', 'E4', null, 'D4', null]],
  [60, ['F4', null, 'E4', 'D4', null, 'C4', 'D4', null]],
  [68, ['E4', 'G4', null, 'A4', 'G4', 'E4', 'D4', 'C4']],
];
adventurePhrases.forEach(([start, names], phraseIndex) => {
  addNotes(music, names, start, 0.5, 0.34, {
    volume: phraseIndex % 3 === 1 ? 0.047 : 0.04,
    voice: phraseIndex % 2 ? 'woodwind' : 'guitar',
    release: 0.18,
  });
});

writeWav(path.join(musicDir, 'quiz_adventure.wav'), render(72, music, 0.62));

function cue(name, duration, notes, gain = 0.8) {
  const events = [];
  notes.forEach(([pitch, start, length, volume = 0.3, voice = 'bell']) => events.push({ start, duration: length, frequency: note(pitch), volume, voice, release: Math.min(0.2, length * 0.45) }));
  writeWav(path.join(sfxDir, `${name}.wav`), render(duration, events, gain));
}

cue('correct', 0.22, [['C5', 0, 0.1], ['E5', 0.055, 0.11], ['G5', 0.115, 0.1]]);
cue('wrong', 0.26, [['E4', 0, 0.13, 0.25, 'warm'], ['C4', 0.1, 0.15, 0.23, 'warm']], 0.58);
cue('touch', 0.14, [
  ['G4', 0, 0.075, 0.34, 'pluck'],
  ['C5', 0.045, 0.085, 0.28, 'pluck'],
], 0.78);
cue('discovery', 1.25, [['C5', 0, 0.3], ['E5', 0.16, 0.34], ['G5', 0.34, 0.38], ['C6', 0.58, 0.58], ['E6', 0.73, 0.42, 0.18]]);
cue('breed_complete', 2.5, [['C4', 0, 0.45, 0.2, 'warm'], ['G4', 0.18, 0.4], ['C5', 0.4, 0.4], ['E5', 0.65, 0.42], ['G5', 0.92, 0.44], ['C6', 1.2, 0.55, 0.34], ['E6', 1.48, 0.48], ['G6', 1.75, 0.68, 0.3]]);
cue('level_up', 1.35, [['C4', 0, 0.28, 0.22, 'warm'], ['G4', 0.17, 0.28], ['C5', 0.34, 0.3], ['E5', 0.52, 0.34], ['G5', 0.72, 0.5], ['C6', 0.88, 0.42, 0.22]]);
cue('rank_unlock', 2.5, [['C4', 0, 0.5, 0.22, 'warm'], ['G4', 0.22, 0.46], ['C5', 0.48, 0.42], ['E5', 0.74, 0.44], ['G5', 1, 0.46], ['B5', 1.28, 0.48], ['C6', 1.55, 0.86, 0.34], ['E6', 1.72, 0.65, 0.18]]);
cue('game_over', 1.4, [['G4', 0, 0.32, 0.22, 'warm'], ['E4', 0.24, 0.34, 0.2, 'warm'], ['C4', 0.5, 0.8, 0.24, 'warm'], ['C5', 0.62, 0.46, 0.1, 'bell']], 0.62);
cue('high_score', 1.8, [['G4', 0, 0.28], ['C5', 0.16, 0.3], ['E5', 0.34, 0.34], ['G5', 0.55, 0.4], ['C6', 0.8, 0.48, 0.34], ['E6', 1.05, 0.64, 0.26]]);

console.log('Generated original DoggyDex audio assets.');
