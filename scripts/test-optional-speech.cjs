const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('lib/optional-speech.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
function load(os, native, browser, broken = false) {
  let imports = 0;
  const speech = { speak() {} };
  const context = vm.createContext({ Platform: { OS: os },
    ...(browser ? { window: browser } : {}),
    requireOptionalNativeModule: name => { assert.equal(name, 'ExpoSpeech'); return native; },
    require: name => { assert.equal(name, 'expo-speech'); imports++; if (broken) throw Error('Cannot find native module ExpoSpeech'); return speech; },
  });
  vm.runInContext(source, context);
  return { result: context.getSpeechModule(), get imports() { return imports; }, speech };
}
for (const platform of ['android', 'ios']) {
  const oldBuild = load(platform, null);
  assert.equal(oldBuild.result, null);
  assert.equal(oldBuild.imports, 0, 'An old native binary must never evaluate expo-speech');
  const rebuilt = load(platform, {});
  assert.equal(rebuilt.result, rebuilt.speech);
  assert.equal(rebuilt.imports, 1);
  assert.equal(load(platform, {}, null, true).result, null);
}
assert.equal(load('web', null).imports, 0, 'Server render is safe');
assert.equal(load('web', null, {}).imports, 0, 'Unsupported browsers are safe');
const web = load('web', null, { speechSynthesis: {} });
assert.equal(web.result, web.speech);
assert.ok(!/from ['"]expo-speech['"]/.test(fs.readFileSync('components/breed-pronunciation-button.jsx', 'utf8')), 'Button must not eagerly import speech');
console.log('PASS: old native builds avoid speech import, supported builds retain speech, unavailable services and web/server contexts are safe.');
