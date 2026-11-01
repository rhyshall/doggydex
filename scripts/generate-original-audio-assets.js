/* global __dirname, Buffer */
const fs = require('fs');
const path = require('path');

const SAMPLE_RATE = 22050;
const touchOnly = process.argv.includes('--touch-only');
const musicOnly = process.argv.includes('--music-only');
const pageTurnOnly = process.argv.includes('--page-turn-only');
const breedCompleteOnly = process.argv.includes('--breed-complete-only');
const correctOnly = process.argv.includes('--correct-only');
const discoveryOnly = process.argv.includes('--discovery-only');
const gameOverOnly = process.argv.includes('--game-over-only');
const levelUpOnly = process.argv.includes('--level-up-only');
const tierUnlockOnly = process.argv.includes('--tier-unlock-only');
const streakOnly = process.argv.includes('--streak-only');
const timerWarningOnly = process.argv.includes('--timer-warning-only');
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
  if (voice === 'chipLead') return Math.sin(phase) + 0.28 * Math.sin(phase * 3) + 0.1 * Math.sin(phase * 5) + 0.035 * Math.sin(phase * 7);
  if (voice === 'chipBass') return Math.sin(phase) - Math.sin(phase * 3) / 9 + Math.sin(phase * 5) / 25;
  if (voice === 'chipArp') return Math.sin(phase) + 0.18 * Math.sin(phase * 2) + 0.07 * Math.sin(phase * 3);
  if (voice === 'chipKick') return Math.sin(2 * Math.PI * (frequency * t + 1.6 * (1 - Math.exp(-t / 0.018)))) * Math.exp(-t * 26);
  if (voice === 'chipHat' || voice === 'chipSnare') {
    // Deterministic stepped noise keeps regenerated percussion identical.
    const hash = Math.sin(Math.floor(t * 11025) * 127.1 + 311.7) * 43758.5453;
    const noise = (hash - Math.floor(hash)) * 2 - 1;
    return voice === 'chipHat'
      ? noise * Math.exp(-t * 100)
      : (noise * 0.65 + Math.sin(phase) * 0.35) * Math.exp(-t * 38);
  }
  // Rounded pulse: a little handheld-console character without a buzzy square wave.
  if (voice === 'ui') return Math.sin(phase) + 0.14 * Math.sin(phase * 3);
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
  if (timerWarningOnly && !['timer_warning.wav', 'countdown_tick.wav'].includes(path.basename(filename))) return;
  if (streakOnly && path.basename(filename) !== 'streak.wav') return;
  if (touchOnly && path.basename(filename) !== 'touch.wav') return;
  if (musicOnly && path.dirname(filename) !== musicDir) return;
  if (pageTurnOnly && path.basename(filename) !== 'page_turn.wav') return;
  if (breedCompleteOnly && path.basename(filename) !== 'breed_complete.wav') return;
  if (correctOnly && path.basename(filename) !== 'correct.wav') return;
  if (discoveryOnly && path.basename(filename) !== 'discovery.wav') return;
  if (gameOverOnly && path.basename(filename) !== 'game_over.wav') return;
  if (levelUpOnly && path.basename(filename) !== 'level_up.wav') return;
  if (tierUnlockOnly && path.basename(filename) !== 'tier_unlock.wav') return;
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

if (!timerWarningOnly && !streakOnly && !touchOnly && !pageTurnOnly && !breedCompleteOnly && !correctOnly && !discoveryOnly && !gameOverOnly && !levelUpOnly && !tierUnlockOnly) {
  const music = require('./quiz-adventure-theme')(note);
  const dryMusic = render(music.duration, music.events, 0.62);
  const roomMusic = require('./music-room-reverb')(dryMusic, SAMPLE_RATE);
  writeWav(path.join(musicDir, 'quiz_adventure.wav'), roomMusic);
}

function cue(name, duration, notes, gain = 0.8) {
  const events = [];
  notes.forEach(([pitch, start, length, volume = 0.3, voice = 'bell']) => events.push({ start, duration: length, frequency: note(pitch), volume, voice, release: Math.min(0.2, length * 0.45) }));
  writeWav(path.join(sfxDir, `${name}.wav`), render(duration, events, gain));
}

