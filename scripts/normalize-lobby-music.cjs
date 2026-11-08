/* global __dirname */
// Measure decoded MP3 loudness with FFmpeg (EBU R128), optionally normalize
// the lobby masters to the existing quiz master without compressing dynamics.
// node scripts/normalize-lobby-music.cjs --ffmpeg=path/to/ffmpeg --write
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const ffmpeg = process.argv.find(arg => arg.startsWith('--ffmpeg='))?.slice(9) || 'ffmpeg';
const write = process.argv.includes('--write');
const root = path.resolve(__dirname, '..');
const directory = path.join(root, 'assets/audio/music');
const names = ['lobby_melody_one', 'lobby_melody_two', 'quiz_adventure'];
function run(args) {
  const result = spawnSync(ffmpeg, ['-hide_banner', '-nostdin', ...args], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  if (result.status !== 0) throw Error(result.error?.message || result.stderr);
  return result.stderr;
}
function measure(file) {
  const output = run(['-i', file, '-af', 'loudnorm=I=-23:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-']);
  const data = JSON.parse(output.match(/\{[^{}]*"input_i"[^{}]*\}/s)[0]);
  return {
    integratedLUFS: Number(data.input_i), truePeakDBTP: Number(data.input_tp),
    loudnessRangeLU: Number(data.input_lra),
    sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
  };
}
const files = Object.fromEntries(names.map(name => [name, path.join(directory, `${name}.mp3`)]));
const before = Object.fromEntries(names.map(name => [name, measure(files[name])]));
if (!write) {
  console.log(JSON.stringify(before, null, 2));
} else {
  const target = before.quiz_adventure.integratedLUFS;
  fs.mkdirSync(path.join(root, 'temp/audio-loudness'), { recursive: true });
  const work = fs.mkdtempSync(path.join(root, 'temp/audio-loudness/normalize-'));
  const after = { quiz_adventure: before.quiz_adventure };
  const gainDB = {};
  for (const name of names.slice(0, 2)) {
    gainDB[name] = Number((target - before[name].integratedLUFS).toFixed(2));
    const output = path.join(work, `${name}.mp3`);
    fs.copyFileSync(files[name], path.join(work, `${name}.original.mp3`));
    // Constant gain derived from integrated loudness preserves the arrangement
    // and dynamics, and avoids unnecessary limiting when attenuating a master.
    run(['-y', '-i', files[name], '-map_metadata', '0', '-af', `volume=${gainDB[name]}dB`, '-c:a', 'libmp3lame', '-q:a', '0', output]);
    after[name] = measure(output);
    if (Math.abs(after[name].integratedLUFS - target) > .15 || after[name].truePeakDBTP > -1.5) {
      throw Error(`${name}: normalized output failed loudness/headroom validation; originals unchanged`);
    }
  }
  for (const name of names.slice(0, 2)) fs.copyFileSync(path.join(work, `${name}.mp3`), files[name]);
  const report = {
    method: 'EBU R128 integrated loudness measurement; constant-gain MP3 normalization to unchanged quiz master',
    targetIntegratedLUFS: target, lobbyPlaybackTrim: .82,
    lobbyPlaybackOffsetDB: Number((20 * Math.log10(.82)).toFixed(2)),
    gainDB, before, after,
    listeningReview: 'Not performed: requires device/headphone playback review',
  };
  fs.writeFileSync(path.join(root, 'reports/music-loudness.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
