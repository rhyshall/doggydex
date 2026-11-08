const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('lib/audio-manager.js', 'utf8');
const code = source.slice(source.indexOf('function createManagedAudioPlayer('), source.indexOf('function createPlayers()'));
async function check({ fails = false, released = false }) {
  const replacements = [];
  const player = { replace: value => replacements.push(value) };
  let finish;
  const download = new Promise((resolve, reject) => { finish = () => fails ? reject(Error('cache unavailable')) : resolve(); });
  const asset = { uri: 'http://metro/audio.mp3', localUri: fails ? null : 'file:///cache/audio.mp3', downloadAsync: () => download };
  const context = vm.createContext({ createAudioPlayer: () => player, Asset: { fromModule: () => asset }, console: { warn() {} } });
  vm.runInContext(code, context);
  const registry = new Set();
  context.createManagedAudioPlayer(1, {}, registry);
  await Promise.resolve();
  if (released) registry.delete(player);
  finish();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(replacements.length, released ? 0 : 1);
  if (!released) assert.equal(replacements[0].uri, fails ? asset.uri : asset.localUri);
}
(async () => {
  await check({});
  await check({ fails: true });
  await check({ released: true });
  await check({ fails: true, released: true });
  console.log('PASS: audio local assets, download fallback, and released-player safety');
})().catch(error => { console.error(error); process.exitCode = 1; });