function renderPageTurn() {
  const duration = 0.19;
  const samples = new Float64Array(Math.ceil(duration * SAMPLE_RATE));
  let seed = 714;
  let paper = 0;
  let low = 0;
  let peak = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const progress = index / (samples.length - 1);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    // Band-limited paper rustle with a gentle sweep and two tiny folds.
    paper += (noise - paper) * (0.12 + 0.18 * Math.sin(Math.PI * progress));
    low += (paper - low) * 0.035;
    const swell = Math.sin(Math.PI * progress) ** 1.8;
    const flutter = 0.8 + 0.2 * Math.sin(2 * Math.PI * progress * 2.5);
    samples[index] = (paper - low) * swell * flutter;
    peak = Math.max(peak, Math.abs(samples[index]));
  }
  return Int16Array.from(samples, (value) => Math.round(value / peak * 0.48 * 32767));
}

writeWav(path.join(sfxDir, 'page_turn.wav'), renderPageTurn());

// A tiny ignition/power-up: accelerating warm sweep, soft air, then a punchy
// open-fifth landing. Keep the original length and headroom for frequent play.
function renderStreakHeat() {
  const duration = 0.48;
  const samples = new Float64Array(Math.ceil(duration * SAMPLE_RATE));
  let seed = 513;
  let air = 0;
  let lowAir = 0;
  let peak = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const t = index / SAMPLE_RATE;
    let value = 0;
    if (t < 0.26) {
      const progress = t / 0.26;
      // Integrate the rising frequency to keep the sweep phase continuous.
      const phase = 2 * Math.PI * (note('G3') * t + (note('G5') - note('G3')) * t * t / (2 * 0.26));
      const swell = envelope(t, 0.26, 0.014, 0.055) * (0.5 + 0.5 * progress);
      const flutter = 0.83 + 0.17 * Math.sin(2 * Math.PI * (7 * t + 24 * t * t));
      const heat = Math.sin(phase) + 0.24 * Math.sin(phase * 2) + 0.10 * Math.sin(phase * 3);
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      air += (noise - air) * 0.22;
      lowAir += (air - lowAir) * 0.045;
      value += (heat * 0.29 * flutter + (air - lowAir) * 0.12) * swell;
    }
    if (t >= 0.225) {
      const tail = t - 0.225;
      const finish = envelope(tail, 0.245, 0.006, 0.19);
      value += finish * (
        oscillator(note('G4'), tail, 'ui') * 0.23
        + oscillator(note('D5'), tail, 'ui') * 0.11
        + oscillator(note('G5'), tail, 'pluck') * 0.075
      );
    }
    samples[index] = value;
    peak = Math.max(peak, Math.abs(value));
  }
  return Int16Array.from(samples, value => Math.round(value / peak * 0.62 * 32767));
}
writeWav(path.join(sfxDir, 'streak.wav'), renderStreakHeat());

// One soft warning at ten, then a shorter/quieter tick for each final second.
writeWav(path.join(sfxDir, 'timer_warning.wav'), render(0.15, [
  { start: 0, duration: 0.14, frequency: note('A5'), volume: 0.24, voice: 'ui', attack: 0.008, release: 0.065 },
], 0.48));
writeWav(path.join(sfxDir, 'countdown_tick.wav'), render(0.075, [
  { start: 0, duration: 0.065, frequency: note('A5'), volume: 0.20, voice: 'ui', attack: 0.005, release: 0.04 },
], 0.36));

