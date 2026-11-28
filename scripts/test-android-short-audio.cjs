const assert = require('node:assert/strict');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const ffmpeg = process.env.FFMPEG_PATH || 'temp/audio-loudness/ffmpeg.exe';
const names = ['touch', 'correct', 'wrong', 'page_turn', 'streak', 'countdown_tick', 'timer_warning', 'mastery_stamp'];
function decode(file) {
  const result = spawnSync(ffmpeg, ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', '22050', '-'], { maxBuffer: 4 * 1024 * 1024 });
  assert.equal(result.status, 0, result.stderr?.toString());
  return Float32Array.from({ length: result.stdout.length / 4 }, (_, i) => result.stdout.readFloatLE(i * 4));
}
for (const name of names) {
  const samples = decode(`assets/audio/sfx/${name}.mp3`);
  assert(samples.length / 22050 >= 1.2, `${name}: short clips must retain the Android first-play padding`);
  assert(samples.slice(-2205).every(value => Math.abs(value) < 0.001), `${name}: padding must be silent`);
  const backup = `temp/android-short-audio/${name}.before.mp3`;
  if (fs.existsSync(backup)) {
    const original = decode(backup);
    const onset = values => values.findIndex(value => Math.abs(value) > 0.005);
    assert(Math.abs(onset(samples) - onset(original)) < 221, `${name}: audible onset must stay within 10ms`);
    let dot = 0, originalEnergy = 0, newEnergy = 0;
    original.forEach((value, i) => { dot += value * samples[i]; originalEnergy += value ** 2; newEnergy += samples[i] ** 2; });
    assert(dot / Math.sqrt(originalEnergy * newEnergy) > 0.98, `${name}: preserve the original sound`);
  }
}
console.log('PASS: eight short effects have >=1.2s decoded duration and silent tails; original waveforms/onsets preserved when backups are available.');