// Crisp original handheld success cue: a fast upward run with a clean landing.
writeWav(path.join(sfxDir, 'correct.wav'), render(0.18, [
  { start: 0, duration: 0.047, frequency: note('E5'), volume: 0.24, voice: 'chipLead', attack: 0.003, release: 0.009 },
  { start: 0.04, duration: 0.054, frequency: note('G5'), volume: 0.26, voice: 'chipLead', attack: 0.003, release: 0.012 },
  { start: 0.086, duration: 0.086, frequency: note('C6'), volume: 0.28, voice: 'chipLead', attack: 0.003, release: 0.036 },
  { start: 0.086, duration: 0.074, frequency: note('C5'), volume: 0.07, voice: 'chipBass', attack: 0.004, release: 0.03 },
], 0.72));
cue('wrong', 0.26, [['E4', 0, 0.13, 0.25, 'warm'], ['C4', 0.1, 0.15, 0.23, 'warm']], 0.58);
// One compact rising digital click. Short fades avoid hard waveform edges;
// the quieter upper step adds a scanner-like chirp without a ringing tail.
writeWav(path.join(sfxDir, 'touch.wav'), render(0.075, [
  { start: 0, duration: 0.028, frequency: note('C6'), volume: 0.3, voice: 'ui', attack: 0.004, release: 0.009 },
  { start: 0.024, duration: 0.044, frequency: note('F6'), volume: 0.19, voice: 'ui', attack: 0.004, release: 0.032 },
], 0.48));
// Original casual handheld discovery jingle: a bouncy repeated-note pickup,
// a small melodic turn, and a soft major-sixth landing instead of a big fanfare.
const discoveryEvents = [
  ['D5', 0, 0.09, 0.21, 'chipLead'],
  ['D5', 0.14, 0.065, 0.17, 'chipLead'],
  ['F#5', 0.23, 0.13, 0.21, 'chipLead'],
  ['A5', 0.40, 0.16, 0.22, 'chipLead'],
  ['B5', 0.60, 0.09, 0.18, 'chipLead'],
  ['A5', 0.73, 0.08, 0.18, 'chipLead'],
  ['F#5', 0.86, 0.30, 0.19, 'chipLead'],
  ['D4', 0, 0.15, 0.10, 'chipBass'],
  ['A3', 0.40, 0.15, 0.09, 'chipBass'],
  ['D4', 0.86, 0.30, 0.10, 'chipBass'],
  ['A4', 0.89, 0.25, 0.045, 'chipArp'],
  ['B4', 0.93, 0.22, 0.035, 'chipArp'],
].map(([pitch, start, duration, volume, voice]) => ({
  frequency: note(pitch), start, duration, volume, voice,
  attack: 0.006, release: Math.min(0.15, duration * 0.45),
}));
writeWav(path.join(sfxDir, 'discovery.wav'), render(1.25, discoveryEvents, 0.56));
// Original handheld-style achievement fanfare: quick pickup, a rising answer,
// and a full major-chord landing. Rounded pulse/triangle voices keep it warm.
const celebration = [];
const celebrationBeat = 60 / 144;
function celebrationNote(pitch, start, length, volume, voice = 'chipLead') {
  celebration.push({ frequency: note(pitch), start: start * celebrationBeat,
    duration: length * celebrationBeat, volume, voice, attack: 0.006,
    release: Math.min(0.14, length * celebrationBeat * 0.3) });
}
[
  ['C5', 0, 0.22], ['E5', 0.25, 0.22], ['G5', 0.5, 0.42],
  ['E5', 1, 0.42], ['A5', 1.5, 0.65], ['G5', 2.25, 0.22],
  ['F5', 2.5, 0.42], ['D5', 3, 0.42], ['G5', 3.5, 0.42], ['C6', 4, 1.8],
].forEach(([pitch, start, length]) => celebrationNote(pitch, start, length, 0.24));
[
  ['C3', 0, 0.4], ['G3', 0.5, 0.4], ['C4', 1, 0.4],
  ['F3', 1.5, 0.9], ['G3', 3, 0.8], ['C3', 4, 1.8],
].forEach(([pitch, start, length]) => celebrationNote(pitch, start, length, 0.22, 'chipBass'));
[
  [['F4', 'A4', 'C5'], 1.5, 0.85],
  [['G4', 'B4', 'D5'], 3, 0.85],
  [['C5', 'E5', 'G5'], 4, 1.8],
].forEach(([chord, start, length]) => chord.forEach((pitch) => celebrationNote(pitch, start, length, 0.075, 'chipArp')));
celebrationNote('E6', 4.25, 0.35, 0.04, 'ui');
celebrationNote('G6', 4.65, 0.55, 0.025, 'ui');
writeWav(path.join(sfxDir, 'breed_complete.wav'), render(2.5, celebration, 0.76));
// Short level-up phrase with naturally spaced notes and a held resolution.
// Fewer notes keep the short duration without accelerating the old fanfare.
cue('level_up', 0.75, [
  ['D5', 0, 0.16, 0.25, 'chipLead'],
  ['A5', 0.18, 0.18, 0.26, 'chipLead'],
  ['D6', 0.38, 0.34, 0.27, 'chipLead'],
  ['D3', 0, 0.30, 0.16, 'chipBass'],
  ['D4', 0.38, 0.34, 0.17, 'chipBass'],
  ['F#5', 0.38, 0.32, 0.09, 'chipArp'],
  ['A5', 0.38, 0.32, 0.08, 'chipArp'],
], 0.8);
cue('rank_unlock', 2.5, [['C4', 0, 0.5, 0.22, 'warm'], ['G4', 0.22, 0.46], ['C5', 0.48, 0.42], ['E5', 0.74, 0.44], ['G5', 1, 0.46], ['B5', 1.28, 0.48], ['C6', 1.55, 0.86, 0.34], ['E6', 1.72, 0.65, 0.18]]);
// Original handheld level-up flourish: fast ascending pickup and a bright held chord.
cue('tier_unlock', 1.65, [
  ['G4', 0, 0.075, 0.24, 'chipLead'], ['B4', 0.08, 0.075, 0.25, 'chipLead'],
  ['D5', 0.16, 0.075, 0.25, 'chipLead'], ['G5', 0.24, 0.13, 0.27, 'chipLead'],
  ['A5', 0.40, 0.10, 0.25, 'chipLead'], ['B5', 0.52, 0.16, 0.27, 'chipLead'],
  ['D6', 0.72, 0.12, 0.25, 'chipLead'], ['G6', 0.88, 0.62, 0.20, 'chipLead'],
  ['G3', 0, 0.20, 0.13, 'chipBass'], ['D4', 0.24, 0.14, 0.12, 'chipBass'],
  ['C4', 0.40, 0.22, 0.12, 'chipBass'], ['D4', 0.72, 0.13, 0.13, 'chipBass'],
  ['G3', 0.88, 0.66, 0.16, 'chipBass'],
  ['G5', 0.88, 0.64, 0.10, 'chipArp'], ['B5', 0.88, 0.64, 0.085, 'chipArp'],
  ['D6', 0.88, 0.64, 0.065, 'chipArp'],
], 0.76);
// Original, lighthearted game-over phrase: a descending handheld melody,
// then a small upward resolution into a reassuring major chord.
const gameOverEvents = [
  ['G5', 0, 0.13, 0.21, 'chipLead'],
  ['E5', 0.17, 0.15, 0.21, 'chipLead'],
  ['D5', 0.36, 0.18, 0.20, 'chipLead'],
  ['B4', 0.59, 0.16, 0.19, 'chipLead'],
  ['C5', 0.82, 0.50, 0.20, 'chipLead'],
  ['C3', 0, 0.27, 0.16, 'chipBass'],
  ['G3', 0.36, 0.34, 0.14, 'chipBass'],
  ['C3', 0.82, 0.50, 0.15, 'chipBass'],
  ['E4', 0.82, 0.48, 0.07, 'chipArp'],
  ['G4', 0.82, 0.48, 0.065, 'chipArp'],
].map(([pitch, start, duration, volume, voice]) => ({
  frequency: note(pitch), start, duration, volume, voice,
  attack: 0.008, release: Math.min(0.20, duration * 0.45),
}));
writeWav(path.join(sfxDir, 'game_over.wav'), render(1.4, gameOverEvents, 0.6));
cue('high_score', 1.8, [['G4', 0, 0.28], ['C5', 0.16, 0.3], ['E5', 0.34, 0.34], ['G5', 0.55, 0.4], ['C6', 0.8, 0.48, 0.34], ['E6', 1.05, 0.64, 0.26]]);

console.log(touchOnly ? 'Generated DoggyDex touch sound.' : musicOnly ? 'Generated DoggyDex quiz music.' : pageTurnOnly ? 'Generated DoggyDex page turn.' : breedCompleteOnly ? 'Generated DoggyDex breed celebration.' : correctOnly ? 'Generated DoggyDex correct-answer cue.' : discoveryOnly ? 'Generated DoggyDex discovery reveal.' : gameOverOnly ? 'Generated DoggyDex game-over cue.' : 'Generated original DoggyDex audio assets.');
